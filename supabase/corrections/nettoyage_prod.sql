-- PRODUCTION UNIQUEMENT (lfbkhodlmphtmizobmzv). Après 0054 et une sauvegarde.
-- Tout ou rien : la moindre différence avec l'état constaté annule tout.
begin;

create temp table corrections (transaction_id uuid, operation text, order_number text, ancien numeric, nouveau numeric) on commit drop;
insert into corrections values
  ('8b493105-439c-486e-b761-afa3f7b7489a', 'suppression', 'CHV-2115', 1500, null),
  ('a5001678-b49e-4202-95dc-11901bc26749', 'suppression', 'CHV-2169', 3000, null),
  ('7a6f119f-0463-427c-a786-45f578a1a96d', 'suppression', 'CHV-2246', 2500, null),
  ('c60c1ddd-197a-4ba1-98f1-c007cf2e09b7', 'suppression', 'CHV-2247', 4000, null),
  ('0b8abfde-72e7-4563-a2db-9e04e9fee299', 'montant', 'CHV-2088', 1000, 1200),
  ('45b06617-15e0-4229-bcf4-a80ca2c0a2d8', 'montant', 'CHV-2108', 1200, 2200),
  ('839faf69-5b36-4150-98f4-718e29756731', 'montant', 'CHV-2111', 4000, 2500),
  ('98f20aa6-866a-4b1f-8ff3-8c406345f3f7', 'montant', 'CHV-2153', 3500, 3000),
  ('e9098471-1b2a-401b-a277-b70bda36a43a', 'montant', 'CHV-2181', 3000, 2500),
  ('1c696fc3-8399-4128-83ce-7d41e176776e', 'montant', 'CHV-2194', 3000, 2500);

do $$
begin
  if (select count(*) from corrections c join finance_transactions t
        on t.id = c.transaction_id and t.amount = c.ancien and t.source_type = 'order') <> 10 then
    raise exception 'Les 10 lignes Finance ne sont plus dans l''état constaté. Rien n''a été modifié.';
  end if;
  if exists (select 1 from corrections c join finance_transactions t on t.id = c.transaction_id
             join orders o on o.id = t.source_id where c.operation = 'suppression') then
    raise exception 'Une vente à supprimer a encore sa commande. Rien n''a été modifié.';
  end if;
  if exists (select 1 from corrections c join finance_transactions t on t.id = c.transaction_id
             left join orders o on o.id = t.source_id
             where c.operation = 'montant' and (o.order_number is distinct from c.order_number or o.subtotal <> c.nouveau)) then
    raise exception 'Un montant ne correspond plus à la commande. Rien n''a été modifié.';
  end if;
end $$;

insert into finance_corrections_log (operation, transaction_id, order_number, ancien_montant, nouveau_montant, ancienne_ligne)
select c.operation, t.id, c.order_number, c.ancien, c.nouveau, to_jsonb(t)
from corrections c join finance_transactions t on t.id = c.transaction_id;

delete from finance_transactions t using corrections c where t.id = c.transaction_id and c.operation = 'suppression';
update finance_transactions t set amount = c.nouveau from corrections c where t.id = c.transaction_id and c.operation = 'montant';

-- Fusion des deux fiches « Océ » (même logique que /api/admin/clients/merge) :
-- la fiche complète est conservée avec son numéro et ses informations.
do $$
declare
  garde constant uuid := 'bfb5db31-4268-4e2e-ab34-cdb735bb72db';
  doublon constant uuid := '0ffb0465-3596-442f-82c6-5fcd31202ebc';
begin
  if (select count(*) from profiles where id in (garde, doublon)) <> 2 then
    raise exception 'Fiches Océ introuvables ou déjà fusionnées. Rien n''a été modifié.';
  end if;
  insert into clients_fusion_log (profil_conserve, profil_supprime, commandes, messages, points)
  select garde, to_jsonb(p),
         array(select id from orders where profile_id = doublon),
         array(select id from whatsapp_messages where profile_id = doublon),
         array(select id from loyalty_transactions where profile_id = doublon)
  from profiles p where p.id = doublon;
  update orders set profile_id = garde where profile_id = doublon;
  update whatsapp_messages set profile_id = garde where profile_id = doublon;
  update loyalty_transactions set profile_id = garde where profile_id = doublon;
  delete from profiles where id = doublon;
end $$;

do $$
declare
  finance numeric;
  commandes numeric;
begin
  select coalesce(sum(amount), 0) into finance from finance_transactions where source_type = 'order';
  select coalesce(sum(subtotal), 0) into commandes from orders where status = 'livree';
  if finance <> commandes then
    raise exception 'Finance (%) et commandes (%) restent différents. Rien n''a été modifié.', finance, commandes;
  end if;
end $$;

commit;

select operation, order_number, ancien_montant, nouveau_montant, corrige_le from finance_corrections_log order by operation, order_number;
