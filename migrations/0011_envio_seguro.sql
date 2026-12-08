-- Envio sem duplicar: o celular manda um código por registro; se o mesmo código chegar
-- de novo (sinal fraco, registro guardado offline e reenviado), o servidor devolve o que já existe.
ALTER TABLE registros_mi ADD COLUMN cliente_id TEXT;
ALTER TABLE registros_cf ADD COLUMN cliente_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS registros_mi_cliente ON registros_mi (cliente_id) WHERE cliente_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS registros_cf_cliente ON registros_cf (cliente_id) WHERE cliente_id IS NOT NULL;

-- Senha errada muitas vezes seguidas: o login fica bloqueado por 15 minutos.
CREATE TABLE IF NOT EXISTS tentativas_login (
  login TEXT PRIMARY KEY,
  falhas INTEGER NOT NULL,
  ate TEXT
);
