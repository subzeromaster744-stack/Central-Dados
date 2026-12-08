# Central-Dados · Qualidade do óleo

App web para registrar a qualidade do óleo das máquinas e da Central de Fluidos. Substitui o Power App "Registro da qualidade do óleo".

Ele roda na Cloudflare (Worker com arquivos estáticos) e guarda os dados no banco D1 `central-dados`.

## O que tem

- **Usuários com senha:** o admin cria cada pessoa com usuário, senha provisória, departamento e turno (Admin › Usuários). No primeiro acesso a pessoa cria a própria senha; depois pode trocar em "Minha conta". Se esquecer, o admin redefine. Cada um vê só as telas do seu departamento; o admin vê todos, separados.
- **Fundidos I e II:** quem é de Fundidos escolhe no menu se está em Fundidos I ou II (fica salvo no aparelho e dá para trocar no próprio formulário). Os CTs mostrados são só os daquela usinagem, e o registro guarda a seção; o histórico filtra por Todas, I ou II.
- **Grupos (óleos do menu):** em Admin › Grupos o admin cria, edita ou desativa cada botão de óleo (Ecocool SYN 6002, Houghto 5089…), escolhe as usinagens (Eixos, Fundidos I, Fundidos II), a faixa de concentração e se pede pH. Depois cadastra os CTs do grupo em Centros de trabalho.
- **Tanques da Central de Fluidos:** em Admin › Tanques o admin cria os tanques de cada usinagem (ex.: dois na Fundidos II). Quem lança na Central escolhe o tanque; com um só, ele entra sozinho.
- **Filtro em rolos:** na Central o filtro é lançado em rolos. Em Admin › Tanques e rolos o admin informa quantos metros tem o rolo de cada usinagem e, se precisar, de cada tanque. O registro grava os metros (rolos × metragem do dia); custo, exportação e lista do SharePoint usam metros.
- **Óleos da Fundidos:** no menu aparecem só os óleos que têm CT cadastrado na usinagem escolhida (I ou II).
- **Quem pode mexer:** cada registro guarda quem lançou. Só essa pessoa ou um admin altera ou exclui; os outros só veem. Exportar e importar ficam só para o admin.
- **Sem sinal:** se a internet cair na hora de enviar, o registro fica guardado no celular (aviso amarelo no topo) e vai sozinho quando a conexão voltar, mesmo com o app fechado e aberto de novo. Cada registro leva um código, então reenviar nunca duplica. Se o servidor recusar um guardado, o aviso fica vermelho e mostra o motivo.
- **Senha errada:** 8 tentativas seguidas bloqueiam aquele login por 15 minutos; redefinir a senha pelo admin libera na hora.
- **Segurança do navegador:** cabeçalhos em `public/_headers` (CSP, sem iframe, nosniff). Se mudar os `<script>` do `index.html`, atualize os hashes da CSP.
- **App no celular (PWA):** pode ser instalado na tela inicial (Android: menu do Chrome › Instalar app; iPhone: Safari › Compartilhar › Adicionar à Tela de Início). Abre em tela cheia e as telas carregam mesmo sem internet; os envios precisam de conexão.
- **Tema:** claro, escuro ou automático (Minha conta), e um atalho no fim do menu.
- **SharePoint:** cada registro novo sai num feed RSS (`/api/feed/mi` e `/api/feed/cf`, protegido pelo Secret `FEED_KEY`) que um fluxo do Power Automate lê para criar o item nas listas. Passo a passo em [docs/power-automate.md](docs/power-automate.md).
- **Primeiro acesso do admin:** usuário `admin` com a senha do Secret `ADMIN_PASSWORD`. Essa combinação sempre funciona, para recuperar o acesso se a senha do admin for esquecida.
- **Central de Fluidos:** 3 etapas (data e turno → pH e concentração → produto e consumo), com o custo calculado na hora.
- **Máquinas individuais:** uma tela para os 6 óleos (6002, 2001, Houghto 5089, MQL, Diagrind 535, Microcut 515). O preço vem do CT cadastrado.
- **Histórico:**
  - busca e filtro por período;
  - totais de reposição e custo;
  - edição e exclusão, com "Desfazer";
  - exportação para Excel (CSV com `;` e vírgula decimal).
- **Admin** (com senha):
  - centros de trabalho e o preço de cada um;
  - importação de vários CTs colados do Excel;
  - preços dos produtos da Central;
  - tabela de máquinas.
- **Informações:** máquinas, volumes e concentração alvo.

As regras (óleos, limites, produtos de cada departamento) ficam em `public/config.js`. A tela e a API usam o mesmo arquivo, então a validação é igual nas duas pontas.

## Estrutura

```
public/        tela (index.html, app.js, style.css) e regras (config.js)
src/worker.js  API em /api/*
migrations/    tabelas do banco D1
wrangler.jsonc configuração da Cloudflare
```

## Publicar (uma vez)

1. Cloudflare → **Workers & Pages** → **Create** → **Import a repository** → escolha `Central-Dados`.
   O nome do Worker deve ser `central-dados`, e o comando de deploy fica o padrão (`npx wrangler deploy`).
2. No Worker → **Settings** → **Variables and Secrets**, crie os Secrets:
   - `ADMIN_PASSWORD`: senha do usuário `admin`, usada no primeiro acesso e para recuperar o acesso.
3. A partir daí, cada push na `main` publica sozinho.

O banco D1 `central-dados` já existe e já tem as tabelas. Se um dia uma nova migração for adicionada, rode `npm run migrar`.

## Primeiro uso

Entre em **Admin**:

1. Cadastre os CTs: um a um, escolhendo o CSV exportado da lista "CTs e Preços II" do SharePoint, ou colando do Excel (`CT;óleo;seção;preço`). Um mesmo CT pode ter mais de um óleo (ex.: emulsão e MQL).
2. Preencha os preços da Central de Fluidos.
3. Cadastre as máquinas da tela Informações.
4. Em **Importar histórico**, escolha os CSV exportados das listas "Relatório óleo Central de Fluidos" e "Relatório óleo Máquinas Individuais". Importar de novo não duplica: cada registro guarda o ID de origem.

O menu avisa o que ainda está sem preço.

## Rodar no computador

```
npm install
echo ADMIN_PASSWORD=teste > .dev.vars
npm run dev
```

## Segurança

Todas as telas e a API exigem login. Senhas são guardadas com PBKDF2 (nunca em texto). Quem não é admin só lê e grava no próprio departamento, e isso é conferido no servidor.
