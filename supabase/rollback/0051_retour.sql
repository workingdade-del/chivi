-- Après les retours 0054 et 0053. Échoue volontairement si une policy utilise encore is_staff().
begin;
drop function if exists public.is_staff();
drop table if exists public.equipe_membres;
notify pgrst, 'reload schema';
commit;
