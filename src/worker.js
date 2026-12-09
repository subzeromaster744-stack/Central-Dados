// API do Central-Dados (registro da qualidade do óleo).
// Tudo que começa com /api passa por aqui; o resto são os arquivos de /public.
import {
  DEPARTAMENTOS, SECOES, TURNOS, PRODUTOS_CF, CF_PH, CF_CONC, PH,
} from '../public/config.js';

// Grupos = óleos do menu (tabela oleos; o admin cria e escolhe as usinagens). Carregados a cada requisição.
let OLEOS = [];
const oleoPorId = (id) => OLEOS.find((o) => o.id === id);
const deOleo = (r) => {
  const secoes = String(r.secoes || '').split(',').filter(Boolean);
  return {
    id: r.id, nome: r.nome, tipo: r.tipo, conc: r.conc_min == null || r.conc_max == null ? null : [r.conc_min, r.conc_max], ph: !!r.ph,
    secoes, deps: Object.keys(DEPARTAMENTOS).filter((d) => DEPARTAMENTOS[d].secoes.some((x) => secoes.includes(x))), ativo: !!r.ativo, ordem: r.ordem,
  };
};
const carregaOleos = async (env) => { OLEOS = (await env.DB.prepare('SELECT * FROM oleos ORDER BY ordem, nome COLLATE NOCASE').all()).results.map(deOleo); };

// ---------- utilidades ----------
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
class Erro extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const falha = (status, msg) => { throw new Erro(status, msg); };

// Brasília (UTC-3, sem horário de verão)
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const agora = () => new Date().toISOString();
const num = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  const s = String(v ?? '').trim().replace(',', '.');
  return s === '' || isNaN(+s) ? NaN : +s;
};
const texto = (v, max = 120) => String(v ?? '').trim().slice(0, max);
const dataValida = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T12:00:00Z'));

async function igual(a, b) {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;
  return crypto.subtle.timingSafeEqual(ea, eb);
}

async function corpo(req) {
  try { return await req.json(); } catch { falha(400, 'Corpo da requisição inválido.'); }
}

function exigeDep(dep) {
  if (!DEPARTAMENTOS[dep]) falha(400, 'Departamento inválido.');
  return dep;
}

function faixa(nome, v, [a, b]) {
  const x = num(v);
  if (isNaN(x)) falha(400, `${nome} não pode ficar vazio.`);
  if (x < a || x > b) falha(400, `${nome} deve estar entre ${a} e ${b}.`);
  return x;
}
function naoNegativo(nome, v) {
  const x = num(v);
  if (isNaN(x)) falha(400, `${nome} não pode ficar vazio.`);
  if (x < 0) falha(400, `${nome} deve ser maior ou igual a 0.`);
  return x;
}
function data(v) {
  const d = texto(v, 10);
  if (!dataValida(d)) falha(400, 'Informe uma data válida.');
  if (d > hojeBR()) falha(400, 'A data não pode passar de hoje.');
  return d;
}
// seção dentro do departamento; Eixos só tem uma
function secaoDoDep(dep, v) {
  const ss = DEPARTAMENTOS[dep].secoes;
  if (ss.length === 1) return ss[0];
  const s = texto(v, 40);
  if (!ss.includes(s)) falha(400, 'Escolha Fundidos I ou Fundidos II.');
  return s;
}
function turno(v) {
  const t = texto(v, 20);
  if (!TURNOS.includes(t)) falha(400, 'Turno inválido.');
  return t;
}
function responsavel(v) {
  const r = texto(v, 80);
  if (!r) falha(400, 'Informe o nome do responsável.');
  return r;
}

// filtros comuns de histórico
function filtros(url, cols, u) {
  const where = ['excluido_em IS NULL'], args = [];
  const dep = podeDep(u, url.searchParams.get('dep'));
  where.push('departamento = ?'); args.push(dep);
  const sec = url.searchParams.get('secao');
  if (sec) { if (!DEPARTAMENTOS[dep].secoes.includes(sec)) falha(400, 'Seção inválida.'); where.push('secao = ?'); args.push(sec); }
  const de = url.searchParams.get('de'), ate = url.searchParams.get('ate');
  if (de && dataValida(de)) { where.push('data >= ?'); args.push(de); }
  if (ate && dataValida(ate)) { where.push('data <= ?'); args.push(ate); }
  const q = texto(url.searchParams.get('q'), 60);
  if (q) { where.push('(' + cols.map((c) => `${c} LIKE ?`).join(' OR ') + ')'); cols.forEach(() => args.push(`%${q}%`)); }
  return { where, args, dep };
}

// ---------- máquinas individuais ----------
async function validaMI(env, b, atual) {
  const o = oleoPorId(b.tipo ?? atual?.tipo);
  if (!o) falha(400, 'Tipo de óleo inválido.');
  const dep = exigeDep(b.departamento ?? atual?.departamento);
  if (!o.deps.includes(dep)) falha(400, `${o.nome} não é usado em ${DEPARTAMENTOS[dep].nome}.`);
  if (!atual && !o.ativo) falha(400, `${o.nome} está desativado.`);
  const ct = texto(b.ct, 30);
  if (!ct) falha(400, 'O CT não pode ficar vazio.');
  const cad = await env.DB.prepare('SELECT * FROM cts WHERE ct = ? AND tipo = ?').bind(ct, o.tipo).first();
  const mesmoCT = atual && atual.ct === ct;
  if (!mesmoCT) {
    if (!cad) falha(400, `O CT ${ct} não está cadastrado para ${o.nome}.`);
    if (!DEPARTAMENTOS[dep].secoes.includes(cad.departamento)) falha(400, `O CT ${ct} não é de ${DEPARTAMENTOS[dep].nome}.`);
  }
  // a seção vem do CT; sem CT cadastrado (registro antigo), da escolha na tela
  const secao = cad && DEPARTAMENTOS[dep].secoes.includes(cad.departamento) ? cad.departamento : secaoDoDep(dep, b.secao ?? atual?.secao);
  if (b.secao && DEPARTAMENTOS[dep].secoes.length > 1 && b.secao !== secao) falha(400, `O CT ${ct} é de ${SECOES[secao]}, não de ${SECOES[b.secao] || b.secao}.`);
  if (!atual && !o.secoes.includes(secao)) falha(400, `${o.nome} não é usado em ${SECOES[secao]}.`);
  const v = {
    tipo: o.id, departamento: dep, secao, data: data(b.data), ct,
    concentracao: o.conc ? faixa('A concentração', b.concentracao, o.conc) : null,
    ph: o.ph ? faixa('O pH', b.ph, PH) : null,
    reposicao: naoNegativo('A reposição', b.reposicao),
    turno: turno(b.turno),
    observacoes: texto(b.observacoes === undefined ? atual?.observacoes : b.observacoes, 1000) || null,
  };
  // preço por litro: o do CT no momento; numa edição, mantém o antigo se nada mudou
  v.preco = atual && mesmoCT && atual.preco > 0 ? atual.preco : (cad?.preco ?? atual?.preco ?? 0);
  return v;
}

// ---------- central de fluidos ----------
const SECOES_TODAS = Object.values(DEPARTAMENTOS).flatMap((d) => d.secoes);
const tanquesAtivos = async (env, secao) =>
  (await env.DB.prepare('SELECT nome FROM tanques WHERE secao = ? AND ativo = 1 ORDER BY nome COLLATE NOCASE').bind(secao).all()).results.map((g) => g.nome);
