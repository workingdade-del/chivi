-- AUDIT en lecture seule. À lancer dans le SQL Editor (production, puis test).
select 'compte' as type, coalesce(email, phone, id::text) as objet,
       'id ' || id || ' | créé ' || created_at::date || ' | dernière connexion ' || coalesce(last_sign_in_at::date::text, 'jamais') as detail
from auth.users
union all
select 'policy', schemaname || '.' || tablename || ' : ' || policyname,
       cmd || ' | rôles ' || array_to_string(roles, ',') || ' | using ' || coalesce(qual, '-') || ' | check ' || coalesce(with_check, '-')
from pg_policies
union all
select 'table SANS RLS', n.nspname || '.' || c.relname, ''
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
union all
select 'vue', n.nspname || '.' || c.relname,
       case when coalesce(array_to_string(c.reloptions, ','), '') like '%security_invoker=true%'
            then 'security invoker' else 'DROITS DU PROPRIÉTAIRE (à corriger)' end
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('v', 'm')
union all
select 'fonction', p.oid::regprocedure::text,
       case when p.prosecdef then 'security DEFINER' else 'security invoker' end
       || case when p.prorettype = 'trigger'::regtype then ' | trigger' else '' end
       || ' | anon ' || has_function_privilege('anon', p.oid, 'execute')
       || ' | authenticated ' || has_function_privilege('authenticated', p.oid, 'execute')
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
union all
select 'bucket', name, case when public then 'public' else 'privé' end
from storage.buckets
order by 1, 2;
