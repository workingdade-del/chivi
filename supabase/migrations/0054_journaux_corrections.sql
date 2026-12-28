-- Journaux des corrections de données (Finance, fusion de fiches). Après 0053.
create table if not exists public.finance_corrections_log (
  id bigint generated always as identity primary key,
  corrige_le timestamptz not null default now(),
  operation text not null check (operation in ('suppression', 'montant')),
  transaction_id uuid not null,
  order_number text,
  ancien_montant numeric not null,
  nouveau_montant numeric,            -- null = ligne supprimée
  ancienne_ligne jsonb not null,
  annule_le timestamptz
);

create table if not exists public.clients_fusion_log (
  id bigint generated always as identity primary key,
  fusionne_le timestamptz not null default now(),
  profil_conserve uuid not null,
  profil_supprime jsonb not null,
  commandes uuid[] not null,
  messages uuid[] not null,
  points uuid[] not null,
  annule_le timestamptz
);

alter table public.finance_corrections_log enable row level security;
alter table public.clients_fusion_log enable row level security;
drop policy if exists "staff read finance_corrections_log" on public.finance_corrections_log;
create policy "staff read finance_corrections_log" on public.finance_corrections_log
  for select to authenticated using ((select public.is_staff()));
drop policy if exists "staff read clients_fusion_log" on public.clients_fusion_log;
create policy "staff read clients_fusion_log" on public.clients_fusion_log
  for select to authenticated using ((select public.is_staff()));

revoke all on public.finance_corrections_log, public.clients_fusion_log from anon, authenticated;
grant select on public.finance_corrections_log, public.clients_fusion_log to authenticated;
grant select, insert, update on public.finance_corrections_log, public.clients_fusion_log to service_role;

notify pgrst, 'reload schema';
