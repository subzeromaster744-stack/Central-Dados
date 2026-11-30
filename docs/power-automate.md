# Levar os registros para as listas do SharePoint (Power Automate)

O app publica cada registro novo em um **feed RSS**. Um fluxo do Power Automate lê o feed e
cria o item na lista do SharePoint. Só usa conectores **Standard** (RSS, Operações de Dados,
SharePoint): não precisa de licença premium nem de app registrado pela TI.

- O gatilho de RSS verifica o feed **a cada 30 minutos** (mínimo do conector). O item chega na
  lista até meia hora depois do registro.
- Só registros **novos feitos no app** entram no feed (os importados do SharePoint ficam de fora).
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
| Data | `data` (coluna de data) ou `data_br` (coluna de texto) |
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
| Hora | `hora` |

5. **Salvar**. Faça um registro no app e espere até 30 minutos; acompanhe em **Histórico de execuções**.

Esquema (máquinas individuais):

```json
{
  "type": "object",
  "properties": {
    "id_app": {
      "type": "integer"
    },
    "data": {
      "type": "string"
    },
    "data_br": {
      "type": "string"
    },
    "hora": {
      "type": "string"
    },
    "ct": {
      "type": "string"
    },
    "concentracao": {
      "type": [
        "number",
        "null"
      ]
    },
    "reposicao_oleo": {
      "type": [
        "number",
        "null"
      ]
    },
    "ph": {
      "type": [
        "number",
        "null"
      ]
    },
    "custo_produto": {
      "type": [
        "number",
        "null"
      ]
    },
    "custo_total": {
      "type": [
        "number",
        "null"
      ]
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
| Data | `data` ou `data_br` |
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
| Hora | `hora` |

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
    "hora": {
      "type": "string"
    },
    "periodo": {
      "type": "string"
    },
    "ph": {
      "type": [
        "number",
        "null"
      ]
    },
    "concentracao": {
      "type": [
        "number",
        "null"
      ]
    },
    "departamento": {
      "type": "string"
    },
    "secao": {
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
      "type": [
        "number",
        "null"
      ]
    },
    "custo": {
      "type": [
        "number",
        "null"
      ]
    },
    "custo_total": {
      "type": [
        "number",
        "null"
      ]
    },
    "filtro": {
      "type": [
        "number",
        "null"
      ]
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
`1º turno` na Central. Campos extras que as listas antigas não têm: `secao` (Fundidos I / II),
`custo_total` e `id_app` (número do registro no app) — crie colunas para eles se quiser guardar.

## Se der erro

- **Analisar JSON falhou**: confira se o *Conteúdo* é o **Resumo do feed** (e não o título).
- **Erro na coluna de data**: use `data_br` se a coluna Data da lista for de texto.
- **Coluna de escolha** (Período, Departamento, tipo): o valor precisa existir entre as opções da coluna.
- **Responsável como Pessoa**: o app não tem o e-mail das pessoas; troque a coluna para texto ou use
  outra coluna de texto para o nome.
- **Feed com erro 401/403**: a chave do link está diferente do Secret `FEED_KEY`, ou o Secret não foi criado.
