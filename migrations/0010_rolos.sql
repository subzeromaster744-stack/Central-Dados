-- Filtro da Central de Fluidos é lançado em rolos; o app converte para metros
-- (consumo continua em metros: custo, histórico, exportação e lista do SharePoint).
ALTER TABLE registros_cf ADD COLUMN rolos REAL;
ALTER TABLE registros_cf ADD COLUMN metros_rolo REAL;
-- metros por rolo: do tanque (se preenchido) ou da usinagem
ALTER TABLE tanques ADD COLUMN metros_rolo REAL;
CREATE TABLE IF NOT EXISTS rolos_secao (
  secao TEXT PRIMARY KEY,
  metros REAL NOT NULL
);
