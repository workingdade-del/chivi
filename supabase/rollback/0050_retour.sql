-- Supprime le bilan et l'historique Loyverse importé (les CSV permettent de le réimporter).
-- Ne touche à aucune commande ni donnée Finance.
begin;
drop function if exists public.bilan_annuel(integer);
drop table if exists public.historique_ventes_jour, public.historique_ventes_article,
                     public.bilan_familles_regles, public.bilan_reglages;
drop function if exists public.bilan_marquer_cout_fiable();
drop function if exists public.bilan_recalculer_cout_fiable();
drop function if exists public.bilan_famille(text);
drop function if exists public.bilan_normaliser(text);
drop function if exists public.bilan_par_source(numeric, numeric);
drop function if exists public.bilan_somme(numeric, numeric);
notify pgrst, 'reload schema';
commit;
