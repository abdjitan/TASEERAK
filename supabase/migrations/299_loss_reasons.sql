-- 299: honest loss notices for suppliers (owner 2026-11-28).
-- When a supplier priced a request and was not chosen, he learns his rank among the comparable
-- offers, how far his price was from the chosen one (a band, never the exact price), and the
-- buyer's optional reasons. He never learns who won, the winner's price or the buyer's identity;
-- the buyer never learns who the non-chosen suppliers are (nothing here is shown to the buyer).
--
--   rfqs.award_reasons / award_reason_note  + set_award_reasons()  (buyer, optional, before the award)
--   offers.loss_rank / loss_of / loss_gap_band / loss_reasons / loss_cheaper
--     computed by a BEFORE UPDATE trigger when an offer turns 'rejected' while another offer of the
--     request is accepted (a real loss); locked against any other write.
--   notify_supplier_offer_status(): the rejected notice carries kind 'lost' + rank/of/gap_band/reasons/cheaper.
--   my_win_stats(): the supplier's last-90-days win rate (acting_uid()).

-- ── columns ──
alter table public.rfqs add column if not exists award_reasons text[];
alter table public.rfqs add column if not exists award_reason_note text;
alter table public.rfqs drop constraint if exists rfqs_award_reasons_chk;
alter table public.rfqs add constraint rfqs_award_reasons_chk check (
  award_reasons is null
  or award_reasons <@ array['price','delivery','quality','design','rating','specs','other']::text[]);
alter table public.rfqs drop constraint if exists rfqs_award_reason_note_chk;
alter table public.rfqs add constraint rfqs_award_reason_note_chk check (award_reason_note is null or char_length(award_reason_note) <= 300);

alter table public.offers add column if not exists loss_rank int;
alter table public.offers add column if not exists loss_of int;
alter table public.offers add column if not exists loss_gap_band text;
alter table public.offers add column if not exists loss_reasons text[];
alter table public.offers add column if not exists loss_cheaper boolean;
alter table public.offers drop constraint if exists offers_loss_gap_band_chk;
alter table public.offers add constraint offers_loss_gap_band_chk check (loss_gap_band is null or loss_gap_band in ('0-5','5-10','10-20','20+'));

-- ── the buyer's optional reasons ──
create or replace function public.set_award_reasons(p_rfq_id uuid, p_reasons text[], p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_status text; v_reasons text[];
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select contractor_id, status::text into v_owner, v_status from rfqs where id = p_rfq_id;
  if v_owner is null then raise exception 'RFQ not found'; end if;
  if v_owner is distinct from auth.uid() then raise exception 'Not authorized'; end if;
  if v_status <> 'open' then raise exception 'الطلب غير مفتوح'; end if;
  select array_agg(distinct r order by r) into v_reasons
    from unnest(coalesce(p_reasons, '{}'::text[])) r where r is not null;
  if v_reasons is not null and not (v_reasons <@ array['price','delivery','quality','design','rating','specs','other']::text[]) then
    raise exception 'invalid_reason';
  end if;
  update rfqs set award_reasons = v_reasons,
                  award_reason_note = nullif(left(btrim(coalesce(p_note, '')), 300), '')
   where id = p_rfq_id;
end $$;

-- ── helpers ──
-- An offer's own price (before VAT, as entered) for one request item: by item_index, else by product name.
create or replace function public.offer_item_total(o public.offers, p_idx int, p_name text)
returns numeric language sql stable set search_path = public as $$
  with ip as (
    select e from jsonb_array_elements(case when jsonb_typeof(o.item_prices) = 'array' then o.item_prices else '[]'::jsonb end) e
  )
  select v from (
    select case when (e->>'total') ~ '^[0-9]+(\.[0-9]+)?$' then (e->>'total')::numeric end as v, 1 as pri
      from ip where (e->>'item_index') ~ '^[0-9]+$' and (e->>'item_index')::int = p_idx
    union all
    select case when (e->>'total') ~ '^[0-9]+(\.[0-9]+)?$' then (e->>'total')::numeric end, 2
      from ip where e->>'item_index' is null and e->>'product_name' = p_name
  ) x where v > 0 order by pri limit 1
$$;

-- Whether an offer priced every item of the request (a single-item request: any priced offer).
create or replace function public.offer_prices_all_items(o public.offers, p_items jsonb)
returns boolean language sql stable set search_path = public as $$
  select case
    when jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) <= 1 then coalesce(o.total_price, 0) > 0
    else not exists (
      select 1 from jsonb_array_elements(p_items) with ordinality it(item, n)
       where public.offer_item_total(o, (n - 1)::int, it.item->>'product_name') is null)
  end
