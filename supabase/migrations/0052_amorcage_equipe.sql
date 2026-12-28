-- Comptes d'équipe confirmés par leur usage en production (ids, pas d'e-mails ici) :
-- les deux se sont déjà connectés ; le compte « équipe » a envoyé des newsletters.
-- Sur un autre projet, ces ids n'existent pas : rien n'est ajouté.
insert into public.equipe_membres (user_id, nom)
select id, email from auth.users
where id in ('23961467-eeb0-4bc5-998f-560655f19a0d', '75c6f984-91ad-49d3-9f2b-280b5e34e53c')
on conflict (user_id) do nothing;
