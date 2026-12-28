-- Annule nettoyage_prod.sql à partir des journaux.
begin;
insert into finance_transactions
select (jsonb_populate_record(null::finance_transactions, ancienne_ligne)).*
from finance_corrections_log where operation = 'suppression' and annule_le is null;

update finance_transactions t set amount = l.ancien_montant
from finance_corrections_log l
where l.transaction_id = t.id and l.operation = 'montant' and l.annule_le is null;

insert into profiles
select (jsonb_populate_record(null::profiles, profil_supprime)).*
from clients_fusion_log where annule_le is null;

update orders o set profile_id = (l.profil_supprime->>'id')::uuid
from clients_fusion_log l where l.annule_le is null and o.id = any(l.commandes);
update whatsapp_messages m set profile_id = (l.profil_supprime->>'id')::uuid
from clients_fusion_log l where l.annule_le is null and m.id = any(l.messages);
update loyalty_transactions y set profile_id = (l.profil_supprime->>'id')::uuid
from clients_fusion_log l where l.annule_le is null and y.id = any(l.points);

update finance_corrections_log set annule_le = now() where annule_le is null;
update clients_fusion_log set annule_le = now() where annule_le is null;
commit;