$$;

create or replace function public.ar_ordinal(n int)
returns text language sql immutable as $$
  select case n when 1 then 'الأول' when 2 then 'الثاني' when 3 then 'الثالث' when 4 then 'الرابع'
    when 5 then 'الخامس' when 6 then 'السادس' when 7 then 'السابع' when 8 then 'الثامن'
    when 9 then 'التاسع' when 10 then 'العاشر' else 'رقم ' || n::text end
$$;

-- ── compute + lock the loss columns ──
create or replace function public.offers_loss_stats()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r rfqs; v_mine numeric; v_chosen numeric; v_pct numeric; v_comparable boolean; v_has_awards boolean;
begin
  -- nobody writes these columns directly; they are only computed here
  new.loss_rank := old.loss_rank; new.loss_of := old.loss_of; new.loss_gap_band := old.loss_gap_band;
  new.loss_reasons := old.loss_reasons; new.loss_cheaper := old.loss_cheaper;
  if not (new.status = 'rejected' and old.status is distinct from 'rejected') then return new; end if;
  begin
    select * into r from rfqs where id = new.rfq_id;
    if r.id is null or coalesce(r.status::text, '') in ('cancelled', 'expired') then return new; end if;
    -- a real loss only: another offer of the request was chosen
    if not exists (select 1 from offers w where w.rfq_id = new.rfq_id and w.id <> new.id and w.status = 'accepted') then
      return new;
    end if;

    new.loss_reasons := case when r.award_reasons is null or cardinality(r.award_reasons) = 0 then null else r.award_reasons end;

    -- rank among the request's live offers that priced every item
    v_comparable := public.offer_prices_all_items(new, r.items);
    if v_comparable then
      select count(*) filter (where public.offer_buyer_total(o) < public.offer_buyer_total(new)) + 1, count(*)
        into new.loss_rank, new.loss_of
        from offers o
       where o.rfq_id = new.rfq_id
         and o.status in ('pending', 'accepted', 'rejected')
         and o.id <> new.id
         and public.offer_prices_all_items(o, r.items);
      new.loss_of := new.loss_of + 1;  -- this offer itself
    else
      new.loss_rank := null; new.loss_of := null;
    end if;

    -- compare with what was chosen
    v_has_awards := exists (select 1 from rfq_item_awards a join offers w on w.id = a.offer_id
                             where a.rfq_id = new.rfq_id and w.status = 'accepted' and w.id <> new.id);
    if v_has_awards then
      -- per-item awards: this offer's prices on the awarded items vs the awarded prices (buyer prices, with VAT)
      select sum(m.mine), sum(m.chosen) into v_mine, v_chosen
        from (
          select public.offer_item_total(new, a.item_index, a.item_key) * public.offer_vat_factor(new.vat_status, new.vat_included) as mine,
                 a.total * public.offer_vat_factor(w.vat_status, w.vat_included) as chosen
            from rfq_item_awards a join offers w on w.id = a.offer_id
           where a.rfq_id = new.rfq_id and w.status = 'accepted' and w.id <> new.id
        ) m
       where m.mine is not null and m.chosen > 0;
    else
      select public.offer_buyer_total(w) into v_chosen
        from offers w where w.rfq_id = new.rfq_id and w.id <> new.id and w.status = 'accepted'
       order by w.accepted_at desc nulls last limit 1;
      v_mine := case when v_comparable or jsonb_typeof(r.items) <> 'array' or jsonb_array_length(r.items) <= 1
                     then public.offer_buyer_total(new) end;
    end if;

    if v_mine is not null and v_mine > 0 and v_chosen is not null and v_chosen > 0 then
      v_pct := (v_mine - v_chosen) / v_chosen * 100;
      new.loss_cheaper := v_pct < -0.0001;
      new.loss_gap_band := case
        when v_pct <= 0.0001 then null
        when v_pct <= 5 then '0-5'
        when v_pct <= 10 then '5-10'
        when v_pct <= 20 then '10-20'
        else '20+' end;
    else
      new.loss_cheaper := null; new.loss_gap_band := null;
    end if;
  exception when others then
    begin insert into public.system_errors_log (context, message, user_id) values ('offers_loss_stats', left(sqlerrm, 500), new.supplier_id); exception when others then null; end;
  end;
  return new;
