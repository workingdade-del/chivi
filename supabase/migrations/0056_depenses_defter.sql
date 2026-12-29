-- ============================================================
-- Dépenses du cahier Defter dans le bilan annuel. Après 0055.
-- Retour en arrière : supabase/rollback/0056_retour.sql
-- Import : node scripts/import-defter.mjs (--apply pour écrire)
-- ============================================================

begin;

create table if not exists historique_depenses (
  id bigint generated always as identity primary key,
  source text not null default 'defter',
  rang integer not null,                  -- position dans le fichier importé
  ligne_defter text not null,
  date date not null,
  date_estimee boolean not null default false,
  description text not null,
  montant integer not null,               -- peut être négatif (correction d'écart)
  categorie text not null,
  dans_le_bilan text not null check (dans_le_bilan in ('oui', 'séparé', 'non')),
  remarque text,
  paye_par text not null check (paye_par in ('caisse', 'Romuald (à rembourser)')),
  rembourse boolean not null default false,
  rembourse_le timestamptz,
  unique (source, rang)
);

create table if not exists bilan_reglages_annee (
  annee integer primary key,
  solde_caisse_reel integer not null default 0 check (solde_caisse_reel >= 0),
  rajouts_caisse integer not null default 0 check (rajouts_caisse >= 0),  -- rajouts de caisse non retenus
  du_livreur integer not null default 0 check (du_livreur >= 0),          -- hors bilan
  updated_at timestamptz not null default now()
);
insert into bilan_reglages_annee (annee, rajouts_caisse, du_livreur) values (2026, 51375, 4200)
on conflict (annee) do nothing;

alter table historique_depenses enable row level security;
alter table bilan_reglages_annee enable row level security;

drop policy if exists "staff read historique_depenses" on historique_depenses;
create policy "staff read historique_depenses" on historique_depenses
  for select to authenticated using ((select public.is_staff()));
drop policy if exists "staff update historique_depenses" on historique_depenses;
create policy "staff update historique_depenses" on historique_depenses
  for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

drop policy if exists "staff read bilan_reglages_annee" on bilan_reglages_annee;
create policy "staff read bilan_reglages_annee" on bilan_reglages_annee
  for select to authenticated using ((select public.is_staff()));
drop policy if exists "staff insert bilan_reglages_annee" on bilan_reglages_annee;
create policy "staff insert bilan_reglages_annee" on bilan_reglages_annee
  for insert to authenticated with check ((select public.is_staff()));
drop policy if exists "staff update bilan_reglages_annee" on bilan_reglages_annee;
create policy "staff update bilan_reglages_annee" on bilan_reglages_annee
  for update to authenticated using ((select public.is_staff())) with check ((select public.is_staff()));

revoke all on historique_depenses, bilan_reglages_annee from anon, authenticated;
grant select on historique_depenses, bilan_reglages_annee to authenticated;
-- Depuis l'application, l'équipe ne peut modifier que la case « remboursé ».
grant update (rembourse, rembourse_le) on historique_depenses to authenticated;
grant insert, update on bilan_reglages_annee to authenticated;
grant select, insert, update, delete on historique_depenses, bilan_reglages_annee to service_role;

-- Regroupe les catégories de la plateforme et du cahier.
create or replace function bilan_categorie_depense(c text) returns text
language sql immutable set search_path = public as $$
  select case
    when bilan_normaliser(c) like 'ingredient%' then 'Ingrédients'
    when bilan_normaliser(c) like 'emballage%' then 'Emballage'
    when bilan_normaliser(c) like 'energie%' then 'Énergie'
    when bilan_normaliser(c) like 'salaire%' or bilan_normaliser(c) like 'personnel%' then 'Salaires'
    when bilan_normaliser(c) like 'equipement%' then 'Équipement'
    when bilan_normaliser(c) like 'dette%' then 'Dette ou avance remboursée'
    when bilan_normaliser(c) like 'frais de retrait%' or bilan_normaliser(c) like 'transport%' then 'Frais de retrait et transport'
    when bilan_normaliser(c) like 'fournitures%' then 'Fournitures et ustensiles'
    when bilan_normaliser(c) like 'non detaille%' then 'Non détaillé'
    else 'Autres'
  end;
$$;
revoke all on function bilan_categorie_depense(text) from public, anon;
grant execute on function bilan_categorie_depense(text) to authenticated, service_role;

create or replace function bilan_annuel(annee integer) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v_debut_annee date := make_date(annee, 1, 1);
  v_fin_annee date := make_date(annee, 12, 31);
  v_aujourdhui date := (now() at time zone 'Africa/Porto-Novo')::date;
  v_reglages bilan_reglages;
  v_lv_min date;
  v_lv_max date;
  v_bascule date; -- premier jour après Loyverse : jamais de double comptage
  v_debut date;   -- premier jour compté pour les commandes de la plateforme
  v_resultat jsonb;
begin
  select * into v_reglages from bilan_reglages where id;
  select min(date), max(date) into v_lv_min, v_lv_max from historique_ventes_jour;
  v_bascule := coalesce(v_lv_max, date '2026-07-31') + 1;
  v_debut := greatest(v_reglages.date_debut_plateforme, v_bascule);

  with
  commandes as (
    select o.id, o.profile_id, o.source, o.payment_method, o.delivery_zone_id, o.created_at,
           o.subtotal, o.discount_amount,
           (o.created_at at time zone 'Africa/Porto-Novo')::date as jour
    from orders o
    where o.status = 'livree'
      and (o.created_at at time zone 'Africa/Porto-Novo')::date between greatest(v_debut_annee, v_debut) and v_fin_annee
  ),
  lignes as (
    select c.jour, oi.product_name, oi.quantity,
           case when c.discount_amount > 0 and c.subtotal + c.discount_amount > 0
                then round(oi.line_total::numeric * c.subtotal / (c.subtotal + c.discount_amount))
                else oi.line_total end as net,
           -- Même règle que lib/margin.ts : coût de la variante, sinon du plat ; 0 = inconnu.
           coalesce(
             nullif(coalesce(v.ingredient_cost, 0) + coalesce(v.packaging_cost, 0), 0)::numeric,
             nullif(coalesce(pc.ingredient_cost, 0) + coalesce(pc.packaging_cost, 0), 0)
           ) as cout_unitaire
    from commandes c
    join order_items oi on oi.order_id = c.id
    left join product_variants v on v.id = oi.product_variant_id
    left join product_costs pc on pc.product_id = oi.product_id
  ),
  lv as (
    select * from historique_ventes_jour where date between v_debut_annee and v_fin_annee
  ),
  jours as (
    select date as jour, 'loyverse' as source, ventes_nettes::numeric as net from lv
    union all
    select jour, 'plateforme', sum(subtotal)::numeric from commandes group by jour
  ),
  fin as (
    select t.id, t.date, t.amount::numeric as amount, coalesce(t.category, 'autre') as categorie,
           a.type = 'dettes' as a_credit, t.description
    from finance_transactions t
    join finance_accounts a on a.id = t.account_id
    -- Sur le compte « Dettes », seules les vraies dépenses (achats à crédit) comptent,
    -- pas les prêts saisis à la main.
    where t.type = 'sortie' and (a.type <> 'dettes' or t.source_type = 'expense')
      and t.date between v_debut_annee and v_fin_annee
  ),
  hd as (
    select * from historique_depenses where date between v_debut_annee and v_fin_annee
  ),
  -- Avant la plateforme, une saisie Finance de même date et même montant qu'une
  -- ligne Defter est un doublon (appariement un pour un).
  fin_rang as (
    select fin.*, row_number() over (partition by date, amount order by id) as rang from fin
  ),
  defter_cles as (
    select date, montant, count(*) as n from hd where dans_le_bilan = 'oui' group by date, montant
  ),
  fin_marquee as (
    select r.*, (r.date < v_bascule and r.rang <= coalesce(k.n, 0)) as doublon
    from fin_rang r left join defter_cles k on k.date = r.date and k.montant = r.amount
  ),
  depenses as (
    select date, amount, bilan_categorie_depense(categorie) as categorie, a_credit, 'plateforme' as origine
    from fin_marquee where not doublon
    union all
    select date, montant::numeric, bilan_categorie_depense(categorie), false, 'defter'
    from hd where dans_le_bilan = 'oui'
  ),
  annee_reglages as (
    select coalesce(max(solde_caisse_reel), 0) as solde_caisse_reel,
           coalesce(max(rajouts_caisse), 0) as rajouts_caisse,
           coalesce(max(du_livreur), 0) as du_livreur
    from bilan_reglages_annee r where r.annee = bilan_annuel.annee
  ),
  -- Période réellement suivie dans le cahier : un achat d'équipement isolé ne
  -- prouve pas que les dépenses courantes étaient notées.
  suivi as (
    select
      (select min(date) from hd where dans_le_bilan = 'oui' and bilan_categorie_depense(categorie) <> 'Équipement') as defter_debut,
      (select max(date) from hd where dans_le_bilan = 'oui' and bilan_categorie_depense(categorie) <> 'Équipement') as defter_fin,
      (select min(date) from depenses where origine = 'plateforme' and date >= v_bascule) as plateforme_debut,
      (select max(date) from depenses where origine = 'plateforme' and date >= v_bascule) as plateforme_fin
  ),
  avances as (
    select ligne_defter, min(date) as date, sum(montant) as montant, bool_and(rembourse) as rembourse,
           string_agg(description, ', ' order by rang) as libelle
    from hd where paye_par <> 'caisse' and dans_le_bilan <> 'non'
    group by ligne_defter
  ),
  t_lv as (
    select sum(ventes_brutes)::numeric as brutes,
           sum(reductions)::numeric as remises,
           sum(remboursements)::numeric as remboursements,
           sum(ventes_nettes)::numeric as nettes,
           (sum(cout_marchandises) filter (where cout_fiable))::numeric as cout,
           (sum(marge_brute) filter (where cout_fiable))::numeric as marge,
           (sum(ventes_nettes) filter (where cout_fiable))::numeric as base_marge
    from lv
  ),
  t_pf as (
    select sum(subtotal + discount_amount)::numeric as brutes,
           sum(discount_amount)::numeric as remises,
           sum(subtotal)::numeric as nettes,
           count(*) as nb
    from commandes
  ),
  t_cout as (
    select (sum(cout_unitaire * quantity) filter (where cout_unitaire is not null and jour >= v_reglages.date_cout_fiable))::numeric as cout,
           (sum(net) filter (where cout_unitaire is not null and jour >= v_reglages.date_cout_fiable))::numeric as base_marge,
           sum(net)::numeric as total_lignes
    from lignes
  ),
  t_dep as (
    select sum(amount)::numeric as total,
           (sum(amount) filter (where origine = 'plateforme'))::numeric as plateforme,
           (sum(amount) filter (where origine = 'defter'))::numeric as defter,
           (sum(amount) filter (where a_credit))::numeric as credit
    from depenses
  ),
  mois as (
    select m,
           make_date(annee, m, 1) as debut,
           (make_date(annee, m, 1) + interval '1 month' - interval '1 day')::date as fin,
           (select sum(ventes_nettes)::numeric from lv where extract(month from date) = m) as loyverse,
           (select sum(subtotal)::numeric from commandes where extract(month from jour) = m) as plateforme,
           (select count(*) from commandes where extract(month from jour) = m) as nb_commandes,
           (select sum(amount)::numeric from depenses where extract(month from date) = m) as depenses
    from generate_series(1, 12) as m
  ),
  premieres as (
    select profile_id, min((created_at at time zone 'Africa/Porto-Novo')::date) as premiere
    from orders
    where status = 'livree' and profile_id is not null
      and (created_at at time zone 'Africa/Porto-Novo')::date >= v_debut
    group by profile_id
  ),
  par_client as (
    select c.profile_id, count(*) as nb, sum(c.subtotal) as montant
    from commandes c where c.profile_id is not null
    group by c.profile_id
  )
  select jsonb_build_object(
    'annee', annee,
    'reglages', jsonb_build_object(
      'date_debut_plateforme', v_debut,
      'date_cout_fiable', v_reglages.date_cout_fiable,
      'loyverse_debut', v_lv_min,
      'loyverse_fin', v_lv_max
    ),
    'a_loyverse', exists (select 1 from lv),
    'a_plateforme', exists (select 1 from commandes) or exists (select 1 from depenses where origine = 'plateforme'),
    'totaux', (
      select jsonb_build_object(
        'ventes_brutes', bilan_par_source(t_lv.brutes, t_pf.brutes),
        'remises', bilan_par_source(t_lv.remises, t_pf.remises),
        -- La plateforme n'enregistre pas de remboursements : NULL, pas 0.
        'remboursements', bilan_par_source(t_lv.remboursements, null),
        'ventes_nettes', bilan_par_source(t_lv.nettes, t_pf.nettes),
        'cout_marchandises', bilan_par_source(t_lv.cout, t_cout.cout),
        'marge_brute', bilan_par_source(t_lv.marge, t_cout.base_marge - t_cout.cout),
        'base_marge', bilan_par_source(t_lv.base_marge, t_cout.base_marge),
        'couverture_cout_plateforme_pct',
          case when t_cout.total_lignes > 0 then round(coalesce(t_cout.base_marge, 0) * 100 / t_cout.total_lignes) end,
        'depenses', t_dep.total,
        'depenses_plateforme', t_dep.plateforme,
        'depenses_defter', t_dep.defter,
        'depenses_credit', t_dep.credit,
        -- Résultat enregistré : toutes les ventes moins toutes les dépenses notées.
        'resultat', case when t_dep.total is not null then bilan_somme(t_lv.nettes, t_pf.nettes) - t_dep.total end,
        'commandes', nullif(t_pf.nb, 0),
        'jours_activite', (select nullif(count(distinct jour), 0) from jours where net > 0),
        'moyenne_jour', (
          select round(bilan_somme(t_lv.nettes, t_pf.nettes) / nullif(count(distinct jour), 0)) from jours where net > 0
        ),
        'meilleur_jour', (
          select jsonb_build_object('date', jour, 'ventes_nettes', sum(net), 'source', min(source))
          from jours group by jour having sum(net) > 0 order by sum(net) desc, jour limit 1
        ),
        'meilleur_mois', (
          select jsonb_build_object('mois', m, 'ventes_nettes', bilan_somme(loyverse, plateforme))
          from mois where bilan_somme(loyverse, plateforme) > 0 order by bilan_somme(loyverse, plateforme) desc, m limit 1
        )
      )
      from t_lv, t_pf, t_cout, t_dep
    ),
    'mois', (
      select jsonb_agg(jsonb_build_object(
        'mois', m,
        'etat', case
          when debut > v_aujourdhui then 'a_venir'
          when fin < coalesce(v_lv_min, v_debut) then 'avant_ouverture'
          when loyverse is null and plateforme is null then
            case when fin < v_debut then 'non_enregistre' else 'aucune_donnee' end
          when (v_lv_min > debut and v_lv_min <= fin)
            or (loyverse is null and v_debut > debut and v_debut <= fin) then 'partiel'
          when v_aujourdhui < fin and plateforme is not null then 'en_cours'
          else 'complet'
        end,
        'loyverse', loyverse,
        'plateforme', plateforme,
        'commandes', nullif(nb_commandes, 0),
        'depenses', depenses
      ) order by m)
      from mois
    ),
    -- Jours entre la fin de Loyverse et la première commande de la plateforme.
    'jours_non_enregistres', coalesce((
      select jsonb_agg(d::date order by d)
      from generate_series(v_bascule, v_debut - 1, interval '1 day') as d
      where d::date between v_debut_annee and v_fin_annee
    ), '[]'::jsonb),
    'jours_semaine', (
      select jsonb_agg(jsonb_build_object(
        'jour', d,
        'loyverse', (select sum(net) from jours where source = 'loyverse' and extract(isodow from jour) = d),
        'plateforme', (select sum(net) from jours where source = 'plateforme' and extract(isodow from jour) = d),
        'jours_activite', (select count(distinct jour) from jours where net > 0 and extract(isodow from jour) = d)
      ) order by d)
      from generate_series(1, 7) as d
    ),
    'articles_loyverse', coalesce((
      select jsonb_agg(jsonb_build_object(
        'article', article, 'famille', famille, 'quantite', quantite, 'ventes_nettes', ventes_nettes
      ) order by ventes_nettes desc, article)
      from historique_ventes_article
      where extract(year from periode_debut) = annee
    ), '[]'::jsonb),
    'plats_plateforme', coalesce((
      select jsonb_agg(jsonb_build_object(
        'mois', p.m, 'plat', p.product_name, 'famille', bilan_famille(p.product_name),
        'quantite', p.quantite, 'ventes_nettes', p.net
      ) order by p.m, p.net desc)
      from (
        select extract(month from jour)::int as m, product_name, sum(quantity) as quantite, sum(net) as net
        from lignes group by 1, 2
      ) p
    ), '[]'::jsonb),
    'clients', (
      select case when count(*) = 0 then null else jsonb_build_object(
        'actifs', count(*),
        'nouveaux', (select count(*) from premieres where premiere between v_debut_annee and v_fin_annee),
        'fideles', count(*) filter (where nb >= 2),
        'panier_moyen', round(sum(montant)::numeric / sum(nb)),
        'frequence', round(sum(nb)::numeric / count(*), 1),
        'top', (
          select jsonb_agg(jsonb_build_object('nom', t.nom, 'commandes', t.nb, 'montant', t.montant) order by t.montant desc, t.nom)
          from (
            select coalesce(nullif(btrim(p.full_name), ''), p.whatsapp_phone) as nom, pc.nb, pc.montant
            from par_client pc join profiles p on p.id = pc.profile_id
            order by pc.montant desc, 1
            limit 10
          ) t
        )
      ) end
      from par_client
    ),
    'zones', coalesce((
      select jsonb_agg(jsonb_build_object('zone', z.nom, 'commandes', z.nb, 'ventes_nettes', z.net) order by z.net desc)
      from (
        select dz.name as nom, count(*) as nb, sum(c.subtotal) as net
        from commandes c left join delivery_zones dz on dz.id = c.delivery_zone_id
        group by dz.name
      ) z
    ), '[]'::jsonb),
    'paiements', coalesce((
      select jsonb_agg(jsonb_build_object('mode', p.payment_method, 'commandes', p.nb, 'ventes_nettes', p.net) order by p.net desc)
      -- Même règle que les heures : les saisies a posteriori ont un mode par défaut, non fiable.
      from (
        select payment_method, count(*) as nb, sum(subtotal) as net
        from commandes where source in ('flow', 'staff_manual')
        group by payment_method
      ) p
    ), '[]'::jsonb),
    -- Seules les commandes saisies en direct ont une heure réelle : les saisies
    -- a posteriori (admin, journal WhatsApp) portent l'heure de la saisie.
    'heures', coalesce((
      select jsonb_agg(jsonb_build_object('heure', h.heure, 'commandes', h.nb, 'ventes_nettes', h.net) order by h.heure)
      from (
        select extract(hour from created_at at time zone 'Africa/Porto-Novo')::int as heure, count(*) as nb, sum(subtotal) as net
        from commandes where source in ('flow', 'staff_manual')
        group by 1
      ) h
    ), '[]'::jsonb),
    'commandes_avec_heure', (select count(*) from commandes where source in ('flow', 'staff_manual')),
    'depenses_categories', coalesce((
      select jsonb_agg(jsonb_build_object('categorie', d.categorie, 'montant', d.total, 'defter', d.defter, 'plateforme', d.plateforme)
                       order by d.total desc, d.categorie)
      from (
        select categorie, sum(amount) as total,
               coalesce(sum(amount) filter (where origine = 'defter'), 0) as defter,
               coalesce(sum(amount) filter (where origine = 'plateforme'), 0) as plateforme
        from depenses group by categorie
      ) d
    ), '[]'::jsonb),
    'suivi', (
      select jsonb_build_object(
        'defter_debut', s.defter_debut,
        'defter_fin', s.defter_fin,
        'plateforme_debut', s.plateforme_debut,
        'plateforme_fin', s.plateforme_fin,
        'non_enregistre', (
          select coalesce(jsonb_agg(jsonb_build_object('debut', p.debut, 'fin', p.fin) order by p.debut), '[]'::jsonb)
          from (values
            (v_lv_min, s.defter_debut - 1),
            (s.defter_fin + 1, s.plateforme_debut - 1)
          ) as p(debut, fin)
          where p.debut is not null and p.fin is not null and p.debut <= p.fin
        )
      )
      from suivi s
    ),
    'ecarts_caisse', (
      select case when count(*) = 0 then null else jsonb_build_object(
        'sorties', sum(hd.montant),
        'rajouts', (select rajouts_caisse from annee_reglages),
        'net', sum(hd.montant) - (select rajouts_caisse from annee_reglages),
        'lignes', jsonb_agg(jsonb_build_object('date', hd.date, 'description', hd.description, 'montant', hd.montant) order by hd.date, hd.rang)
      ) end
      from hd where hd.dans_le_bilan = 'séparé'
    ),
    'dettes', (
      select jsonb_build_object(
        'avances', coalesce((select jsonb_agg(to_jsonb(a) order by a.date, a.ligne_defter) from avances a), '[]'::jsonb),
        'avances_dues', coalesce((select sum(montant) from avances where not rembourse), 0),
        'credit', coalesce((select credit from t_dep), 0),
        'livreur', r.du_livreur,
        'total', coalesce((select sum(montant) from avances where not rembourse), 0)
                 + coalesce((select credit from t_dep), 0) + r.du_livreur
      )
      from annee_reglages r
    ),
    'salaires', (
      select jsonb_agg(jsonb_build_object(
        'mois', m,
        'defter', (select sum(amount) from depenses where categorie = 'Salaires' and origine = 'defter' and extract(month from date) = m),
        'plateforme', (select sum(amount) from depenses where categorie = 'Salaires' and origine = 'plateforme' and extract(month from date) = m)
      ) order by m)
      from generate_series(1, 12) as m
    ),
    'solde_caisse_reel', (select solde_caisse_reel from annee_reglages),
    'doublons_ecartes', coalesce((
      select jsonb_agg(jsonb_build_object('date', date, 'montant', amount, 'description', description) order by date)
      from fin_marquee where doublon
    ), '[]'::jsonb)
  )
  into v_resultat;

  return v_resultat;
end $$;

notify pgrst, 'reload schema';

commit;
