do $$
begin
  if to_regprocedure('public.controle_equipe()') is not null then
    raise exception 'Annulez d''abord 0053 (sinon plus personne n''a accès).';
  end if;
end $$;
delete from public.equipe_membres
where user_id in ('23961467-eeb0-4bc5-998f-560655f19a0d', '75c6f984-91ad-49d3-9f2b-280b5e34e53c', '5cb68e55-3773-4f29-b376-16a6eb557c8a');