end $$;

drop trigger if exists zzz_offers_loss_stats on public.offers;
create trigger zzz_offers_loss_stats before update on public.offers
  for each row execute function public.offers_loss_stats();

-- ── the supplier's notices (extends 266) ──
create or replace function public.notify_supplier_offer_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_rfq_status text; v_label text; v_ref bigint; v_item text; v_count int;
  v_head text; v_reason text; v_price text; v_body text; v_reasons text[]; v_lost boolean;
begin
  if new.status is distinct from old.status then
    select status::text, public.rfq_label(rfqs), ref_no,
           case when jsonb_typeof(items) = 'array' then items->0->>'product_name' end,
           case when jsonb_typeof(items) = 'array' then jsonb_array_length(items) else 0 end
      into v_rfq_status, v_label, v_ref, v_item, v_count
      from rfqs where id = new.rfq_id;
    if new.status = 'accepted' then
      begin
        insert into notifications (user_id, type, title, body, data)
        values (new.supplier_id, 'offer_accepted', 'اختار المشتري عرضك',
          'اختار المشتري مواد من عرضك على «' || coalesce(v_label, 'الطلب') || '». راجع الصفقة ونسّق التسليم معه.',
          jsonb_build_object('url', '/supplier/dashboard/rfq/' || new.rfq_id::text, 'offer_id', new.id, 'rfq_id', new.rfq_id));
      exception when others then
        begin insert into public.system_errors_log (context, message, user_id) values ('notify_supplier_offer_status.accepted', left(sqlerrm, 500), new.supplier_id); exception when others then null; end;
      end;
    elsif new.status = 'rejected' then
      if coalesce(v_rfq_status, '') in ('cancelled', 'expired') then return new; end if;
      begin
        v_lost := exists (select 1 from offers w where w.rfq_id = new.rfq_id and w.id <> new.id and w.status = 'accepted');
        if not v_lost then
          -- the buyer declined this offer without choosing another yet: the plain notice
          insert into notifications (user_id, type, title, body, data)
          values (new.supplier_id, 'offer_rejected', 'لم يُقبل عرضك',
            'اختار المشتري مورداً آخر في «' || coalesce(v_label, 'الطلب') || '».',
            jsonb_build_object('url', '/supplier/dashboard/rfq/' || new.rfq_id::text, 'offer_id', new.id, 'rfq_id', new.rfq_id));
        else
          v_reasons := array(select x from unnest(coalesce(new.loss_reasons, '{}'::text[])) x where x <> 'other'
                             order by array_position(array['price','delivery','quality','design','rating','specs'], x));
          v_head := case when new.loss_rank is not null and new.loss_of is not null
            then 'كان ترتيب عرضك ' || public.ar_ordinal(new.loss_rank) || ' من ' || new.loss_of || ' في «' || coalesce(v_label, 'الطلب') || '».'
            else 'اختار المشتري عرضاً آخر في «' || coalesce(v_label, 'الطلب') || '».' end;
          v_price := case
            when new.loss_gap_band = '20+' then 'سعرك أعلى من العرض المختار بأكثر من 20%.'
            when new.loss_gap_band is not null then 'سعرك أعلى من العرض المختار بنسبة ' || replace(new.loss_gap_band, '-', '–') || '%.'
            else null end;
          if cardinality(v_reasons) > 0 then
            v_reason := 'اختار المشتري عرضاً آخر بسبب: ' || array_to_string(array(
                select case x when 'price' then 'السعر الأقل' when 'delivery' then 'سرعة التوصيل'
                  when 'quality' then 'الجودة أو الماركة' when 'design' then 'التصميم'
                  when 'rating' then 'تقييم المورد' when 'specs' then 'مطابقة المواصفات' end
                from unnest(v_reasons) x), '، ') || '.';
            v_body := v_head || ' ' || v_reason
              || coalesce(' ' || v_price, case when new.loss_cheaper then ' وكان سعرك أقل من العرض المختار.' else '' end);
          elsif v_price is not null then
            v_body := v_head || ' ' || v_price;
          elsif new.loss_cheaper then
            v_body := v_head || ' كان سعرك أقل، واختار المشتري عرضاً آخر لأسباب غير السعر.';
          elsif new.loss_cheaper is not null then
            v_body := v_head || ' اختار المشتري عرضاً آخر لأسباب غير السعر.';
          else
            v_body := v_head;
          end if;
          insert into notifications (user_id, type, title, body, data)
          values (new.supplier_id, 'offer_rejected', 'لم يُختر عرضك هذه المرة', v_body,
            jsonb_build_object('url', '/supplier/dashboard/rfq/' || new.rfq_id::text, 'offer_id', new.id, 'rfq_id', new.rfq_id,
              'kind', 'lost', 'rfq_ref', v_ref, 'item_name', v_item, 'item_count', v_count,
              'rank', new.loss_rank, 'of', new.loss_of, 'gap_band', new.loss_gap_band,
              'reasons', to_jsonb(v_reasons), 'cheaper', new.loss_cheaper));
        end if;
      exception when others then
        begin insert into public.system_errors_log (context, message, user_id) values ('notify_supplier_offer_status.rejected', left(sqlerrm, 500), new.supplier_id); exception when others then null; end;
      end;
    end if;
  end if;
  return new;
