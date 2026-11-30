-- Quem fez o registro: só essa pessoa ou um admin pode alterar ou excluir.
ALTER TABLE registros_mi ADD COLUMN usuario_id INTEGER;
ALTER TABLE registros_cf ADD COLUMN usuario_id INTEGER;
-- registros já feitos no app: liga pelo nome do responsável
UPDATE registros_mi SET usuario_id = (SELECT id FROM usuarios WHERE usuarios.nome = registros_mi.responsavel ORDER BY id LIMIT 1) WHERE origem IS NULL;
UPDATE registros_cf SET usuario_id = (SELECT id FROM usuarios WHERE usuarios.nome = registros_cf.responsavel ORDER BY id LIMIT 1) WHERE origem IS NULL;
