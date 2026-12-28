-- Retire la synchronisation Finance <-> commandes (retour à l'ancien comportement).
-- Le journal est conservé s'il contient des lignes : il permet de retrouver
-- les ventes modifiées ou supprimées (colonne ancienne_ligne).
begin;

drop trigger if exists orders_sync_finance_update on public.orders;
drop trigger if exists orders_sync_finance_delete on public.orders;
drop function if exists public.sync_sales_transaction_with_order();

do $$
begin
  if to_regclass('public.finance_sync_log') is not null then
    if exists (select 1 from public.finance_sync_log) then
      raise notice 'finance_sync_log contient des lignes : table conservée.';
    else
      drop table public.finance_sync_log;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';

commit;
