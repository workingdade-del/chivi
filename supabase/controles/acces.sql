-- Lignes visibles par table pour : le public (application client), chaque compte
-- existant et un compte connecté hors équipe. Lecture seule.
-- À lancer avant puis après 0053 : "public" et les comptes d'équipe doivent être
-- identiques ; "hors_equipe" doit tomber à 0 partout. -1 = accès refusé.
drop table if exists controle_acces;
create temporary table controle_acces (objet text, qui text, lignes bigint);

do $$
declare
  t record;
  p record;
  n bigint;
  requete text;
begin
  for p in
    select 'public'::text as qui, 'anon'::text as role_sql, null::uuid as uid
    union all
    select u.email::text, 'authenticated', u.id from auth.users u
    union all
    select 'hors_equipe', 'authenticated', '00000000-0000-4000-8000-000000000000'::uuid
  loop
    for t in
      select c.relname::text as nom, format('select count(*) from public.%I', c.relname) as q
      from pg_class c
      where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p')
      union all
      select 'storage.objects', 'select count(*) from storage.objects'
      union all
      select 'bilan_annuel(2026) ventes nettes',
        $q$select coalesce((public.bilan_annuel(2026)->'totaux'->'ventes_nettes'->>'total')::numeric, 0)::bigint$q$
      where to_regprocedure('public.bilan_annuel(integer)') is not null
    loop
      requete := t.q;
      perform set_config('request.jwt.claims',
        case when p.uid is null then '{"role":"anon"}'
             else json_build_object('sub', p.uid, 'role', 'authenticated')::text end, true);
      perform set_config('request.jwt.claim.sub', coalesce(p.uid::text, ''), true);
      perform set_config('request.jwt.claim.role', p.role_sql, true);
      execute format('set local role %I', p.role_sql);
      begin
        execute requete into n;
      exception when insufficient_privilege then
        n := -1;
      end;
      reset role;
      insert into controle_acces values (t.nom, p.qui, n);
    end loop;
  end loop;
end $$;

select objet, jsonb_object_agg(qui, lignes order by qui) as visibles
from controle_acces
group by objet
order by objet;