// tanque do registro: obrigatório quando a seção tem tanques; com um só, entra sozinho
const FILTRO = 'Filtro (m)';
// metros por rolo vindos do admin: vazio = não definido (undefined = campo não enviado)
const metrosOuVazio = (v) => {
  if (v === undefined) return undefined;
  if (v === null || String(v).trim() === '') return null;
  const x = num(v);
  if (!(x > 0) || x > 100000) falha(400, 'Metros por rolo: informe um número maior que 0.');
  return x;
};
async function metrosRolo(env, secao, tanque) {
  if (tanque) {
    const t = await env.DB.prepare('SELECT metros_rolo FROM tanques WHERE secao = ? AND nome = ? COLLATE NOCASE').bind(secao, tanque).first();
    if (t?.metros_rolo > 0) return t.metros_rolo;
  }
  const r = await env.DB.prepare('SELECT metros FROM rolos_secao WHERE secao = ?').bind(secao).first();
  return r?.metros > 0 ? r.metros : null;
}
async function tanqueCF(env, secao, v, atual) {
  const gs = await tanquesAtivos(env, secao);
  const g = texto(v, 60);
  const manter = atual && atual.secao === secao && atual.tanque && g === atual.tanque; // tanque antigo ou desativado
  if (manter) return g;
  if (!gs.length) return null;
  const achou = gs.find((x) => x.toLowerCase() === g.toLowerCase());
  if (achou) return achou;
  if (gs.length === 1 && !g) return gs[0];
  falha(400, g ? `O tanque "${g}" não existe em ${SECOES[secao]}.` : `Escolha o tanque (${gs.join(' ou ')}).`);
}
async function validaCF(env, b, atual) {
  const dep = exigeDep(b.departamento ?? atual?.departamento);
  const produto = texto(b.produto, 40);
  if (!PRODUTOS_CF[produto]) falha(400, 'Produto inválido.');
  const descricao = texto(b.descricao, 60);
  if (!PRODUTOS_CF[produto][dep].includes(descricao)) falha(400, `"${descricao}" não é uma descrição de ${produto} em ${DEPARTAMENTOS[dep].nome}.`);
  const v = {
    departamento: dep, secao: secaoDoDep(dep, b.secao ?? atual?.secao), data: data(b.data), turno: turno(b.turno),
    ph: faixa('O pH', b.ph, CF_PH), concentracao: faixa('A concentração', b.concentracao, CF_CONC),
    produto, descricao, consumo: null, rolos: null, metros_rolo: null,
    observacoes: texto(b.observacoes, 1000),
  };
  v.tanque = await tanqueCF(env, v.secao, b.tanque === undefined ? atual?.tanque : b.tanque, atual);
  // filtro: lança rolos, grava metros (rolos × metros do rolo do tanque ou da usinagem)
  const legado = atual && atual.produto === FILTRO && atual.rolos == null && b.rolos === undefined; // registro antigo, em metros
  if (produto !== FILTRO || legado) v.consumo = naoNegativo('O consumo', b.consumo);
  else {
    v.rolos = naoNegativo('A quantidade de rolos', b.rolos === undefined ? atual?.rolos : b.rolos);
    const mesmo = atual && atual.metros_rolo > 0 && atual.secao === v.secao && (atual.tanque || '') === (v.tanque || '');
    v.metros_rolo = mesmo ? atual.metros_rolo : await metrosRolo(env, v.secao, v.tanque);
    if (!v.metros_rolo) falha(400, `O admin ainda não informou quantos metros tem o rolo de filtro de ${SECOES[v.secao]}${v.tanque ? ' · ' + v.tanque : ''}.`);
    v.consumo = Math.round(v.rolos * v.metros_rolo * 1000) / 1000;
  }
  const mesma = atual && atual.descricao === descricao && atual.preco > 0;
  if (mesma) v.preco = atual.preco;
  else {
    const p = await env.DB.prepare('SELECT preco FROM precos_cf WHERE departamento = ? AND descricao = ?').bind(dep, descricao).first();
    v.preco = p?.preco ?? 0;
  }
  return v;
}

// ---------- CSV ----------
const csvCel = (v) => {
  if (v == null) return '';
  if (typeof v === 'number') return String(v).replace('.', ',');
  const s = String(v);
  return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};
const csv = (nome, cab, linhas) =>
  new Response('﻿' + [cab, ...linhas].map((l) => l.map(csvCel).join(';')).join('\r\n'), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${nome}"` },
  });

