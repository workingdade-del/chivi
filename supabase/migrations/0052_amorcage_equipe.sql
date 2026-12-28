-- Comptes d'équipe confirmés par leur usage en production (ids, pas d'e-mails ici) :
-- les deux se sont déjà connectés ; le compte « équipe » a envoyé des newsletters.
-- Le 3e id est staff@ sur le projet de TEST. Un id absent d'un projet est ignoré.
insert into public.equipe_membres (user_id, nom)
select id, email from auth.users
where id in ('23961467-eeb0-4bc5-998f-560655f19a0d', '75c6f984-91ad-49d3-9f2b-280b5e34e53c', '5cb68e55-3773-4f29-b376-16a6eb557c8a')
on conflict (user_id) do nothing;
