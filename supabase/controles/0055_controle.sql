-- Contrôle de 0055 sur une commande livrée existante. TOUT est annulé (rollback).
-- Une erreur "ECHEC ..." signale un comportement incorrect.
begin;

do $$
declare
  cmd orders%rowtype;
  montant numeric;
  nb int;
begin
  select o.* into cmd
  from orders o
  where o.status = 'livree'
    and (select count(*) from finance_transactions t where t.source_type = 'order' and t.source_id = o.id) = 1
  order by o.created_at desc
  limit 1;
  if cmd.id is null then
    raise exception 'ECHEC : aucune commande livrée avec une vente pour le contrôle';
  end if;

  update orders set subtotal = cmd.subtotal + 100 where id = cmd.id;
  select amount into montant from finance_transactions where source_type = 'order' and source_id = cmd.id;
  if montant is distinct from cmd.subtotal + 100 then
    raise exception 'ECHEC modification : vente à % au lieu de %', montant, cmd.subtotal + 100;
  end if;

  update orders set status = 'annulee' where id = cmd.id;
  select count(*) into nb from finance_transactions where source_type = 'order' and source_id = cmd.id;
  if nb <> 0 then
    raise exception 'ECHEC annulation : % vente(s) restante(s)', nb;
  end if;

  update orders set status = 'livree' where id = cmd.id;
  select count(*) into nb from finance_transactions where source_type = 'order' and source_id = cmd.id;
  if nb <> 1 then
    raise exception 'ECHEC relivraison : % vente(s) au lieu de 1', nb;
  end if;

  delete from orders where id = cmd.id;
  select count(*) into nb from finance_transactions where source_type = 'order' and source_id = cmd.id;
  if nb <> 0 then
    raise exception 'ECHEC suppression : % vente(s) restante(s)', nb;
  end if;
end $$;

rollback;

select 'OK : modification, annulation, relivraison et suppression (tout annulé)' as controle_0055;