// ---------- importação de CTs ----------
// Lê uma linha de CSV com ; , ou tab como separador e aspas opcionais.
function celulas(linha, sep) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (q) { if (c === '"' && linha[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { out.push(cur.trim()); cur = ''; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}
function separador(linha) {
  const conta = (c) => linha.split(c).length;
  return ['\t', ';', ','].reduce((a, b) => (conta(b) > conta(a) ? b : a));
}
const semAcento = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s_-]+/g, ' ').trim();
function tipoDe(s) {
  const k = semAcento(s);
  const o = OLEOS.find((o) => [o.id, o.tipo, o.nome].some((x) => semAcento(x) === k));
  return o?.tipo;
}
function secaoDe(s) {
  const k = semAcento(s);
  return Object.values(DEPARTAMENTOS).flatMap((d) => d.secoes).find((x) => semAcento(x) === k);
}

// ---------- usuários e sessões ----------
const ITER = 20000; // PBKDF2-SHA256; mantém o login leve para o limite de CPU do Worker
const b64 = (u8) => btoa(String.fromCharCode(...u8));
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function derivar(senha, sal, iter) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iter }, k, 256));
}
async function hashSenha(senha) {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${b64(sal)}$${b64(await derivar(senha, sal, ITER))}`;
}
async function confereSenha(senha, guardada) {
  const [, it, sal, h] = String(guardada).split('$');
  if (!h) return false;
  const calc = await derivar(senha, deB64(sal), +it), esp = deB64(h);
  return calc.length === esp.length && crypto.subtle.timingSafeEqual(calc, esp);
}
const sha256 = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
function senhaNova(v) {
  const s = String(v ?? '');
  if (s.length < 4) falha(400, 'A senha precisa ter pelo menos 4 caracteres.');
  if (s.length > 100) falha(400, 'Senha longa demais.');
  return s;
}
const publico = (u) => ({ id: u.id, login: u.login, nome: u.nome, departamento: u.departamento, turno: u.turno, admin: !!u.admin, ativo: !!u.ativo, trocar_senha: !!u.trocar_senha });
// mesmo código de envio = mesmo registro (reenvio depois de sinal fraco não duplica)
const jaEnviado = (env, tabela, cid) => (cid ? env.DB.prepare(`SELECT * FROM ${tabela} WHERE cliente_id = ?`).bind(cid).first() : null);
async function semDuplicar(env, tabela, cid, insere) {
  try { return await insere(); }
  catch (e) { const ja = /UNIQUE/i.test(String(e)) && (await jaEnviado(env, tabela, cid)); if (ja) return ja; throw e; }
}
// senha errada 8 vezes seguidas: bloqueia o login por 15 minutos
const MAX_FALHAS = 8, BLOQUEIO_MIN = 15;
async function abreSessao(env, u) {
  const token = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' }[c]));
  const exp = new Date(Date.now() + 90 * 864e5).toISOString();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessoes WHERE expira_em < ?').bind(agora()),
    env.DB.prepare('INSERT INTO sessoes (token, usuario_id, criado_em, expira_em) VALUES (?,?,?,?)').bind(await sha256(token), u.id, agora(), exp),
  ]);
  return token;
}
async function usuarioDaSessao(req, env) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!t) return null;
  return env.DB.prepare(`SELECT u.* FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
    WHERE s.token = ? AND s.expira_em > ? AND u.ativo = 1`).bind(await sha256(t), agora()).first();
}
// quem não é admin só mexe no próprio departamento
function podeDep(u, dep) {
  exigeDep(dep);
  if (!u.admin && dep !== u.departamento) falha(403, 'Você não tem acesso a esse departamento.');
  return dep;
}

// ---------- feed RSS (integração com SharePoint via Power Automate) ----------
// Cada registro feito no app vira um item do feed; o resumo (description) traz um JSON
// com as mesmas colunas das listas antigas do SharePoint. Registros importados do
// SharePoint (origem preenchida) ficam de fora, porque já estão lá.
const DEP_SP = { Eixos: 'BR-SC-JGS-WEL-10-M1:DEP Usinagem Eixos', Fundidos: 'BR-SC-JGS-WEL-10-M1:DEP Usinagem de Fundidos' };
const horaBR = (iso) => {
  const d = new Date(Date.parse(iso) - 3 * 3600e3);
  if (isNaN(d)) return '';
  const p2 = (n) => String(n).padStart(2, '0');
  return `${p2(d.getUTCDate())}/${p2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
};
const br = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '');
const periodoCF = (t) => String(t || '').replace(/^(\d)° Turno$/, '$1º turno');
const xml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
// Item apagado na lista do SharePoint → apaga também no app (vai para a lixeira do histórico).
// Chamado pelo Power Automate com a ação RSS "Listar todos os itens do feed RSS" (conector padrão, sem premium),
// por isso responde em RSS. Parâmetros: chave (FEED_KEY), id (ID do item na lista), titulo (Título do item).
// Acha o registro pelo Título "central-dados-mi-123" (itens criados pelo fluxo) ou pelo ID da lista (histórico importado).
// Conferência periódica (opção sem administrador do site). Um fluxo agendado lê da lista os itens
// criados nos últimos `dias` dias e manda os números dos Títulos central-dados-{mi,cf}-N em `ids`.
// - Registro que aparece na lista: guarda na_lista_em (passa a ser acompanhado).
// - Registro que já foi visto na lista e não veio mais: apagado no app (lixeira).
// Travas: só registros feitos no app, criados dentro da janela (com 1 h de folga) e já vistos na lista;
// se faltarem mais de MAX_SUMIDOS de uma vez, não apaga nada (fluxo pode ter lido a lista errada).
const MAX_SUMIDOS = 15;
async function conferePresentes(env, url, qual) {
  if (!env.FEED_KEY) falha(403, 'Sincronização desligada. Configure o Secret FEED_KEY na Cloudflare.');
  if (!(await igual(url.searchParams.get('chave') || '', env.FEED_KEY))) falha(401, 'Chave inválida.');
  const tabela = qual === 'mi' ? 'registros_mi' : 'registros_cf';
  const dias = Math.min(7, Math.max(1, parseInt(url.searchParams.get('dias'), 10) || 3));
  const ids = [...new Set((url.searchParams.get('ids') || '').split(/[,;\s]+/).filter((x) => /^\d{1,9}$/.test(x)).map(Number))];
  const desde = new Date(Date.now() - dias * 864e5 + 36e5).toISOString(); // janela do fluxo, com 1 h de folga
  const agoraIso = agora();
  const linhas = (await env.DB.prepare(`SELECT id, na_lista_em FROM ${tabela} WHERE origem IS NULL AND excluido_em IS NULL AND criado_em >= ?`).bind(desde).all()).results;
  const presentes = new Set(ids);
  const vistos = linhas.filter((x) => presentes.has(x.id));
  const sumidos = linhas.filter((x) => x.na_lista_em && !presentes.has(x.id));
  const ops = [];
  for (const x of vistos) if (!x.na_lista_em) ops.push(env.DB.prepare(`UPDATE ${tabela} SET na_lista_em = ? WHERE id = ?`).bind(agoraIso, x.id));
  let msg;
  if (!ids.length && linhas.some((x) => x.na_lista_em)) msg = 'A lista veio vazia: nada foi apagado (confira o filtro do fluxo).';
  else if (sumidos.length > MAX_SUMIDOS) msg = `${sumidos.length} registros sumiram da lista de uma vez: por segurança nada foi apagado. Confira o fluxo (lista e filtro).`;
  else {
    for (const x of sumidos) ops.push(env.DB.prepare(`UPDATE ${tabela} SET excluido_em = ? WHERE id = ?`).bind(agoraIso, x.id));
    msg = `Conferidos ${linhas.length} registros dos últimos ${dias} dias; ${vistos.length} estão na lista` + (sumidos.length ? `; apagados no app: ${sumidos.map((x) => x.id).join(', ')}.` : '; nenhum para apagar.');
  }
  if (ops.length) await env.DB.batch(ops);
  const corpo = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Central-Dados · conferência</title><link>${xml(url.origin + '/')}</link><description>${xml(msg)}</description><item><title>${xml(msg)}</title><guid isPermaLink="false">confere-${qual}-${Date.now()}</guid><pubDate>${new Date().toUTCString()}</pubDate><description>${xml(msg)}</description></item></channel></rss>`;
  return new Response(corpo, { headers: { 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'no-store' } });
}
async function excluidoNaLista(env, url, qual) {
  if (!env.FEED_KEY) falha(403, 'Sincronização desligada. Configure o Secret FEED_KEY na Cloudflare.');
  if (!(await igual(url.searchParams.get('chave') || '', env.FEED_KEY))) falha(401, 'Chave inválida.');
  const tabela = qual === 'mi' ? 'registros_mi' : 'registros_cf';
  const titulo = (url.searchParams.get('titulo') || '').trim(), spId = (url.searchParams.get('id') || '').trim();
  const pelo = titulo.match(new RegExp(`^central-dados-${qual}-(\\d+)$`));
  let alvo = null;
  if (pelo) alvo = await env.DB.prepare(`SELECT id, excluido_em FROM ${tabela} WHERE id = ?`).bind(+pelo[1]).first();
  if (!alvo && /^\d+$/.test(spId)) alvo = await env.DB.prepare(`SELECT id, excluido_em FROM ${tabela} WHERE origem = ?`).bind(`sp-${qual}:${spId}`).first();
  let msg;
  if (!alvo) msg = 'Nenhum registro do app corresponde a este item da lista (nada foi apagado).';
  else if (alvo.excluido_em) msg = `Registro ${alvo.id} já estava apagado no app.`;
  else {
    await env.DB.prepare(`UPDATE ${tabela} SET excluido_em = ? WHERE id = ?`).bind(agora(), alvo.id).run();
    msg = `Registro ${alvo.id} apagado no app.`;
  }
  const corpo = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Central-Dados · sincronização</title><link>${xml(url.origin + '/')}</link><description>${xml(msg)}</description><item><title>${xml(msg)}</title><guid isPermaLink="false">sync-${qual}-${xml(spId || titulo)}-${Date.now()}</guid><pubDate>${new Date().toUTCString()}</pubDate><description>${xml(msg)}</description></item></channel></rss>`;
  return new Response(corpo, { headers: { 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'no-store' } });
}
async function feed(env, url, qual) {
  if (!env.FEED_KEY) falha(403, 'Feed desligado. Configure o Secret FEED_KEY na Cloudflare.');
  if (!(await igual(url.searchParams.get('chave') || '', env.FEED_KEY))) falha(401, 'Chave do feed inválida.');
  const tabela = qual === 'mi' ? 'registros_mi' : 'registros_cf';
  const r = await env.DB.prepare(`SELECT * FROM ${tabela} WHERE origem IS NULL AND excluido_em IS NULL ORDER BY id DESC LIMIT 500`).all();
  const itens = r.results.map((x) => {
    const custo = (q) => +(q * (x.preco || 0)).toFixed(2);
    const dados = qual === 'mi' ? {
      id_app: x.id, id_unico: `central-dados-mi-${x.id}`, data: x.data, data_br: br(x.data), hora: horaBR(x.criado_em), ct: x.ct,
      concentracao: x.concentracao, reposicao_oleo: x.reposicao, ph: x.ph, custo_produto: x.preco,
      custo_total: custo(x.reposicao), mql: x.tipo === 'mql' ? 'Sim' : 'Não', tipo: oleoPorId(x.tipo)?.tipo === 'DIAGRIND 535/25 AVEX' ? 'DIAGRIND 535/25 AVEX' : oleoPorId(x.tipo)?.nome || x.tipo,
      responsavel: x.responsavel, periodo: x.turno, departamento: DEP_SP[x.departamento] || x.departamento, secao: SECOES[x.secao] || '',
      observacoes: x.observacoes,
    } : {
      id_app: x.id, id_unico: `central-dados-cf-${x.id}`, data: x.data, data_br: br(x.data), hora: horaBR(x.criado_em), periodo: periodoCF(x.turno),
      ph: x.ph, concentracao: x.concentracao, departamento: DEP_SP[x.departamento] || x.departamento, secao: SECOES[x.secao] || '', tanque: x.tanque || 'Tanque 1', // usinagem com um tanque só: Tanque 1
      observacoes: x.observacoes, produto: x.produto, desc_produto: x.descricao, consumo: x.consumo, rolos: x.rolos, metros_rolo: x.metros_rolo, custo: x.preco,
      custo_total: custo(x.consumo), filtro: 1, responsavel: x.responsavel,
    };
    // colunas de data/hora do SharePoint: formato ISO. Data ao meio-dia UTC (9h em Brasília) para não virar o dia anterior
    dados.data_iso = x.data + 'T12:00:00Z';
    dados.hora_iso = new Date(x.criado_em).toISOString();
    // campos sem valor (ex.: pH no MQL) ficam de fora, para o esquema do Power Automate usar "number" simples
    for (const k of Object.keys(dados)) if (dados[k] === null || dados[k] === undefined) delete dados[k];
    const titulo = qual === 'mi' ? `${dados.tipo} · CT ${x.ct} · ${x.data}` : `Central de Fluidos · ${x.descricao} · ${x.data}`;
    return `<item><title>${xml(titulo)}</title><link>${xml(url.origin + '/')}</link><guid isPermaLink="false">central-dados-${qual}-${x.id}</guid><pubDate>${new Date(x.criado_em).toUTCString()}</pubDate><description><![CDATA[${JSON.stringify(dados).replace(/]]>/g, ']]]]><![CDATA[>')}]]></description></item>`;
  });
  const nome = qual === 'mi' ? 'Máquinas individuais' : 'Central de Fluidos';
  const corpo = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Central-Dados · ${nome}</title><link>${xml(url.origin + '/')}</link><description>Registros novos do app Qualidade do óleo</description><language>pt-BR</language>${itens.join('')}</channel></rss>`;
  return new Response(corpo, { headers: { 'content-type': 'application/rss+xml; charset=utf-8', 'cache-control': 'no-store' } });
}

// ---------- rotas ----------
async function api(req, env, url) {
  const p = url.pathname.replace(/\/+$/, '');
  const m = req.method;
  const seg = p.split('/').slice(2).map(decodeURIComponent); // depois de /api
  await carregaOleos(env);

  if (p === '/api/config') return json({ hoje: hojeBR(), oleos: OLEOS });

  // ---- feed RSS para o Power Automate levar os registros às listas do SharePoint ----
  if (m === 'GET' && (p === '/api/feed/mi' || p === '/api/feed/cf')) return feed(env, url, p.endsWith('/mi') ? 'mi' : 'cf');
  if (m === 'GET' && (p === '/api/sync/excluido/mi' || p === '/api/sync/excluido/cf')) return excluidoNaLista(env, url, p.endsWith('/mi') ? 'mi' : 'cf');
  if (m === 'GET' && (p === '/api/sync/presentes/mi' || p === '/api/sync/presentes/cf')) return conferePresentes(env, url, p.endsWith('/mi') ? 'mi' : 'cf');

  // ---- login ----
  if (p === '/api/login' && m === 'POST') {
    const b = await corpo(req);
    const login = texto(b.login, 60).toLowerCase(), senha = String(b.senha ?? '');
    if (!login || !senha) falha(400, 'Informe usuário e senha.');
    const tent = await env.DB.prepare('SELECT falhas, ate FROM tentativas_login WHERE login = ?').bind(login).first();
    if (tent?.ate && tent.ate > agora()) {
      const min = Math.max(1, Math.ceil((Date.parse(tent.ate) - Date.now()) / 60000));
      falha(429, `Muitas tentativas com senha errada. Tente de novo em ${min} minuto${min > 1 ? 's' : ''} ou peça ao admin para redefinir sua senha.`);
    }
    const errou = async () => {
      const f = (tent && !tent.ate ? tent.falhas : 0) + 1, ate = f >= MAX_FALHAS ? new Date(Date.now() + BLOQUEIO_MIN * 60000).toISOString() : null;
      await env.DB.prepare('INSERT INTO tentativas_login (login, falhas, ate) VALUES (?,?,?) ON CONFLICT(login) DO UPDATE SET falhas = excluded.falhas, ate = excluded.ate').bind(login, ate ? 0 : f, ate).run();
      falha(401, ate ? `Usuário ou senha incorretos. Muitas tentativas: aguarde ${BLOQUEIO_MIN} minutos.` : f >= MAX_FALHAS - 2 ? `Usuário ou senha incorretos. Restam ${MAX_FALHAS - f} tentativa(s) antes de bloquear por ${BLOQUEIO_MIN} minutos.` : 'Usuário ou senha incorretos.');
    };
    let u = await env.DB.prepare('SELECT * FROM usuarios WHERE login = ?').bind(login).first();
    // "admin" + Secret ADMIN_PASSWORD sempre entra (primeiro acesso e recuperação)
    const mestre = login === 'admin' && env.ADMIN_PASSWORD && (await igual(senha, env.ADMIN_PASSWORD));
    if (mestre && !u) {
      u = await env.DB.prepare(`INSERT INTO usuarios (login, nome, departamento, turno, admin, senha, trocar_senha, criado_em)
        VALUES ('admin','Administrador','Eixos','Turno Normal',1,?,0,?) RETURNING *`).bind(await hashSenha(senha), agora()).first();
    }
    if (mestre && u && !u.admin) await errou();
    if (!u || (!mestre && !(await confereSenha(senha, u.senha)))) await errou();
    if (tent) await env.DB.prepare('DELETE FROM tentativas_login WHERE login = ?').bind(login).run();
    if (!u.ativo && !mestre) falha(403, 'Esse usuário está desativado. Fale com o admin.');
    if (mestre && !u.ativo) await env.DB.prepare('UPDATE usuarios SET ativo = 1 WHERE id = ?').bind(u.id).run();
    return json({ token: await abreSessao(env, u), usuario: publico(u) });
  }

  const u = await usuarioDaSessao(req, env);
  if (!u) falha(401, 'Entre com seu usuário e senha.');

  if (p === '/api/logout' && m === 'POST') {
    const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    await env.DB.prepare('DELETE FROM sessoes WHERE token = ?').bind(await sha256(t)).run();
    return json({ ok: true });
  }
  if (p === '/api/me' && m === 'GET') return json(publico(u));
  if (p === '/api/me/senha' && m === 'PUT') {
    const b = await corpo(req);
    if (!u.trocar_senha && !(await confereSenha(String(b.atual ?? ''), u.senha))) falha(400, 'A senha atual está incorreta.');
    const nova = senhaNova(b.nova);
    await env.DB.prepare('UPDATE usuarios SET senha = ?, trocar_senha = 0, alterado_em = ? WHERE id = ?').bind(await hashSenha(nova), agora(), u.id).run();
    return json({ ok: true });
  }

  // ---- admin ----
  if (seg[0] === 'admin') {
    if (!u.admin) falha(403, 'Só o admin pode fazer isso.');
    return admin(req, env, seg.slice(1), m, u);
  }

  // ---- leitura geral ----
  if (m === 'GET' && p === '/api/resumo') {
    const dep = podeDep(u, url.searchParams.get('dep'));
    const mi = await env.DB.prepare(`SELECT tipo, data, ct, concentracao FROM (
        SELECT *, ROW_NUMBER() OVER (PARTITION BY tipo ORDER BY data DESC, id DESC) AS n
        FROM registros_mi WHERE departamento = ? AND excluido_em IS NULL) WHERE n = 1`).bind(dep).all();
    const cf = await env.DB.prepare(`SELECT data, ph, concentracao, descricao FROM registros_cf
        WHERE departamento = ? AND excluido_em IS NULL ORDER BY data DESC, id DESC LIMIT 1`).bind(dep).first();
    const precos = await env.DB.prepare('SELECT descricao FROM precos_cf WHERE departamento = ? AND preco > 0').bind(dep).all();
    const comPreco = new Set(precos.results.map((r) => r.descricao));
    const semPrecoCF = [...new Set(Object.values(PRODUTOS_CF).flatMap((x) => x[dep]))].filter((d) => !comPreco.has(d));
    const cts = await env.DB.prepare(`SELECT COUNT(*) AS n, SUM(preco <= 0) AS sem FROM cts WHERE departamento IN (${DEPARTAMENTOS[dep].secoes.map(() => '?').join(',')})`).bind(...DEPARTAMENTOS[dep].secoes).first();
    return json({ mi: Object.fromEntries(mi.results.map((r) => [r.tipo, r])), cf, semPrecoCF, cts: cts.n, ctsSemPreco: cts.sem || 0 });
  }

  if (m === 'GET' && p === '/api/cts') {
    const dep = podeDep(u, url.searchParams.get('dep'));
    const s = DEPARTAMENTOS[dep].secoes;
    const r = await env.DB.prepare(`SELECT * FROM cts WHERE departamento IN (${s.map(() => '?').join(',')}) ORDER BY tipo, ct`).bind(...s).all();
    return json(r.results);
  }

  if (m === 'GET' && p === '/api/tanques') {
    const dep = podeDep(u, url.searchParams.get('dep'));
    const s = DEPARTAMENTOS[dep].secoes;
    const r = await env.DB.prepare(`SELECT id, nome, secao, metros_rolo FROM tanques WHERE ativo = 1 AND secao IN (${s.map(() => '?').join(',')}) ORDER BY nome COLLATE NOCASE`).bind(...s).all();
    return json(r.results);
  }
  if (m === 'GET' && p === '/api/rolos') {
    const dep = podeDep(u, url.searchParams.get('dep'));
    const s = DEPARTAMENTOS[dep].secoes;
    const r = await env.DB.prepare(`SELECT secao, metros FROM rolos_secao WHERE secao IN (${s.map(() => '?').join(',')})`).bind(...s).all();
    return json(Object.fromEntries(r.results.map((x) => [x.secao, x.metros])));
  }

  if (m === 'GET' && p === '/api/precos') {
    const dep = podeDep(u, url.searchParams.get('dep'));
    const r = await env.DB.prepare('SELECT descricao, preco FROM precos_cf WHERE departamento = ?').bind(dep).all();
    return json(Object.fromEntries(r.results.map((x) => [x.descricao, x.preco])));
  }

  if (m === 'GET' && p === '/api/maquinas') {
    const dep = url.searchParams.get('dep');
    const r = dep ? await env.DB.prepare('SELECT * FROM maquinas WHERE departamento = ? ORDER BY ct').bind(exigeDep(dep)).all()
                  : await env.DB.prepare('SELECT * FROM maquinas ORDER BY departamento, ct').all();
    return json(r.results);
  }

  // ---- máquinas individuais ----
  if (seg[0] === 'mi') {
    if (m === 'GET' && seg.length === 1) {
      const f = filtros(url, ['ct', 'responsavel', 'observacoes'], u);
      const tipo = url.searchParams.get('tipo');
      if (!oleoPorId(tipo)) falha(400, 'Tipo de óleo inválido.');
      f.where.push('tipo = ?'); f.args.push(tipo);
      const w = f.where.join(' AND ');
      const lim = Math.min(+url.searchParams.get('limite') || 200, 1000);
      const [rows, tot] = await Promise.all([
        env.DB.prepare(`SELECT * FROM registros_mi WHERE ${w} ORDER BY data DESC, id DESC LIMIT ${lim}`).bind(...f.args).all(),
        env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(reposicao),0) AS litros, COALESCE(SUM(reposicao*preco),0) AS custo FROM registros_mi WHERE ${w}`).bind(...f.args).first(),
      ]);
      return json({ registros: rows.results, totais: tot });
    }
    if (m === 'POST' && seg.length === 1) {
      const b = await corpo(req);
      podeDep(u, b.departamento);
      const cid = texto(b.cliente_id, 64) || null;
      const ja = await jaEnviado(env, 'registros_mi', cid); if (ja) return json(ja);
      const v = await validaMI(env, b);
      const r = await semDuplicar(env, 'registros_mi', cid, () => env.DB.prepare(`INSERT INTO registros_mi (tipo, departamento, secao, data, ct, concentracao, ph, reposicao, preco, turno, observacoes, responsavel, usuario_id, cliente_id, criado_em)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`).bind(v.tipo, v.departamento, v.secao, v.data, v.ct, v.concentracao, v.ph, v.reposicao, v.preco, v.turno, v.observacoes, u.nome, u.id, cid, agora()).first());
      return json(r, 201);
    }
    const id = +seg[1];
    if (!Number.isInteger(id)) falha(404, 'Rota não encontrada.');
    const atual = await env.DB.prepare('SELECT * FROM registros_mi WHERE id = ?').bind(id).first();
    if (!atual) falha(404, 'Registro não encontrado.');
    podeDep(u, atual.departamento);
    if (!u.admin && atual.usuario_id !== u.id) falha(403, `Só quem fez o registro (${atual.responsavel || 'outra pessoa'}) ou o admin pode alterar ou excluir.`);
    if (m === 'PUT' && seg.length === 2) {
      if (atual.excluido_em) falha(409, 'Esse registro foi excluído.');
      const v = await validaMI(env, { ...(await corpo(req)), tipo: atual.tipo, departamento: atual.departamento }, atual);
      const r = await env.DB.prepare(`UPDATE registros_mi SET secao=?, data=?, ct=?, concentracao=?, ph=?, reposicao=?, preco=?, turno=?, observacoes=?, alterado_em=? WHERE id=? RETURNING *`)
        .bind(v.secao, v.data, v.ct, v.concentracao, v.ph, v.reposicao, v.preco, v.turno, v.observacoes, agora(), id).first();
      return json(r);
    }
    if (m === 'DELETE' && seg.length === 2) {
      await env.DB.prepare('UPDATE registros_mi SET excluido_em = ? WHERE id = ?').bind(agora(), id).run();
      return json({ ok: true });
    }
    if (m === 'POST' && seg[2] === 'restaurar') {
      await env.DB.prepare('UPDATE registros_mi SET excluido_em = NULL WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
  }

  // ---- central de fluidos ----
  if (seg[0] === 'cf') {
    if (m === 'GET' && seg.length === 1) {
      const f = filtros(url, ['descricao', 'produto', 'observacoes', 'responsavel', 'tanque'], u);
      const w = f.where.join(' AND ');
      const lim = Math.min(+url.searchParams.get('limite') || 200, 1000);
      const [rows, tot] = await Promise.all([
        env.DB.prepare(`SELECT * FROM registros_cf WHERE ${w} ORDER BY data DESC, id DESC LIMIT ${lim}`).bind(...f.args).all(),
        env.DB.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(consumo*preco),0) AS custo FROM registros_cf WHERE ${w}`).bind(...f.args).first(),
      ]);
      return json({ registros: rows.results, totais: tot });
    }
    if (m === 'POST' && seg.length === 1) {
      const b = await corpo(req);
      podeDep(u, b.departamento);
      const cid = texto(b.cliente_id, 64) || null;
      const ja = await jaEnviado(env, 'registros_cf', cid); if (ja) return json(ja);
      const v = await validaCF(env, b);
      const r = await semDuplicar(env, 'registros_cf', cid, () => env.DB.prepare(`INSERT INTO registros_cf (departamento, secao, tanque, data, turno, ph, concentracao, produto, descricao, consumo, rolos, metros_rolo, preco, observacoes, responsavel, usuario_id, cliente_id, criado_em)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`).bind(v.departamento, v.secao, v.tanque, v.data, v.turno, v.ph, v.concentracao, v.produto, v.descricao, v.consumo, v.rolos, v.metros_rolo, v.preco, v.observacoes, u.nome, u.id, cid, agora()).first());
      return json(r, 201);
    }
    const id = +seg[1];
    if (!Number.isInteger(id)) falha(404, 'Rota não encontrada.');
    const atual = await env.DB.prepare('SELECT * FROM registros_cf WHERE id = ?').bind(id).first();
    if (!atual) falha(404, 'Registro não encontrado.');
    podeDep(u, atual.departamento);
    if (!u.admin && atual.usuario_id !== u.id) falha(403, `Só quem fez o registro (${atual.responsavel || 'outra pessoa'}) ou o admin pode alterar ou excluir.`);
    if (m === 'PUT' && seg.length === 2) {
      if (atual.excluido_em) falha(409, 'Esse registro foi excluído.');
      const v = await validaCF(env, { ...(await corpo(req)), departamento: atual.departamento }, atual);
      const r = await env.DB.prepare(`UPDATE registros_cf SET secao=?, tanque=?, data=?, turno=?, ph=?, concentracao=?, produto=?, descricao=?, consumo=?, rolos=?, metros_rolo=?, preco=?, observacoes=?, alterado_em=? WHERE id=? RETURNING *`)
        .bind(v.secao, v.tanque, v.data, v.turno, v.ph, v.concentracao, v.produto, v.descricao, v.consumo, v.rolos, v.metros_rolo, v.preco, v.observacoes, agora(), id).first();
      return json(r);
    }
    if (m === 'DELETE' && seg.length === 2) {
      await env.DB.prepare('UPDATE registros_cf SET excluido_em = ? WHERE id = ?').bind(agora(), id).run();
      return json({ ok: true });
    }
    if (m === 'POST' && seg[2] === 'restaurar') {
      await env.DB.prepare('UPDATE registros_cf SET excluido_em = NULL WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
  }

  // ---- exportação para Excel ----
  if (m === 'GET' && p === '/api/exportar/mi.csv') {
    if (!u.admin) falha(403, 'Só o admin pode exportar.');
    const f = filtros(url, ['ct', 'responsavel', 'observacoes'], u);
    const tipo = url.searchParams.get('tipo');
    if (tipo) { if (!oleoPorId(tipo)) falha(400, 'Tipo de óleo inválido.'); f.where.push('tipo = ?'); f.args.push(tipo); }
    const r = await env.DB.prepare(`SELECT * FROM registros_mi WHERE ${f.where.join(' AND ')} ORDER BY data, id`).bind(...f.args).all();
    return csv(`maquinas-individuais-${f.dep}${tipo ? '-' + tipo : ''}.csv`,
      ['ID', 'Data', 'Óleo', 'CT', 'Concentração (%)', 'pH', 'Reposição (L)', 'Preço (R$/L)', 'Custo (R$)', 'Turno', 'Observações', 'Responsável', 'Departamento', 'Seção', 'Criado em'],
      r.results.map((x) => [x.id, x.data, oleoPorId(x.tipo)?.nome || x.tipo, x.ct, x.concentracao, x.ph, x.reposicao, x.preco, +(x.reposicao * x.preco).toFixed(2), x.turno, x.observacoes || '', x.responsavel, DEPARTAMENTOS[x.departamento]?.nome, SECOES[x.secao] || '', x.criado_em]));
  }
  if (m === 'GET' && p === '/api/exportar/cf.csv') {
    if (!u.admin) falha(403, 'Só o admin pode exportar.');
    const f = filtros(url, ['descricao', 'produto', 'observacoes', 'responsavel', 'tanque'], u);
    const r = await env.DB.prepare(`SELECT * FROM registros_cf WHERE ${f.where.join(' AND ')} ORDER BY data, id`).bind(...f.args).all();
    return csv(`central-de-fluidos-${f.dep}.csv`,
      ['ID', 'Data', 'Turno', 'pH', 'Concentração (%)', 'Produto', 'Descrição', 'Consumo', 'Preço (R$)', 'Custo (R$)', 'Observações', 'Responsável', 'Departamento', 'Seção', 'Tanque', 'Rolos', 'Metros por rolo', 'Criado em'],
      r.results.map((x) => [x.id, x.data, x.turno, x.ph, x.concentracao, x.produto, x.descricao, x.consumo, x.preco, +(x.consumo * x.preco).toFixed(2), x.observacoes, x.responsavel, DEPARTAMENTOS[x.departamento]?.nome, SECOES[x.secao] || '', x.tanque || '', x.rolos ?? '', x.metros_rolo ?? '', x.criado_em]));
  }

  falha(404, 'Rota não encontrada.');
}

async function admin(req, env, seg, m, eu) {
  // ---- usuários ----
  if (seg[0] === 'usuarios') {
    const dados = (b) => {
      const nome = texto(b.nome, 80); if (!nome) falha(400, 'Informe o nome.');
      return { nome, departamento: exigeDep(b.departamento), turno: turno(b.turno), admin: b.admin ? 1 : 0 };
    };
    if (m === 'GET' && seg.length === 1) {
      const r = await env.DB.prepare('SELECT * FROM usuarios ORDER BY ativo DESC, nome COLLATE NOCASE').all();
      return json(r.results.map(publico));
    }
    if (m === 'POST' && seg.length === 1) {
      const b = await corpo(req), v = dados(b);
      const login = texto(b.login, 60).toLowerCase();
      if (!/^[a-z0-9._-]{2,60}$/.test(login)) falha(400, 'O usuário deve ter de 2 a 60 letras, números, ponto, hífen ou sublinhado, sem espaços.');
      if (await env.DB.prepare('SELECT 1 FROM usuarios WHERE login = ?').bind(login).first()) falha(409, 'Já existe um usuário com esse login.');
      const r = await env.DB.prepare(`INSERT INTO usuarios (login, nome, departamento, turno, admin, senha, trocar_senha, criado_em) VALUES (?,?,?,?,?,?,1,?) RETURNING *`)
        .bind(login, v.nome, v.departamento, v.turno, v.admin, await hashSenha(senhaNova(b.senha)), agora()).first();
      return json(publico(r), 201);
    }
    const id = +seg[1];
    const alvo = Number.isInteger(id) && (await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(id).first());
    if (!alvo) falha(404, 'Usuário não encontrado.');
    if (m === 'PUT' && seg.length === 2) {
      const b = await corpo(req), v = dados(b);
      const ativo = b.ativo === false ? 0 : 1;
      if (alvo.id === eu.id && (!v.admin || !ativo)) falha(400, 'Você não pode tirar o seu próprio acesso de admin.');
      const r = await env.DB.prepare('UPDATE usuarios SET nome=?, departamento=?, turno=?, admin=?, ativo=?, alterado_em=? WHERE id=? RETURNING *')
        .bind(v.nome, v.departamento, v.turno, v.admin, ativo, agora(), id).first();
      if (!ativo) await env.DB.prepare('DELETE FROM sessoes WHERE usuario_id = ?').bind(id).run();
      return json(publico(r));
    }
    if (m === 'POST' && seg[2] === 'senha') {
      const { senha } = await corpo(req);
      await env.DB.batch([
        env.DB.prepare('UPDATE usuarios SET senha = ?, trocar_senha = 1, alterado_em = ? WHERE id = ?').bind(await hashSenha(senhaNova(senha)), agora(), id),
        env.DB.prepare('DELETE FROM sessoes WHERE usuario_id = ?').bind(id),
        env.DB.prepare('DELETE FROM tentativas_login WHERE login = (SELECT login FROM usuarios WHERE id = ?)').bind(id), // senha nova libera o bloqueio
      ]);
      return json({ ok: true });
    }
  }

  // ---- grupos (óleos do menu) ----
  if (seg[0] === 'oleos') {
    const dados = async (b, id) => {
      const nome = texto(b.nome, 60); if (!nome) falha(400, 'Informe o nome do grupo.');
      const secoes = [...new Set((Array.isArray(b.secoes) ? b.secoes : []).map(String))].filter((x) => SECOES_TODAS.includes(x));
      if (!secoes.length) falha(400, 'Escolha pelo menos uma usinagem.');
      let conc = null;
      if (b.conc) {
        const a = num(b.conc[0]), z = num(b.conc[1]);
        if (isNaN(a) || isNaN(z) || a < 0 || z <= a) falha(400, 'Faixa de concentração inválida: o mínimo precisa ser menor que o máximo.');
        conc = [a, z];
      }
      const dup = await env.DB.prepare(`SELECT id FROM oleos WHERE id <> ? AND (nome = ? COLLATE NOCASE${id ? '' : ' OR tipo = ? COLLATE NOCASE'})`).bind(id || '', nome, ...(id ? [] : [nome])).first();
      if (dup) falha(409, `Já existe um grupo chamado "${nome}".`);
      return { nome, secoes: SECOES_TODAS.filter((x) => secoes.includes(x)).join(','), conc_min: conc ? conc[0] : null, conc_max: conc ? conc[1] : null, ph: b.ph ? 1 : 0, ativo: b.ativo === false ? 0 : 1 };
    };
    const uso = `(SELECT COUNT(*) FROM cts WHERE cts.tipo = o.tipo) AS cts, (SELECT COUNT(*) FROM registros_mi r WHERE r.tipo = o.id) AS registros`;
    if (m === 'GET' && seg.length === 1) {
      const r = await env.DB.prepare(`SELECT o.*, ${uso} FROM oleos o ORDER BY o.ordem, o.nome COLLATE NOCASE`).all();
      return json(r.results.map((x) => ({ ...deOleo(x), cts: x.cts, registros: x.registros })));
    }
    if (m === 'POST' && seg.length === 1) {
      const v = await dados(await corpo(req));
      const base = semAcento(v.nome).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'grupo';
      let id = base, n = 1;
      while (oleoPorId(id)) id = `${base}-${++n}`;
      const ordem = Math.max(0, ...OLEOS.map((o) => o.ordem || 0)) + 1;
      await env.DB.prepare('INSERT INTO oleos (id, nome, tipo, conc_min, conc_max, ph, secoes, ativo, ordem) VALUES (?,?,?,?,?,?,?,1,?)')
        .bind(id, v.nome, v.nome, v.conc_min, v.conc_max, v.ph, v.secoes, ordem).run();
      return json({ id }, 201);
    }
    const o = await env.DB.prepare(`SELECT o.*, ${uso} FROM oleos o WHERE o.id = ?`).bind(seg[1] || '').first();
    if (!o) falha(404, 'Grupo não encontrado.');
    if (m === 'PUT' && seg.length === 2) {
      const v = await dados(await corpo(req), o.id);
      await env.DB.prepare('UPDATE oleos SET nome=?, conc_min=?, conc_max=?, ph=?, secoes=?, ativo=? WHERE id=?').bind(v.nome, v.conc_min, v.conc_max, v.ph, v.secoes, v.ativo, o.id).run();
      return json({ ok: true });
    }
    if (m === 'DELETE' && seg.length === 2) {
      if (o.cts || o.registros) falha(409, `Esse grupo tem ${o.cts} CT(s) e ${o.registros} registro(s). Desative em vez de excluir.`);
      await env.DB.prepare('DELETE FROM oleos WHERE id = ?').bind(o.id).run();
      return json({ ok: true });
    }
  }

  // ---- metros por rolo de filtro, por usinagem (o tanque pode ter o seu) ----
  if (seg[0] === 'rolos') {
    if (m === 'GET' && seg.length === 1) {
      const r = await env.DB.prepare('SELECT secao, metros FROM rolos_secao').all();
      return json(Object.fromEntries(r.results.map((x) => [x.secao, x.metros])));
    }
    if (m === 'PUT' && seg.length === 2) {
      if (!SECOES_TODAS.includes(seg[1])) falha(404, 'Usinagem não encontrada.');
      const metros = metrosOuVazio((await corpo(req)).metros);
      if (metros == null) await env.DB.prepare('DELETE FROM rolos_secao WHERE secao = ?').bind(seg[1]).run();
      else await env.DB.prepare('INSERT INTO rolos_secao (secao, metros) VALUES (?,?) ON CONFLICT(secao) DO UPDATE SET metros = excluded.metros').bind(seg[1], metros).run();
      return json({ ok: true });
    }
  }

  // ---- tanques da Central de Fluidos ----
  if (seg[0] === 'tanques') {
    const dados = async (b, id) => {
      const nome = texto(b.nome, 60); if (!nome) falha(400, 'Informe o nome do tanque.');
      const secao = texto(b.secao, 40); if (!SECOES_TODAS.includes(secao)) falha(400, 'Escolha a usinagem do tanque.');
      const dup = await env.DB.prepare('SELECT id FROM tanques WHERE secao = ? AND nome = ? COLLATE NOCASE AND id <> ?').bind(secao, nome, id || 0).first();
      if (dup) falha(409, `Já existe o tanque "${nome}" em ${SECOES[secao]}.`);
      return { nome, secao, ativo: b.ativo === false ? 0 : 1, metros_rolo: metrosOuVazio(b.metros_rolo) };
    };
    if (m === 'GET' && seg.length === 1) {
      const r = await env.DB.prepare(`SELECT g.*, (SELECT COUNT(*) FROM registros_cf c WHERE c.secao = g.secao AND c.tanque = g.nome AND c.excluido_em IS NULL) AS registros
        FROM tanques g ORDER BY g.secao, g.ativo DESC, g.nome COLLATE NOCASE`).all();
      return json(r.results);
    }
    if (m === 'POST' && seg.length === 1) {
      const v = await dados(await corpo(req));
      const r = await env.DB.prepare('INSERT INTO tanques (nome, secao, ativo, metros_rolo, criado_em) VALUES (?,?,1,?,?) RETURNING *').bind(v.nome, v.secao, v.metros_rolo ?? null, agora()).first();
      return json(r, 201);
    }
    const id = +seg[1];
    const g = Number.isInteger(id) && (await env.DB.prepare('SELECT * FROM tanques WHERE id = ?').bind(id).first());
    if (!g) falha(404, 'Tanque não encontrado.');
    if (m === 'PUT' && seg.length === 2) {
      const v = await dados(await corpo(req), id);
      if (v.metros_rolo === undefined) v.metros_rolo = g.metros_rolo; // não mexeu
      const ops = [env.DB.prepare('UPDATE tanques SET nome = ?, secao = ?, ativo = ?, metros_rolo = ? WHERE id = ?').bind(v.nome, v.secao, v.ativo, v.metros_rolo, id)];
      // renomeou na mesma usinagem: os registros acompanham o nome novo
      if (v.secao === g.secao && v.nome !== g.nome) ops.push(env.DB.prepare('UPDATE registros_cf SET tanque = ? WHERE secao = ? AND tanque = ?').bind(v.nome, g.secao, g.nome));
      await env.DB.batch(ops);
      return json({ ...g, ...v });
    }
    if (m === 'DELETE' && seg.length === 2) {
      await env.DB.prepare('DELETE FROM tanques WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
  }

  if (seg[0] === 'cts') {
    if (m === 'POST' && seg[1] === 'importar') {
      // Aceita "CT;óleo;seção;preço" ou um CSV com cabeçalho (ex.: exportado do SharePoint).
      // Preço vazio mantém o preço que o CT já tinha.
      const { linhas } = await corpo(req);
      const res = { gravados: 0, repetidos: 0, erros: [] };
      const ls = String(linhas || '').replace(/^\uFEFF/, '').split(/\r?\n/);
      const primeira = ls.find((l) => l.trim()) || '';
      const sep = separador(primeira);
      let col = { ct: 0, tipo: 1, dep: 2, preco: 3 }, inicio = 0;
      const cab = celulas(primeira, sep).map((c) => semAcento(c));
      if (cab.includes('ct')) {
        const acha = (re) => cab.findIndex((c) => re.test(c));
        col = { ct: cab.indexOf('ct'), tipo: acha(/tipo|oleo/), dep: acha(/departamento|secao/), preco: acha(/preco/) };
        inicio = ls.indexOf(primeira) + 1;
      }
      const vistos = new Set(), stmts = [];
      ls.forEach((l, i) => {
        if (i < inicio || !l.trim()) return;
        const c = celulas(l, sep), pega = (k) => (col[k] >= 0 ? c[col[k]] ?? '' : '');
        const ct = texto(pega('ct'), 30), t = pega('tipo'), d = pega('dep'), pr = pega('preco');
        const tipo = tipoDe(t), dep = secaoDe(d), preco = pr === '' ? null : num(pr);
        if (!ct) return res.erros.push({ linha: i + 1, msg: 'CT vazio' });
        if (!tipo) return res.erros.push({ linha: i + 1, msg: `Tipo de óleo "${t}" não reconhecido` });
        if (!dep) return res.erros.push({ linha: i + 1, msg: `Departamento "${d}" não reconhecido` });
        if (preco !== null && (isNaN(preco) || preco < 0)) return res.erros.push({ linha: i + 1, msg: `Preço "${pr}" inválido` });
        const k = ct + '|' + tipo;
        if (vistos.has(k)) { res.repetidos++; return; }
        vistos.add(k);
        stmts.push(env.DB.prepare(`INSERT INTO cts (ct, tipo, departamento, preco) VALUES (?,?,?,COALESCE(?,0))
          ON CONFLICT(ct, tipo) DO UPDATE SET departamento = excluded.departamento, preco = COALESCE(?, cts.preco)`).bind(ct, tipo, dep, preco, preco));
      });
      if (stmts.length) await env.DB.batch(stmts);
      res.gravados = stmts.length;
      return json(res);
    }
    if (m === 'POST' && seg.length === 1) {
      const b = await corpo(req);
      const ct = texto(b.ct, 30);
      if (!ct) falha(400, 'Informe o CT.');
      const tipo = tipoDe(b.tipo || ''); if (!tipo) falha(400, 'Tipo de óleo inválido.');
      const dep = secaoDe(b.departamento || ''); if (!dep) falha(400, 'Departamento inválido.');
      const preco = naoNegativo('O preço', b.preco);
      if (await env.DB.prepare('SELECT 1 FROM cts WHERE ct = ? AND tipo = ?').bind(ct, tipo).first()) falha(409, 'Esse CT já está cadastrado para esse óleo.');
      await env.DB.prepare('INSERT INTO cts (ct, tipo, departamento, preco) VALUES (?,?,?,?)').bind(ct, tipo, dep, preco).run();
      return json({ ok: true }, 201);
    }
    if (m === 'PUT' && seg.length === 1) {
      // vários preços de uma vez: { precos: [{ ct, tipo, preco }] }
      const { precos } = await corpo(req);
      const stmts = (Array.isArray(precos) ? precos : []).map((x) => env.DB.prepare('UPDATE cts SET preco = ? WHERE ct = ? AND tipo = ?').bind(naoNegativo(`O preço do CT ${x.ct}`, x.preco), String(x.ct), String(x.tipo)));
      if (stmts.length) await env.DB.batch(stmts);
      return json({ atualizados: stmts.length });
    }
    if (m === 'DELETE' && seg.length === 3) {
      await env.DB.prepare('DELETE FROM cts WHERE ct = ? AND tipo = ?').bind(seg[1], seg[2]).run();
      return json({ ok: true });
    }
  }

  // Importação do histórico (ex.: listas do SharePoint). A tela lê o CSV e envia em lotes.
  // Registros com a mesma "origem" já importada são ignorados.
  if (seg[0] === 'importar' && (seg[1] === 'mi' || seg[1] === 'cf') && m === 'POST') {
    const { registros } = await corpo(req);
    if (!Array.isArray(registros) || !registros.length || registros.length > 200) falha(400, 'Envie de 1 a 200 registros por vez.');
    const nulo = (v) => (v == null || v === '' ? null : num(v));
    const erros = [], stmts = [];
    const TIPO = Object.fromEntries(OLEOS.map((o) => [o.id, o.tipo]));
    const secaoCT = seg[1] === 'mi' ? new Map((await env.DB.prepare('SELECT ct, tipo, departamento FROM cts').all()).results.map((c) => [c.ct + '|' + c.tipo, c.departamento])) : null;
    registros.forEach((r, i) => {
      try {
        const origem = texto(r.origem, 60); if (!origem) throw 'sem ID de origem';
        const dep = r.departamento; if (!DEPARTAMENTOS[dep]) throw 'departamento inválido';
        const dt = texto(r.data, 10); if (!dataValida(dt)) throw 'data inválida';
        const criado = dataValida(String(r.criado_em || '').slice(0, 10)) ? String(r.criado_em).slice(0, 30) : dt + 'T15:00:00.000Z';
        const nums = (o) => { for (const [k, v] of Object.entries(o)) if (v !== null && !Number.isFinite(v)) throw `${k} inválido`; };
        if (seg[1] === 'mi') {
          if (!oleoPorId(r.tipo)) throw 'óleo inválido';
          const ct = texto(r.ct, 30); if (!ct) throw 'CT vazio';
          const v = { concentracao: nulo(r.concentracao), ph: nulo(r.ph), reposicao: nulo(r.reposicao) ?? 0, preco: nulo(r.preco) ?? 0 }; nums(v);
          const sc = DEPARTAMENTOS[dep].secoes.length === 1 ? DEPARTAMENTOS[dep].secoes[0] : secaoCT.get(ct + '|' + TIPO[r.tipo]) || null;
          stmts.push(env.DB.prepare(`INSERT OR IGNORE INTO registros_mi (origem, tipo, departamento, secao, data, ct, concentracao, ph, reposicao, preco, turno, responsavel, criado_em)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(origem, r.tipo, dep, sc, dt, ct, v.concentracao, v.ph, v.reposicao, v.preco, texto(r.turno, 20), texto(r.responsavel, 80), criado));
        } else {
          const v = { ph: nulo(r.ph), concentracao: nulo(r.concentracao), consumo: nulo(r.consumo) ?? 0, preco: nulo(r.preco) ?? 0 }; nums(v);
          if (v.ph === null || v.concentracao === null) throw 'sem pH ou concentração';
          const produto = texto(r.produto, 40), descricao = texto(r.descricao, 60);
          if (!produto || !descricao) throw 'sem produto';
          const sc = DEPARTAMENTOS[dep].secoes.length === 1 ? DEPARTAMENTOS[dep].secoes[0] : null;
          stmts.push(env.DB.prepare(`INSERT OR IGNORE INTO registros_cf (origem, departamento, secao, data, turno, ph, concentracao, produto, descricao, consumo, preco, observacoes, responsavel, criado_em)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(origem, dep, sc, dt, texto(r.turno, 20), v.ph, v.concentracao, produto, descricao, v.consumo, v.preco, texto(r.observacoes, 1000), texto(r.responsavel, 80), criado));
        }
      } catch (e) { erros.push({ origem: r?.origem, msg: String(e) }); }
    });
    const res = stmts.length ? await env.DB.batch(stmts) : [];
    const novos = res.reduce((t, x) => t + (x.meta?.changes || 0), 0);
    return json({ novos, existentes: stmts.length - novos, erros });
  }

  if (seg[0] === 'precos' && m === 'PUT') {
    const { departamento, precos } = await corpo(req);
    const dep = exigeDep(departamento);
    const validas = new Set(Object.values(PRODUTOS_CF).flatMap((x) => x[dep]));
    const stmts = Object.entries(precos || {}).map(([d, pr]) => {
      if (!validas.has(d)) falha(400, `Produto "${d}" desconhecido.`);
      return env.DB.prepare(`INSERT INTO precos_cf (departamento, descricao, preco) VALUES (?,?,?)
        ON CONFLICT(departamento, descricao) DO UPDATE SET preco = excluded.preco`).bind(dep, d, naoNegativo(`O preço de ${d}`, pr));
    });
    if (stmts.length) await env.DB.batch(stmts);
    return json({ atualizados: stmts.length });
  }

  if (seg[0] === 'maquinas') {
    const le = async () => {
      const b = await corpo(req);
      const opc = (nome, v) => (v === '' || v == null ? null : naoNegativo(nome, v));
      return [exigeDep(b.departamento), texto(b.secao, 60), texto(b.ct, 30), texto(b.maquina, 80), texto(b.oleo, 60), opc('O volume', b.volume), texto(b.concentracao, 30),
        opc('A concentração de referência', b.conc_ref), texto(b.ph, 30), opc('O fator de refração', b.fator)];
    };
    if (m === 'POST' && seg.length === 1) {
      const v = await le();
      if (!v[2] && !v[3]) falha(400, 'Informe ao menos o CT ou o nome da máquina.');
      const r = await env.DB.prepare('INSERT INTO maquinas (departamento, secao, ct, maquina, oleo, volume, concentracao, conc_ref, ph, fator) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING *').bind(...v).first();
      return json(r, 201);
    }
    const id = +seg[1];
    if (m === 'PUT' && Number.isInteger(id)) {
      const r = await env.DB.prepare('UPDATE maquinas SET departamento=?, secao=?, ct=?, maquina=?, oleo=?, volume=?, concentracao=?, conc_ref=?, ph=?, fator=? WHERE id=? RETURNING *').bind(...(await le()), id).first();
      if (!r) falha(404, 'Máquina não encontrada.');
      return json(r);
    }
    if (m === 'DELETE' && Number.isInteger(id)) {
      await env.DB.prepare('DELETE FROM maquinas WHERE id = ?').bind(id).run();
      return json({ ok: true });
    }
  }
  falha(404, 'Rota não encontrada.');
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    let r;
    try {
      r = await api(req, env, url);
    } catch (e) {
      if (e instanceof Erro) r = json({ erro: e.message }, e.status);
      else { console.error(e); r = json({ erro: 'Erro interno. Tente de novo em instantes.' }, 500); }
    }
    // a tela compara com a versão que carregou e oferece atualizar quando muda
    r.headers.set('x-versao', env.CF_VERSION?.id || 'dev');
    return r;
  },
};
