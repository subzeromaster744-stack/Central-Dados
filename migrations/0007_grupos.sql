-- Grupos (tanques) da Central de Fluidos, cada um numa seção.
-- Ex.: a Fundidos II tem dois tanques; quem lança óleo ou filtro escolhe em qual.
CREATE TABLE IF NOT EXISTS grupos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  secao TEXT NOT NULL,
  ativo INTEGER NOT NULL DEFAULT 1,
  criado_em TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS grupos_secao_nome ON grupos (secao, nome COLLATE NOCASE);

-- nome do tanque no registro (fica gravado mesmo se o grupo for desativado depois)
ALTER TABLE registros_cf ADD COLUMN grupo TEXT;
