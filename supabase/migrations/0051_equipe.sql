-- Table des membres de l'équipe + is_staff(). Sans effet sur les accès tant que
-- 0053 n'est pas appliquée. Idempotente.
-- L'appartenance n'est modifiable ni par l'utilisateur ni par l'application
-- connectée : uniquement en SQL Editor ou avec la clé service.

create table if not exists public.equipe_membres (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nom text,
  ajoute_le timestamptz not null default now()
);

alter table public.equipe_membres enable row level security;
-- Aucune policy : la table est invisible pour anon et authenticated.
revoke all on public.equipe_membres from anon, authenticated;
grant select, insert, update, delete on public.equipe_membres to service_role;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.equipe_membres m where m.user_id = auth.uid());
$$;

revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated, service_role;

notify pgrst, 'reload schema';
