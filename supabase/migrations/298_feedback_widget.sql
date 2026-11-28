-- 298 (owner 2026-11-28): «أفكارك تهمّنا» — a small header button on every page plus a short
-- «كيف كانت تجربتك؟» prompt after the key moments (request sent, offer sent, award, receipt, deal done).
-- Both land in the existing suggestions table: a rating (1 sad, 2 neutral, 3 happy) and the moment
-- it was asked at; the text is optional when a rating is given.
alter table public.suggestions add column if not exists rating smallint check (rating is null or rating between 1 and 3);
alter table public.suggestions add column if not exists moment text check (moment is null or char_length(moment) <= 40);

alter table public.suggestions drop constraint if exists suggestions_kind_check;
alter table public.suggestions add constraint suggestions_kind_check
  check (kind in ('feature', 'material', 'problem', 'other', 'experience'));

alter table public.suggestions drop constraint if exists suggestions_body_check;
alter table public.suggestions add constraint suggestions_body_check
  check (char_length(btrim(body)) <= 2000 and (char_length(btrim(body)) >= 3 or (rating is not null and btrim(body) = '')));

-- the admins hear about written suggestions and unhappy ratings, not every happy tap
create or replace function public.suggestions_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if btrim(new.body) = '' and coalesce(new.rating, 3) > 1 then return new; end if;
  insert into notifications (user_id, type, title, body, data)
  select p.id, 'new_message',
         case when new.kind = 'experience' then 'تقييم تجربة من مستخدم' else 'اقتراح جديد من مستخدم' end,
         coalesce(nullif(left(btrim(new.body), 120), ''), 'تجربة غير مرضية'),
         jsonb_build_object('url', '/admin/suggestions', 'kind', 'suggestion', 'suggestion_id', new.id)
    from profiles p where p.role = 'admin';
  return new;
end $$;

-- the published board never shows ratings-only rows
create or replace function public.list_public_suggestions()
returns table (id uuid, kind text, body text, status text, admin_note text, created_at timestamptz, votes bigint, my_vote boolean)
language sql stable security definer set search_path = public as $$
  select s.id, s.kind, s.body, s.status, s.admin_note, s.created_at,
         (select count(*) from suggestion_votes v where v.suggestion_id = s.id),
         exists (select 1 from suggestion_votes v where v.suggestion_id = s.id and v.user_id = auth.uid())
  from suggestions s
  where s.is_public and s.status <> 'declined' and auth.uid() is not null and btrim(s.body) <> ''
  order by 7 desc, s.created_at desc
  limit 200
$$;
