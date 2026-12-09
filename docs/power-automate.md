# Levar os registros para as listas do SharePoint (Power Automate)

O app publica cada registro novo em um **feed RSS**. Um fluxo do Power Automate lê o feed e
cria o item na lista do SharePoint. Só usa conectores **Standard** (RSS, Operações de Dados,
SharePoint): não precisa de licença premium nem de app registrado pela TI.

- O gatilho de RSS verifica o feed **a cada 30 minutos** (mínimo do conector). O item chega na
  lista até meia hora depois do registro.
- Só registros **novos feitos no app** entram no feed (os importados do SharePoint ficam de fora). O feed mostra os 500 mais recentes; cada item novo vira uma execução do fluxo.
- Editar ou excluir no app **não** altera o item que já foi para a lista.

## 1. Chave do feed (Cloudflare, uma vez)

1. Cloudflare › Workers & Pages › **central-dados** › Settings › **Variables and Secrets** › Add.
2. Tipo **Secret**, nome **`FEED_KEY`**, valor: uma sequência longa inventada por você
   (30+ letras e números, sem espaços). Não compartilhe: quem tiver o link com a chave lê os registros.
3. Teste no navegador (troque o endereço e a chave):
   - `https://SEU-APP/api/feed/mi?chave=SUA_CHAVE` → máquinas individuais
   - `https://SEU-APP/api/feed/cf?chave=SUA_CHAVE` → Central de Fluidos

   Deve aparecer um texto XML começando com `<rss`.

## 2. Fluxo das máquinas individuais

1. Power Automate › **Criar** › **Fluxo da nuvem automatizado** › nome "Central-Dados → Máquinas Individuais".
2. Gatilho **RSS › Quando um item de feed é publicado** (When a feed item is published):
   - **URL do feed RSS**: `https://SEU-APP/api/feed/mi?chave=SUA_CHAVE`
   - **Propriedade escolhida**: `PublishDate`
3. **+ Nova etapa › Operações de Dados › Analisar JSON** (Parse JSON):
   - **Conteúdo**: conteúdo dinâmico **Resumo do feed** (*Feed summary*)
   - **Esquema**: cole o esquema abaixo
4. **+ Nova etapa › SharePoint › Criar item** (Create item):
   - **Endereço do site** e **Nome da lista**: "Relatório óleo Máquinas Individuais"
   - Preencha as colunas com o conteúdo dinâmico do *Analisar JSON*:

| Coluna da lista | Campo do JSON |
|---|---|
| **Título** | `id_unico` (necessário para apagar no app quando apagar na lista) |
| Data | `data_iso` (coluna de data) ou `data_br` (coluna de texto) |
| CT | `ct` |
| Concentração | `concentracao` |
| Reposição_Óleo | `reposicao_oleo` |
| pH | `ph` |
| Custo_produto | `custo_produto` |
| MQL | `mql` |
| tipo | `tipo` |
| Responsável | `responsavel` |
| Período | `periodo` |
| Departamento | `departamento` |
| Hora | `hora_iso` (coluna de data e hora) ou `hora` (coluna de texto) |
| Observações | `observacoes` |

5. **Salvar**. Faça um registro no app e espere até 30 minutos; acompanhe em **Histórico de execuções**.

Esquema (máquinas individuais):

```json
{
  "type": "object",
  "properties": {
    "id_app": {
      "type": "integer"
    },
    "id_unico": {
      "type": "string"
    },
    "data": {
      "type": "string"
    },
    "data_br": {
      "type": "string"
    },
    "data_iso": {
      "type": "string"
    },
    "hora_iso": {
      "type": "string"
    },
    "hora": {
      "type": "string"
    },
    "ct": {
      "type": "string"
    },
    "concentracao": {
      "type": "number"
    },
    "reposicao_oleo": {
      "type": "number"
    },
    "ph": {
      "type": "number"
    },
    "custo_produto": {
      "type": "number"
    },
    "custo_total": {
      "type": "number"
    },
    "mql": {
      "type": "string"
    },
    "tipo": {
      "type": "string"
    },
    "responsavel": {
      "type": "string"
    },
    "periodo": {
      "type": "string"
    },
    "departamento": {
      "type": "string"
    },
    "secao": {
      "type": "string"
    },
    "observacoes": {
      "type": "string"
    }
  }
}
```

## 3. Fluxo da Central de Fluidos

Mais fácil: no fluxo pronto, **Salvar como** e troque:

