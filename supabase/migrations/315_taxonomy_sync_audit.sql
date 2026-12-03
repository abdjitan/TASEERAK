-- 315 (owner 2026-12-03, full catalog / routing audit): bring the DB taxonomy back in line with the TS baseline.
--   * «لياسة وبياض» (plaster) and «كسوة واجهات حجرية» (stone_facade) existed only in TS, so the server BOQ
--     classifier (serverTaxonomy, DB-first) could not route to them
--   * conduits lacked 4 keywords; with the DB keywords hydrated in the browser, «مواسير كهرباء EMT/PVC» was
--     detected as solar_pv because the solar keyword 'pv' is a substring of «PVC». 'pv' is dropped (no solar
--     material needs it) and the conduit keywords are restored.
--   * one old seller held the retired specialty key 'scaffolding' (matches nothing); it becomes scaffold_structure.

insert into public.taxonomy (sector, sub_key, name_ar, name_en, name_ur, icon, grp, keywords, is_active)
values
  ('architectural', 'plaster', 'لياسة وبياض ومواد التحضير', 'Plaster & Render', 'پلستر', '🧱', 'paint_facade',
   array['لياسة','بياض','plaster','شبك لياسة','زاوية لياسة','مونة','طرطشة','تخشين','بطانة'], true),
  ('architectural', 'stone_facade', 'كسوة واجهات حجرية', 'Stone Cladding', 'پتھر کلیڈنگ', '🪨', 'facade_systems',
   array['واجهات حجر','واجهة حجر','كسوة حجر','حجر واجهات','حجر للواجهات','stone cladding','stone facade'], true)
on conflict do nothing;

update public.taxonomy
   set keywords = array['أنبوب كهرب','أنابيب كهرب','مواسير كهرب','conduit','كوندويت','EMT','RGS','مواسير تمديد','flexible','مرنة','سكة كابل','tray','ladder','حوامل'],
       updated_at = now()
 where sector = 'electrical' and sub_key = 'conduits';

update public.taxonomy
   set keywords = array_remove(keywords, 'pv'), updated_at = now()
 where sector = 'electrical' and sub_key = 'solar_pv';

update public.profile_specialties ps set specialty = 'scaffold_structure'
 where ps.specialty = 'scaffolding'
   and not exists (select 1 from public.profile_specialties o where o.profile_id = ps.profile_id and o.specialty = 'scaffold_structure');
delete from public.profile_specialties where specialty = 'scaffolding';
