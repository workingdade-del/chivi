-- La vente Finance suit sa commande, quel que soit le chemin (Admin, API, SQL) :
--   commande supprimée, ou qui quitte le statut "livree" -> vente supprimée ;
--   sous-total modifié                                  -> montant aligné.
-- La création reste assurée par orders_create_sales_transaction (0041/0044).
-- Chaque changement est journalisé avec l'ancienne ligne. Après 0051.

begin;

create table if not exists public.finance_sync_log (
  id bigint generated always as identity primary key,
  cree_le timestamptz not null default now(),
  operation text not null check (operation in ('suppression', 'montant')),
  order_id uuid not null,
  order_number text,
  transaction_id uuid not null,
  ancien_montant numeric not null,
  nouveau_montant numeric,            -- null = ligne supprimée
  ancienne_ligne jsonb not null
);

alter table public.finance_sync_log enable row level security;
drop policy if exists "staff read finance_sync_log" on public.finance_sync_log;
create policy "staff read finance_sync_log" on public.finance_sync_log
  for select to authenticated using ((select public.is_staff()));
revoke all on public.finance_sync_log from anon, authenticated;
grant select on public.finance_sync_log to authenticated;
grant select, insert on public.finance_sync_log to service_role;

create or replace function public.sync_sales_transaction_with_order()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  retirer boolean;
begin
  if tg_op = 'DELETE' then
    retirer := true;
  else
    retirer := old.status = 'livree' and new.status is distinct from 'livree';
  end if;

  if retirer then
    with supprimees as (
      delete from finance_transactions
      where source_type = 'order' and source_id = old.id
      returning *
    )
    insert into finance_sync_log
      (operation, order_id, order_number, transaction_id, ancien_montant, nouveau_montant, ancienne_ligne)
    select 'suppression', old.id, old.order_number, s.id, s.amount, null, to_jsonb(s)
    from supprimees s;
  elsif new.subtotal is distinct from old.subtotal then
    insert into finance_sync_log
      (operation, order_id, order_number, transaction_id, ancien_montant, nouveau_montant, ancienne_ligne)
    select 'montant', old.id, old.order_number, t.id, t.amount, new.subtotal, to_jsonb(t)
    from finance_transactions t
    where t.source_type = 'order' and t.source_id = old.id and t.amount is distinct from new.subtotal;

    update finance_transactions
    set amount = new.subtotal
    where source_type = 'order' and source_id = old.id and amount is distinct from new.subtotal;
  end if;

  return null;
end;
$$;

revoke all on function public.sync_sales_transaction_with_order() from public, anon, authenticated;

drop trigger if exists orders_sync_finance_update on public.orders;
create trigger orders_sync_finance_update
  after update of status, subtotal on public.orders
  for each row
  when (old.status is distinct from new.status or old.subtotal is distinct from new.subtotal)
  execute function public.sync_sales_transaction_with_order();

drop trigger if exists orders_sync_finance_delete on public.orders;
create trigger orders_sync_finance_delete
  after delete on public.orders
  for each row
  execute function public.sync_sales_transaction_with_order();

notify pgrst, 'reload schema';

commit;
