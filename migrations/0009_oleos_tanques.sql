-- 1) O que era "grupos" (tanques da Central de Fluidos) passa a se chamar tanques.
ALTER TABLE grupos RENAME TO tanques;
ALTER TABLE registros_cf RENAME COLUMN grupo TO tanque;

-- 2) Grupos = os óleos do menu (antes fixos no código). O admin cria e escolhe as usinagens.
-- tipo: valor gravado no CT; conc_min/conc_max vazios = não pede concentração; secoes separadas por vírgula.
CREATE TABLE IF NOT EXISTS oleos (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL UNIQUE,
  conc_min REAL,
  conc_max REAL,
  ph INTEGER NOT NULL DEFAULT 1,
  secoes TEXT NOT NULL,
  ativo INTEGER NOT NULL DEFAULT 1,
  ordem INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO oleos (id, nome, tipo, conc_min, conc_max, ph, secoes, ordem) VALUES
  ('6002', 'Ecocool SYN 6002', 'Ecocool_6002', 0, 40, 1, 'Usinagem_de_Eixos,Usinagem_de_Fundidos_I,Usinagem_de_Fundidos_II', 1),
  ('2001', 'Ecocool S-SYN 2001', 'Ecocool_2001', 0, 40, 1, 'Usinagem_de_Eixos,Usinagem_de_Fundidos_I,Usinagem_de_Fundidos_II', 2),
  ('houghto', 'Houghto 5089', 'Houghto_5089', 0, 20, 0, 'Usinagem_de_Eixos', 3),
  ('mql', 'MQL', 'MQL', NULL, NULL, 0, 'Usinagem_de_Eixos', 4),
  ('diagrind', 'DIAGRIND 535', 'DIAGRIND 535/25 AVEX', 0, 40, 1, 'Usinagem_de_Eixos', 5),
  ('microcut', 'Microcut 515 FW', 'Microcut 515 FW', 0, 40, 1, 'Usinagem_de_Fundidos_I,Usinagem_de_Fundidos_II', 6);
