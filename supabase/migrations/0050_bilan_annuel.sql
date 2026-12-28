-- ============================================================
-- Bilan annuel : historique Loyverse (avant la plateforme) + fonction de calcul.
-- Ne modifie AUCUNE donnée existante. Ré-exécutable sans risque.
-- À appliquer AVANT le script scripts/import-loyverse-historique.mjs.
-- ============================================================

-- ------------------------------------------------------------
-- Réglages (une seule ligne)
-- ------------------------------------------------------------
create table if not exists bilan_reglages (
  id boolean primary key default true check (id),
  -- DATE_DEBUT_PLATEFORME : première vraie commande de la plateforme.
  date_debut_plateforme date not null default '2026-08-03',
  -- Avant cette date, les coûts Loyverse n'étaient presque pas saisis.
  date_cout_fiable date not null default '2026-04-04',
  updated_at timestamptz not null default now()
);
insert into bilan_reglages (id) values (true) on conflict (id) do nothing;

-- ------------------------------------------------------------
-- Historique Loyverse : ventes par jour
-- ------------------------------------------------------------
create table if not exists historique_ventes_jour (
  date date primary key,
  ventes_brutes integer not null,
  remboursements integer not null,
  reductions integer not null,
  ventes_nettes integer not null,
  cout_marchandises integer not null,
  marge_brute integer not null,
  source text not null default 'loyverse',
  cout_fiable boolean not null default false
);

-- cout_fiable est toujours déduit de bilan_reglages.date_cout_fiable.
create or replace function bilan_marquer_cout_fiable() returns trigger
language plpgsql set search_path = public as $$
begin
  new.cout_fiable := new.date >= (select date_cout_fiable from bilan_reglages where id);
  return new;
end $$;

drop trigger if exists historique_ventes_jour_cout_fiable on historique_ventes_jour;
create trigger historique_ventes_jour_cout_fiable
  before insert or update on historique_ventes_jour
  for each row execute function bilan_marquer_cout_fiable();

create or replace function bilan_recalculer_cout_fiable() returns trigger
language plpgsql set search_path = public as $$
begin
  update historique_ventes_jour set cout_fiable = cout_fiable where true;
  return new;
end $$;

drop trigger if exists bilan_reglages_cout_fiable on bilan_reglages;
create trigger bilan_reglages_cout_fiable
  after update of date_cout_fiable on bilan_reglages
  for each row execute function bilan_recalculer_cout_fiable();

-- ------------------------------------------------------------
-- Historique Loyverse : ventes par article (cumul de la période, sans dates)
-- ------------------------------------------------------------
create table if not exists historique_ventes_article (
  article text primary key, -- l'UGS n'est PAS unique (10001 sert à deux plats)
  ugs text,
  categorie text,
  famille text not null default 'Autres',
  quantite numeric(12, 3) not null,
  ventes_brutes integer not null,
  remboursements integer not null,
  reductions integer not null,
  ventes_nettes integer not null,
  cout_marchandises integer not null,
  marge_brute integer not null,
  source text not null default 'loyverse',
  periode_debut date not null,
  periode_fin date not null
);

-- ------------------------------------------------------------
-- Règles de regroupement par famille, modifiables ici sans toucher au code.
-- "motif" est un motif LIKE comparé au nom en minuscules, sans accents.
-- Plus petite priorité = appliquée en premier.
-- ------------------------------------------------------------
create table if not exists bilan_familles_regles (
  motif text primary key,
  famille text not null,
  priorite integer not null default 100
);

insert into bilan_familles_regles (motif, famille, priorite) values
  ('%akassa%', 'Akassa', 10),
  ('monyo%', 'Akassa', 10),
  ('atassi%', 'Atassi', 20),
  ('atcheke%', 'Atcheke', 20),
  ('spaghetti%', 'Spaghetti', 20),
  ('plat spaghetti%', 'Spaghetti', 20),
  ('riz %', 'Riz', 20),
  ('poulet dg%', 'Riz', 20),
  ('frite%', 'Frites et alloco', 20),
  ('alloco%', 'Frites et alloco', 20),
  ('portion d''alloco', 'Frites et alloco', 20),
  ('portion alloco', 'Frites et alloco', 20),
  ('portion de frites', 'Frites et alloco', 20),
  ('haricot%', 'Haricot', 20),
  ('pate rouge%', 'Pâte rouge et Piron', 20),
  ('portion de pate rouge', 'Pâte rouge et Piron', 20),
  ('piron rouge%', 'Pâte rouge et Piron', 20),
  ('couscous%', 'Couscous', 20),
  ('portion couscous%', 'Couscous', 20),
  ('tchep%', 'Tchep', 20),
  ('tchayo%', 'Tchayo', 20),
  ('gboman%', 'Gboman', 20),
  ('poulet mayo%', 'Poulet et poisson (à la carte)', 30),
  ('poisson frit', 'Poulet et poisson (à la carte)', 30),
  ('cuisse de poulet', 'Poulet et poisson (à la carte)', 30),
  ('jus%', 'Boissons', 40),
  ('coca cola%', 'Boissons', 40),
  ('ajout 100', 'Suppléments et divers', 40),
  ('fromage', 'Suppléments et divers', 40),
  ('variable', 'Suppléments et divers', 40)
