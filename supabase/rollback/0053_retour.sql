-- Annule 0053 : restaure les policies et droits photographiés avant la bascule.
-- L'application revient alors à « tout compte connecté » (controle_equipe absente).
begin;
do $$
declare
  r record;
  clause text;
begin
  for r in select donnees d from public.equipe_securite_avant where type = 'policy' loop
    if exists (select 1 from pg_policies where schemaname = r.d->>'schema' and tablename = r.d->>'table' and policyname = r.d->>'nom') then
      clause := '';
      if r.d->>'qual' is not null then clause := clause || format(' using (%s)', r.d->>'qual'); end if;
      if r.d->>'check' is not null then clause := clause || format(' with check (%s)', r.d->>'check'); end if;
      execute format('alter policy %I on %I.%I%s', r.d->>'nom', r.d->>'schema', r.d->>'table', clause);
    end if;
  end loop;

  for r in select cle, donnees d from public.equipe_securite_avant where type = 'fonction' loop
    if to_regprocedure(r.cle) is not null then
      if r.d->>'config' is null then execute format('alter function %s reset search_path', r.cle); end if;
      if (r.d->>'public')::boolean then execute format('grant execute on function %s to public', r.cle); end if;
      if (r.d->>'anon')::boolean then execute format('grant execute on function %s to anon', r.cle); end if;
      if (r.d->>'authenticated')::boolean then execute format('grant execute on function %s to authenticated', r.cle); end if;
    end if;
  end loop;
end $$;
drop function if exists public.controle_equipe();
drop table public.equipe_securite_avant;
notify pgrst, 'reload schema';
commit;
