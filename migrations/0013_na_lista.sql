-- Conferência com a lista do SharePoint (fluxo agendado, sem permissão de administrador do site):
-- quando o registro aparece na lista, guarda a hora; se depois sumir da lista, o app apaga (vai para a lixeira).
ALTER TABLE registros_mi ADD COLUMN na_lista_em TEXT;
ALTER TABLE registros_cf ADD COLUMN na_lista_em TEXT;
