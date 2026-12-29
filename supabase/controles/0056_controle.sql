-- Contrôle de 0056 (après l'import Defter). TOUT est annulé (rollback).
-- Une erreur "ECHEC ..." signale un comportement incorrect.
begin;

do $$
declare
  membre uuid := (select user_id from equipe_membres order by ajoute_le limit 1);
  compte uuid := (select id from finance_accounts where name = 'Dépenses' order by created_at limit 1);
  avant jsonb;
  apres jsonb;
  n int;
  attendu numeric;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', membre, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', membre::text, true);
  set local role authenticated;
  avant := bilan_annuel(2026);
  reset role;

  -- Trois saisies Finance du 20 mai à 2 500 F : le cahier en contient deux, donc
  -- deux doublons écartés et une dépense comptée. Plus une saisie sans équivalent.
  insert into finance_transactions (account_id, type, amount, description, date, source_type)
  select compte, 'sortie', v.m, 'controle 0056', v.d, 'manual'
  from (values (2500, date '2026-05-20'), (2500, date '2026-05-20'), (2500, date '2026-05-20'), (999, date '2026-05-02')) as v(m, d);

  set local role authenticated;
  apres := bilan_annuel(2026);
  attendu := (avant->'totaux'->>'depenses')::numeric + 2500 + 999;
  if (apres->'totaux'->>'depenses')::numeric <> attendu then
    raise exception 'ECHEC doublons : dépenses % au lieu de %', apres->'totaux'->>'depenses', attendu;
  end if;
  if jsonb_array_length(apres->'doublons_ecartes') <> jsonb_array_length(avant->'doublons_ecartes') + 2 then
    raise exception 'ECHEC doublons : % ligne(s) écartée(s)', jsonb_array_length(apres->'doublons_ecartes');
  end if;

  update historique_depenses set rembourse = true, rembourse_le = now() where ligne_defter = 'D33';
  apres := bilan_annuel(2026);
  if (apres->'dettes'->>'avances_dues')::numeric <> (avant->'dettes'->>'avances_dues')::numeric - 15000 then
    raise exception 'ECHEC remboursé : avances dues %', apres->'dettes'->>'avances_dues';
  end if;

  begin
    update historique_depenses set montant = 0 where ligne_defter = 'D33';
    raise exception 'ECHEC droits : un montant est modifiable depuis l''application';
  exception when insufficient_privilege then null;
  end;

  insert into bilan_reglages_annee (annee, solde_caisse_reel) values (2026, 1000)
  on conflict (annee) do update set solde_caisse_reel = excluded.solde_caisse_reel;
  if (bilan_annuel(2026)->>'solde_caisse_reel')::int <> 1000 then
    raise exception 'ECHEC solde de caisse non enregistré';
  end if;

  -- Compte connecté hors équipe.
  reset role;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000000","role":"authenticated"}', true);
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000000', true);
  set local role authenticated;
  select count(*) into n from historique_depenses;
  if n <> 0 then raise exception 'ECHEC accès : % lignes visibles hors équipe', n; end if;
  select count(*) into n from bilan_reglages_annee;
  if n <> 0 then raise exception 'ECHEC accès : réglages visibles hors équipe'; end if;
  update historique_depenses set rembourse = false where ligne_defter = 'D33';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'ECHEC accès : modification hors équipe'; end if;
  if (bilan_annuel(2026)->'totaux'->>'depenses') is not null then
    raise exception 'ECHEC accès : dépenses visibles hors équipe';
  end if;
  reset role;

  set local role anon;
  begin
    select count(*) into n from historique_depenses;
    raise exception 'ECHEC accès : le public lit historique_depenses';
  exception when insufficient_privilege then null;
  end;
  reset role;
end $$;

rollback;

select 'OK : doublons, remboursé, solde de caisse et accès (tout annulé)' as controle_0056;
