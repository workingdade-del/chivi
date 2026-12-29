-- Chiffres du bilan 2026 tels qu'un membre de l'équipe les voit. Lecture seule.
create temporary table resultat_bilan (j jsonb);

do $$
declare
  membre uuid := (select user_id from equipe_membres order by ajoute_le limit 1);
  v jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', membre, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', membre::text, true);
  set local role authenticated;
  v := public.bilan_annuel(2026);
  reset role;
  insert into resultat_bilan values (v);
end $$;

select jsonb_build_object(
  'ventes_nettes', j->'totaux'->'ventes_nettes'->'total',
  'depenses', j->'totaux'->'depenses',
  'depenses_plateforme', j->'totaux'->'depenses_plateforme',
  'depenses_defter', j->'totaux'->'depenses_defter',
  'depenses_credit', j->'totaux'->'depenses_credit',
  'resultat', j->'totaux'->'resultat',
  'ecarts_nets', j->'ecarts_caisse'->'net',
  'dettes_total', j->'dettes'->'total',
  'dettes_avances', j->'dettes'->'avances_dues',
  'dettes_credit', j->'dettes'->'credit',
  'dettes_livreur', j->'dettes'->'livreur',
  'solde_caisse_reel', j->'solde_caisse_reel',
  'suivi', j->'suivi',
  'categories', j->'depenses_categories',
  'salaires', (select jsonb_agg(s) from jsonb_array_elements(j->'salaires') s where s->>'defter' is not null or s->>'plateforme' is not null),
  'doublons_ecartes', j->'doublons_ecartes',
  'commandes', j->'totaux'->'commandes'
) as chiffres
from resultat_bilan;
