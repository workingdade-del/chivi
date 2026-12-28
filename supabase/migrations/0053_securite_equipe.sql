-- Réserve les données à l'équipe. Prérequis : 0051, puis l'amorçage (0052).
-- Tout ou rien (transaction) et ré-exécutable : à relancer après toute
-- migration ultérieure qui créerait une policy "to authenticated".

begin;

do $$
begin
  if to_regprocedure('public.is_staff()') is null then
    raise exception 'Appliquez d''abord 0051. Rien n''a été modifié.';
  end if;
  if exists (select 1 from auth.users) and not exists (select 1 from public.equipe_membres) then
    raise exception 'equipe_membres est vide : appliquez d''abord l''amorçage (0052). Rien n''a été modifié.';
  end if;
end $$;

-- 0) Photographie de l'état actuel, pour le retour en arrière (rollback/0053).
create table if not exists public.equipe_securite_avant (
  type text not null,
  cle text not null,
  donnees jsonb not null,
  primary key (type, cle)
);
alter table public.equipe_securite_avant enable row level security;
revoke all on public.equipe_securite_avant from anon, authenticated;

insert into public.equipe_securite_avant (type, cle, donnees)
select 'policy', schemaname || '.' || tablename || '.' || policyname,
       jsonb_build_object('schema', schemaname, 'table', tablename, 'nom', policyname, 'qual', qual, 'check', with_check)
from pg_policies
where schemaname in ('public', 'storage')
  and roles = array['authenticated']::name[]
  and coalesce(qual, '') not like '%is_staff%'
  and coalesce(with_check, '') not like '%is_staff%'
on conflict do nothing;

insert into public.equipe_securite_avant (type, cle, donnees)
select 'fonction', p.oid::regprocedure::text,
       jsonb_build_object(
         'config', p.proconfig,
         'public', has_function_privilege('public', p.oid, 'execute'),
         'anon', has_function_privilege('anon', p.oid, 'execute'),
         'authenticated', has_function_privilege('authenticated', p.oid, 'execute'))
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.prosecdef
  and p.proname <> 'is_staff'
  and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
on conflict do nothing;

-- 1) Toute policy réservée à "authenticated" (tables publiques et Storage)
--    exige désormais is_staff(), en conservant sa condition d'origine
--    (bucket, source_type = 'manual', etc.).
do $$
declare
  p record;
  clause text;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname in ('public', 'storage')
      and roles = array['authenticated']::name[]
      and coalesce(qual, '') not like '%is_staff%'
      and coalesce(with_check, '') not like '%is_staff%'
  loop
    clause := '';
    if p.qual is not null then
      clause := clause || format(' using ((select public.is_staff()) and (%s))', p.qual);
    end if;
    if p.with_check is not null then
      clause := clause || format(' with check ((select public.is_staff()) and (%s))', p.with_check);
    end if;
    execute format('alter policy %I on %I.%I%s', p.policyname, p.schemaname, p.tablename, clause);
  end loop;
end $$;

-- 2) Fonctions "security definer" : elles contournent la RLS. search_path fixé,
--    et plus aucun appel direct par anon/authenticated (les triggers continuent
--    de fonctionner).
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature, p.proname, p.proconfig,
           p.prorettype = 'trigger'::regtype as est_trigger
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prosecdef
      and p.proname <> 'is_staff'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    if f.proconfig is null then
      execute format('alter function %s set search_path = public, extensions', f.signature);
    end if;
    if not f.est_trigger then
      execute format('revoke all on function %s from public, anon, authenticated', f.signature);
      execute format('grant execute on function %s to service_role', f.signature);
    end if;
  end loop;
end $$;

-- 3) Fonction témoin lue par l'application (middleware et routes API).
--    Sa présence active le contrôle d'équipe côté application.
create or replace function public.controle_equipe() returns boolean
language sql stable security invoker set search_path = '' as $$
  select public.is_staff();
$$;
revoke all on function public.controle_equipe() from public, anon;
grant execute on function public.controle_equipe() to authenticated, service_role;

notify pgrst, 'reload schema';

commit;

-- Résultat affiché : les policies qui n'exigent PAS l'équipe. Attendu : seulement
-- les lectures publiques du menu, des zones et des réglages (rôle anon).
select schemaname, tablename, policyname, cmd, roles
from pg_policies
where schemaname in ('public', 'storage')
  and coalesce(qual, '') not like '%is_staff%'
  and coalesce(with_check, '') not like '%is_staff%'
order by 1, 2, 3;