- URL do feed: `https://SEU-APP/api/feed/cf?chave=SUA_CHAVE`
- Esquema do *Analisar JSON*: o de baixo
- Lista: "Relatório óleo Central de Fluidos", com as colunas:

| Coluna da lista | Campo do JSON |
|---|---|
| Data | `data_iso` (coluna de data) ou `data_br` (coluna de texto) |
| Período | `periodo` |
| pH | `ph` |
| Concentração(%) | `concentracao` |
| Departamento | `departamento` |
| Observações | `observacoes` |
| Produto | `produto` |
| Desc_Produto | `desc_produto` |
| Consumo | `consumo` |
| Custo | `custo` |
| Filtro | `filtro` |
| Responsável | `responsavel` |
| ID_Unico | `id_unico` |
| **Título** | `id_unico` (necessário para apagar no app quando apagar na lista) |
| Tanque | `tanque` (sempre vem; usinagem sem tanque escolhido = `Tanque 1`) |
| Hora | `hora_iso` (coluna de data e hora) ou `hora` (coluna de texto) |

Esquema (Central de Fluidos):

```json
{
  "type": "object",
  "properties": {
    "id_app": {
      "type": "integer"
    },
    "id_unico": {
      "type": "string"
    },
    "data": {
      "type": "string"
    },
    "data_br": {
      "type": "string"
    },
    "data_iso": {
      "type": "string"
    },
    "hora_iso": {
      "type": "string"
    },
    "hora": {
      "type": "string"
    },
    "periodo": {
      "type": "string"
    },
    "ph": {
      "type": "number"
    },
    "concentracao": {
      "type": "number"
    },
    "departamento": {
      "type": "string"
    },
    "secao": {
      "type": "string"
    },
    "tanque": {
      "type": "string"
    },
    "observacoes": {
      "type": "string"
    },
    "produto": {
      "type": "string"
    },
    "desc_produto": {
      "type": "string"
    },
    "consumo": {
      "type": "number"
    },
    "rolos": {
      "type": "number"
    },
    "metros_rolo": {
      "type": "number"
    },
    "custo": {
      "type": "number"
    },
    "custo_total": {
      "type": "number"
    },
    "filtro": {
      "type": "number"
    },
    "responsavel": {
      "type": "string"
    }
  }
}
```

## Valores enviados

Os textos seguem o formato das listas antigas: Departamento `BR-SC-JGS-WEL-10-M1:DEP Usinagem Eixos` /
`BR-SC-JGS-WEL-10-M1:DEP Usinagem de Fundidos`; tipo `Ecocool SYN 6002`, `Ecocool S-SYN 2001`,
`Houghto 5089`, `MQL`, `DIAGRIND 535/25 AVEX`, `Microcut 515 FW`; Período `1° Turno` nas máquinas e
`1º turno` na Central. Campos extras que as listas antigas não têm: `secao` (Fundidos I / II), `tanque` (tanque da Central; quando a usinagem tem um tanque só ou nenhum cadastrado, vem `Tanque 1`), `rolos` e `metros_rolo` (só no filtro: o `consumo` já vem em **metros** = rolos × metros por rolo),
`custo_total` e `id_app` (número do registro no app) — crie colunas para eles se quiser guardar.

## 4. Apagou na lista → apaga no app

Um fluxo por lista. Item apagado na lista vai para a lixeira do histórico do app (o admin pode
restaurar). Usa só conectores padrão: o gatilho de exclusão do SharePoint e a ação RSS, que chama o app.

**Requisito:** a conta dona do fluxo precisa ser **administradora do site** (site collection admin).
Em site de equipe do Teams, os **proprietários da equipe** normalmente são. Sem isso o gatilho não dispara.

1. **Criar › Fluxo da nuvem automatizado** › nome "Central-Dados ← apagados (Máquinas Individuais)".
2. Gatilho **SharePoint › Quando um item é excluído** (*When an item is deleted*): mesmo site e lista do fluxo de criação.
3. **+ Nova etapa › RSS › Listar todos os itens do feed RSS** (*List all RSS feed items*).
   No campo **URL do feed RSS**, clique em **fx** (expressão) e cole (troque a chave):

   ```
   concat('https://central-dados.subzeromaster744.workers.dev/api/sync/excluido/mi?chave=SUA_CHAVE&id=', triggerOutputs()?['body/ID'], '&titulo=', encodeUriComponent(coalesce(triggerOutputs()?['body/Name'], '')))
   ```