end $$;

-- ── the supplier's win rate ──
create or replace function public.my_win_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := public.acting_uid(); v jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  with mine as (
    select o.* from offers o
     where o.supplier_id = v_uid and o.created_at > now() - interval '90 days' and o.status <> 'expired'
  ), reasons as (
    select x as reason from mine m, unnest(coalesce(m.loss_reasons, '{}'::text[])) x
     where m.status = 'rejected' and x <> 'other'
    union all
    select 'price_higher' from mine m where m.status = 'rejected' and m.loss_gap_band is not null
  ), top as (
    select reason, count(*) as n from reasons group by reason order by count(*) desc, reason limit 3
  )
  select jsonb_build_object(
    'sent', (select count(*) from mine),
    'won', (select count(*) from mine where status = 'accepted'),
    'lost', (select count(*) from mine where status = 'rejected'),
    'win_rate', (select case when count(*) filter (where status in ('accepted', 'rejected')) = 0 then null
                  else round(100.0 * count(*) filter (where status = 'accepted') / count(*) filter (where status in ('accepted', 'rejected'))) end from mine),
    'avg_rank', (select round(avg(loss_rank)::numeric, 1) from mine where status = 'rejected' and loss_rank is not null),
    'top_reasons', coalesce((select jsonb_agg(jsonb_build_object('reason', reason, 'count', n) order by n desc, reason) from top), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- ── grants ──
revoke all on function public.set_award_reasons(uuid, text[], text) from public, anon;
grant execute on function public.set_award_reasons(uuid, text[], text) to authenticated;
revoke all on function public.my_win_stats() from public, anon;
grant execute on function public.my_win_stats() to authenticated;
revoke all on function public.offer_item_total(public.offers, int, text) from public, anon;
grant execute on function public.offer_item_total(public.offers, int, text) to authenticated;
revoke all on function public.offer_prices_all_items(public.offers, jsonb) from public, anon;
grant execute on function public.offer_prices_all_items(public.offers, jsonb) to authenticated;
revoke all on function public.offers_loss_stats() from public, anon, authenticated;
