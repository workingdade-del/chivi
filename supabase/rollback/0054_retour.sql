-- Refuse de détruire un journal tant que ses corrections ne sont pas annulées.
do $$
begin
  if exists (select 1 from public.finance_corrections_log where annule_le is null)
     or exists (select 1 from public.clients_fusion_log where annule_le is null) then
    raise exception 'Annulez d''abord les corrections (supabase/corrections/nettoyage_retour.sql).';
  end if;
end $$;
drop table if exists public.finance_corrections_log, public.clients_fusion_log;
notify pgrst, 'reload schema';