on conflict (motif) do nothing;

create or replace function bilan_normaliser(t text) returns text
language sql immutable as $$
  select btrim(translate(lower(coalesce(t, '')), 'àâäçéèêëîïôöùûü’', 'aaaceeeeiioouuu'''));
$$;

create or replace function bilan_famille(nom text) returns text
language sql stable set search_path = public as $$
  select coalesce(
    (select famille from bilan_familles_regles
      where bilan_normaliser(nom) like motif
      order by priorite, length(motif) desc, motif
      limit 1),
    'Autres');
$$;

-- ------------------------------------------------------------
-- Droits : lecture réservée au personnel connecté (même convention que les
-- autres tables Admin), écriture réservée à la clé service (script d'import).
-- ------------------------------------------------------------
alter table bilan_reglages enable row level security;
alter table historique_ventes_jour enable row level security;
alter table historique_ventes_article enable row level security;
alter table bilan_familles_regles enable row level security;

drop policy if exists "staff read bilan_reglages" on bilan_reglages;
create policy "staff read bilan_reglages" on bilan_reglages for select to authenticated using (true);
drop policy if exists "staff read historique_ventes_jour" on historique_ventes_jour;
create policy "staff read historique_ventes_jour" on historique_ventes_jour for select to authenticated using (true);
drop policy if exists "staff read historique_ventes_article" on historique_ventes_article;
create policy "staff read historique_ventes_article" on historique_ventes_article for select to authenticated using (true);
drop policy if exists "staff read bilan_familles_regles" on bilan_familles_regles;
create policy "staff read bilan_familles_regles" on bilan_familles_regles for select to authenticated using (true);

revoke all on bilan_reglages, historique_ventes_jour, historique_ventes_article, bilan_familles_regles from anon;
grant select on bilan_reglages, historique_ventes_jour, historique_ventes_article, bilan_familles_regles to authenticated;
grant select, insert, update, delete on bilan_reglages, historique_ventes_jour, historique_ventes_article, bilan_familles_regles to service_role;

-- ------------------------------------------------------------
-- Calculs
-- ------------------------------------------------------------
-- Somme de deux sources : NULL seulement si les deux sont absentes.
create or replace function bilan_somme(a numeric, b numeric) returns numeric
language sql immutable as $$
  select case when a is null and b is null then null else coalesce(a, 0) + coalesce(b, 0) end;
$$;

create or replace function bilan_par_source(a numeric, b numeric) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_build_object('loyverse', a, 'plateforme', b, 'total', bilan_somme(a, b));
$$;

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
  depenses as (
    select t.date, t.amount, coalesce(t.category, 'autre') as categorie,
           a.type = 'dettes' as a_credit
    from finance_transactions t
    join finance_accounts a on a.id = t.account_id
    -- Sur le compte « Dettes », seules les vraies dépenses (achats à crédit) comptent,
    -- pas les prêts saisis à la main.
    where t.type = 'sortie' and (a.type <> 'dettes' or t.source_type = 'expense')
      and t.date between greatest(v_debut_annee, v_bascule) and v_fin_annee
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
    'a_plateforme', exists (select 1 from commandes) or exists (select 1 from depenses),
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
        'depenses_credit', t_dep.credit,
        'benefice_net', case when t_pf.nettes is not null and t_dep.total is not null then t_pf.nettes - t_dep.total end,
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
      select jsonb_agg(jsonb_build_object('categorie', d.categorie, 'montant', d.total) order by d.total desc)
      from (select categorie, sum(amount) as total from depenses group by categorie) d
    ), '[]'::jsonb)
  )
  into v_resultat;

  return v_resultat;
end $$;

revoke all on function bilan_annuel(integer) from public, anon;
grant execute on function bilan_annuel(integer) to authenticated, service_role;
grant execute on function bilan_famille(text), bilan_normaliser(text), bilan_somme(numeric, numeric), bilan_par_source(numeric, numeric) to authenticated, service_role;

notify pgrst, 'reload schema';
