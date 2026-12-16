-- 332: visitors (signed-out app guests, the sign-up specialty picker) read the specialty names too.
-- The ops monitor saw repeated "permission denied for function get_taxonomy" from anon calls
-- (2026-12-15); they fell back to the built-in list. The rows are public catalog names/keywords only.
grant execute on function public.get_taxonomy() to anon;