4. **Salvar**. Para a Central de Fluidos: **Salvar como** e troque, na expressão, `/mi?` por `/cf?` e a lista no gatilho.

Como o app acha o registro: pelo **Título** (`central-dados-mi-123`, preenchido pelo fluxo de criação) ou,
no histórico importado, pelo **ID** do item na lista. Itens criados antes de o Título ser preenchido
não têm como ser achados: apague esses direto no app. O resultado aparece na saída da ação RSS
("Registro 123 apagado no app", "já estava apagado" ou "nenhum registro corresponde").

## 5. Apagou na lista → apaga no app (sem ser administrador do site)

Alternativa ao item 4 quando a conta não é administradora do site. Um fluxo **agendado** lê da lista
os itens dos últimos 3 dias e manda os números dos Títulos para o app. O app guarda quais já viu na lista;
o que já foi visto e **sumiu** da lista é apagado no app (vai para a lixeira, dá para restaurar).
Demora até o próximo horário do fluxo (ex.: 30 min).

Travas: só registros feitos no app, dos últimos dias e que já apareceram na lista antes (registro que
nunca chegou na lista não é apagado); lista vazia não apaga nada; mais de 15 sumidos de uma vez não apaga nada.

Fluxo "Central-Dados ← conferência (Máquinas Individuais)":

1. **Criar › Fluxo da nuvem agendado**: a cada **30 minutos**.
2. **SharePoint › Obter itens** (*Get items*): site e lista das Máquinas Individuais.
   - **Consulta de filtro** (*Filter Query*), por expressão (fx):
     `concat('Created ge ''', addDays(utcNow(), -3, 'yyyy-MM-ddTHH:mm:ssZ'), '''')`
   - **Contagem superior** (*Top Count*): `5000`
3. **Operações de Dados › Selecionar** (*Select*):
   - **De** (*From*): `value` do Obter itens
   - **Mapear** (*Map*): mude para modo texto (ícone **T**) e, por expressão (fx):
     `replace(coalesce(item()?['Title'], ''), 'central-dados-mi-', '')`
4. **RSS › Listar todos os itens do feed RSS**, URL por expressão (fx), trocando a chave:
   `concat('https://central-dados.subzeromaster744.workers.dev/api/sync/presentes/mi?chave=SUA_CHAVE&dias=3&ids=', join(body('Select'), ','))`
5. **Salvar**. Para a Central: Salvar como, trocar a lista e `mi` por `cf` nas expressões dos passos 3 e 4.

A saída da ação RSS mostra o resumo ("Conferidos N…; apagados no app: …").

## Organização sugerida

- Quatro fluxos: **Central-Dados → Máquinas Individuais**, **Central-Dados → Central de Fluidos** (criam na lista) e
  **Central-Dados ← apagados (Máquinas Individuais)**, **Central-Dados ← apagados (Central de Fluidos)** (apagam no app).
- Renomeie as etapas (⋯ › Renomear) para achar fácil: *Novo registro no app* (gatilho), *Ler dados do registro* (Analisar JSON), *Criar na lista* (Criar item).
- Quando o app ganhar campo novo: atualize só o **Esquema** do Analisar JSON (cole o desta página) e mapeie a coluna nova no Criar item. O resto não muda.
- Trocou a `FEED_KEY` no Cloudflare? Troque a chave **nos quatro fluxos** (URL do gatilho e expressão da ação RSS).
- Confira de vez em quando o **Histórico de execuções**: execução vermelha → abra, veja a etapa que falhou, corrija e use **Reenviar**.

## Se der erro

- **Analisar JSON falhou**: confira se o *Conteúdo* é o **Resumo do feed** (e não o título).
- **Campo de número não aparece no raio** (só aparece `id_app`): o esquema colado é antigo; use o desta página (números como `"number"`). Campos sem valor, como o pH do MQL, não vêm no JSON e ficam vazios na lista.
- **Erro "is required to be of type 'String/date-time'"**: a coluna é de data/hora; use `data_iso` / `hora_iso`. Se a coluna for de texto, use `data_br` / `hora`.
- **Coluna de escolha** (Período, Departamento, tipo): o valor precisa existir entre as opções da coluna.
- **Responsável como Pessoa**: o app não tem o e-mail das pessoas; troque a coluna para texto ou use
  outra coluna de texto para o nome.
- **Feed com erro 401/403**: a chave do link está diferente do Secret `FEED_KEY`, ou o Secret não foi criado.
