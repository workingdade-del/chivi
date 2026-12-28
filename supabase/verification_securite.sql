-- Simule un compte connecté qui n'est PAS dans l'équipe. Rien n'est enregistré.
-- Lancer chaque bloc séparément (le SQL Editor n'affiche que le dernier résultat).

-- Bloc 1 : attendu est_equipe = false et 0 partout.
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000000","role":"authenticated"}';
select public.is_staff() as est_equipe,
       (select count(*) from orders) as commandes,
       (select count(*) from profiles) as clients,
       (select count(*) from finance_transactions) as finances,
       (select count(*) from whatsapp_messages) as messages,
       (select count(*) from all_conversations) as conversations;
rollback;

-- Bloc 2 : DOIT être refusé ("new row violates row-level security policy").
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000000","role":"authenticated"}';
insert into finance_accounts (name, type) values ('intrus', 'personnalise');
rollback;

-- Bloc 3 : contre-épreuve avec un membre réel. Attendu est_equipe = true.
begin;
select set_config('request.jwt.claims',
  json_build_object('sub', (select user_id from equipe_membres limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
select public.is_staff() as est_equipe, (select count(*) from orders) as commandes;
rollback;
