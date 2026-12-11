import { getSql } from './_db.js';
import { sendPushToEndpoint } from './_push.js';
import { TRAVELER_NAMES, buildTools } from './_chatTools.js';

// Assistente de IA do Roteiro (tela /chat). Mora em um arquivo "_" (como
// _push.js) porque o plano Hobby da Vercel limita o projeto a 12 Serverless
// Functions e api/ já está nesse limite — é chamado por POST
// /api/itinerary?action=chat (ver api/itinerary/index.js).
//
// Modelo: OpenRouter (chave OPENROUTER_API_KEY, só no servidor). Os modelos
// vêm de OPENROUTER_MODEL (lista separada por vírgula, em ordem de
// preferência) pra trocar sem mexer em código — os modelos ":free" ficam
// limitados (429) ou somem com frequência, então o OpenRouter tenta o
// próximo da lista sozinho quando o primeiro falha.
// O primeiro é o mais rápido (medido: ~0,3s até a primeira palavra com o
// raciocínio desligado); os outros entram sozinhos se ele estiver limitado.
const DEFAULT_MODELS = ['nvidia/nemotron-3.5-lightning:free', 'nvidia/nemotron-3-ultra-550b-a55b:free', 'google/gemma-4-31b-it:free'];

function configuredModels() {
  const fromEnv = (process.env.OPENROUTER_MODEL || '').split(',').map((m) => m.trim()).filter(Boolean);
  return fromEnv.length ? fromEnv : DEFAULT_MODELS;
}
// Teto global de mensagens por dia (a rota é pública, o app não tem login de
// verdade) — protege a cota diária dos modelos grátis do OpenRouter (50/dia
// sem crédito) e o bolso, se um dia trocarem por um modelo pago.
const DEFAULT_DAILY_LIMIT = 40;
const MAX_MESSAGES = 20;
const MAX_TEXT_LENGTH = 2000;
// Folgado de propósito: os modelos de raciocínio gastam parte disso pensando
// antes de escrever, e um limite curto cortava a resposta no meio.
const MAX_OUTPUT_TOKENS = 1500;

// Contexto do roteiro em texto enxuto — o JSON de /api/itinerary tem ~130KB
// (fotos, links, horários de funcionamento completos), grande e inútil pro
// modelo. Aqui vai só o que ajuda a responder perguntas: dia, horário,
// título, local e os dados práticos de lugares/atrações.
async function buildItineraryContext(sql) {
  const rows = await sql.query(`
    SELECT
      d.date, d.weekday, d.theme,
      a.id AS activity_id, a.time, a.title, a.subtitle, a.address, a.type AS activity_type, a.parent_activity_id,
      p.id AS place_id, p.name AS place_name, p.category AS place_category, p.cost AS place_cost,
      p.rating AS place_rating, p.hours AS place_hours,
      att.id AS att_id, att.name AS att_name, att.park_name AS att_park, att.duration AS att_duration,
      att.queue_time AS att_queue, att.best_time AS att_best_time,
      att.restrictions AS att_restrictions, att.intensity AS att_intensity
    FROM days d
    LEFT JOIN activities a ON a.day_id = d.id
    LEFT JOIN places p ON p.id = a.place_id
    LEFT JOIN attractions att ON att.id = a.attraction_id
    ORDER BY d.sort_order, a.parent_activity_id NULLS FIRST, a.sort_order
  `);

  const clean = (v) => (v == null || v === '' ? null : String(v).replace(/\s+/g, ' ').trim());
  const days = [];
  const byDate = new Map();

  for (const r of rows) {
    const key = `${r.date}|${r.weekday}`;
    if (!byDate.has(key)) {
      const day = { header: `Dia ${r.date} (${r.weekday}): ${clean(r.theme) || 'sem tema'}`, lines: [] };
      byDate.set(key, day);
      days.push(day);
    }
    if (!r.title) continue;

    const details = [
      clean(r.subtitle),
      clean(r.address) && `endereço: ${clean(r.address)}`,
      clean(r.place_category) && `tipo: ${clean(r.place_category)}`,
      clean(r.place_cost) && `custo: ${clean(r.place_cost)}`,
      r.place_rating && `nota: ${r.place_rating}`,
      clean(r.att_park) && `parque: ${clean(r.att_park)}`,
      clean(r.att_duration) && `duração: ${clean(r.att_duration)}`,
      clean(r.att_queue) && `fila: ${clean(r.att_queue)}`,
      clean(r.att_best_time) && `melhor horário: ${clean(r.att_best_time)}`,
      clean(r.att_restrictions) && `restrições: ${clean(r.att_restrictions)}`,
      clean(r.att_intensity) && `intensidade: ${clean(r.att_intensity)}`,
    ].filter(Boolean);

    const indent = r.parent_activity_id ? '    ' : '  ';
    const time = clean(r.time) || 'sem horário';
    const cards = [r.att_id && `[[atracao:${r.att_id}]]`, r.place_id && `[[lugar:${r.place_id}]]`].filter(Boolean).join(' ');
    byDate.get(key).lines.push(`${indent}- ${time}: ${clean(r.title)} [#${r.activity_id}]${cards ? ` ${cards}` : ''}${details.length ? ` (${details.join('; ')})` : ''}`);
  }

  return days.map((d) => [d.header, ...d.lines].join('\n')).join('\n\n');
}

// Catálogo enxuto (nome + código do card) de TODAS as atrações e lugares do
// app, não só dos que estão no roteiro: é o que deixa a IA mostrar o card de
// uma atração ou lugar que o usuário perguntou, mesmo fora do roteiro.
async function buildCatalogContext(sql) {
  const [attractions, places] = await Promise.all([
    sql.query('SELECT id, name, park_name FROM attractions ORDER BY park_name, name'),
    sql.query('SELECT id, name FROM places ORDER BY name LIMIT 300'),
  ]);
  const byPark = new Map();
  for (const a of attractions) {
    if (!byPark.has(a.park_name)) byPark.set(a.park_name, []);
    byPark.get(a.park_name).push(`${a.name} [[atracao:${a.id}]]`);
  }
  const parks = [...byPark].map(([park, items]) => `${park}: ${items.join('; ')}`).join('\n');
  const placeLine = places.map((p) => `${p.name} [[lugar:${p.id}]]`).join('; ');
  return `ATRAÇÕES POR PARQUE:\n${parks || '(nenhuma)'}\n\nLUGARES CADASTRADOS:\n${placeLine || '(nenhum)'}`;
}

// O roteiro e o catálogo mudam pouco: guarda o texto por alguns segundos na
// memória da instância pra não refazer as consultas a cada mensagem (cada ida
// ao banco soma na espera pela resposta). Mudanças feitas pelo próprio chat
// (handleChatConfirm) limpam o cache — ver invalidateChatContext.
const CONTEXT_TTL_MS = 20000;
let contextCache = { at: 0, itinerary: '', catalog: '' };

export function invalidateChatContext() {
  contextCache = { at: 0, itinerary: '', catalog: '' };
}

async function getStaticContext(sql) {
  if (Date.now() - contextCache.at < CONTEXT_TTL_MS) return contextCache;
  const [itinerary, catalog] = await Promise.all([buildItineraryContext(sql), buildCatalogContext(sql)]);
  contextCache = { at: Date.now(), itinerary, catalog };
  return contextCache;
}

// Lista de compras de quem está perguntando (com os ids pra IA poder
// editar/marcar/remover itens). Só da identidade informada por este aparelho.
async function buildShoppingContext(sql, traveler) {
  if (!traveler) return '';
  const rows = await sql.query(
    'SELECT id, name, brand, category, price, quantity, purchased FROM shopping_items WHERE traveler = $1 ORDER BY created_at DESC',
    [traveler]
  );
  return rows
    .map((r) => {
      const qty = r.quantity > 0 ? r.quantity : 1;
      const price = r.price != null ? `, US$ ${Number(r.price).toFixed(2)} cada` : '';
      return `- [#${r.id}] ${qty}x ${r.name}${r.brand ? ` (${r.brand})` : ''} - ${r.category}${price}${r.purchased ? ' - COMPRADO' : ''}`;
    })
    .join('\n');
}

function todayLabel() {
  // A viagem é em Orlando — "hoje" no fuso da Flórida.
  return new Date().toLocaleDateString('pt-BR', {
    timeZone: 'America/New_York',
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
  });
}

function buildInstructions(itinerary, catalog, shopping, traveler, canAct) {
  const actions = canAct
    ? `
Você também pode PREPARAR mudanças usando as ferramentas (criar, editar, mover ou apagar atividades; mudar tema de dia; trocar dois dias; mexer na lista de compras; publicar dica):
- As ferramentas NÃO aplicam nada. Elas só preparam uma proposta, que o usuário confirma tocando num botão. Depois de usar uma, escreva UMA frase curta dizendo o que preparou e peça para confirmar no botão. Nunca diga que já fez.
- Use os ids que aparecem entre [#] no roteiro e na lista de compras. Datas no formato dd/mm.
- Só prepare uma ação quando o pedido estiver claro. Se faltar algo essencial (qual dia, qual item, qual lugar), pergunte antes.
- Ações destrutivas (apagar, trocar dias) só se o usuário pediu isso de forma explícita.
- Não existe ferramenta para criar lugares, fotos ou mapas: se pedirem, explique que isso é pelo app.`
    : '';
  return `Você é o assistente do Family Trip, app de roteiro de uma viagem em família a Orlando e Disney. Fale sempre em português do Brasil, de forma curta, simpática e direta.

Regras:
- Para fatos sobre o roteiro (dias, horários, lugares, atrações, filas, custos), use SOMENTE os dados do roteiro abaixo. Se a informação não estiver lá, diga claramente que não consta no roteiro. Nunca invente horário, preço ou nome.
- Você pode dar dicas gerais de viagem e de parques, mas deixe claro que são dicas gerais, e não algo do roteiro.
- Formatação (a tela entende só isto): **negrito** para o que for importante (nomes, horários, valores), *itálico* com moderação, listas com uma linha por item começando com "- " (ou "1. " quando a ordem importar), parágrafos curtos separados por linha em branco. Não use títulos com #, tabelas nem blocos de código. Não acrescente emojis por conta própria.
- Cards: quando falar de uma atração ou de um lugar, mostre o card dele escrevendo o código exatamente como aparece no roteiro ou no catálogo, sozinho numa linha (ex.: [[atracao:12]] ou [[lugar:5]]). Use no máximo 3 cards por resposta, só para o que o usuário perguntou ou você está recomendando, e escreva também uma frase sobre o assunto. Nunca invente um código: se o item não estiver no roteiro nem no catálogo, não mostre card.
- Quando falarem em "hoje" ou "amanhã", considere a data de hoje informada abaixo.${actions}

Hoje é ${todayLabel()} (horário da Flórida).
${traveler ? `Quem está falando com você: ${traveler}.` : 'Ainda não se sabe quem está falando com você.'}

ROTEIRO DA VIAGEM:
${itinerary || '(o roteiro ainda está vazio)'}

${catalog}
${traveler ? `\nLISTA DE COMPRAS DE ${traveler.toUpperCase()}:\n${shopping || '(vazia)'}` : ''}`;
}

// Mensagens que vêm do navegador são entrada não confiável: só aceita
// role user/assistant com partes de texto, limita quantidade e tamanho. Evita
// que alguém injete mensagens "system" ou estoure o contexto/custo.
function sanitizeMessages(raw) {
  if (!Array.isArray(raw)) return [];
  const cleaned = [];
  for (const m of raw.slice(-MAX_MESSAGES)) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || !Array.isArray(m.parts)) continue;
    const text = m.parts
      .filter((p) => p && p.type === 'text' && typeof p.text === 'string')
      .map((p) => p.text)
      .join('')
      .slice(0, MAX_TEXT_LENGTH);
    if (!text.trim()) continue;
    cleaned.push({ id: String(m.id || cleaned.length), role: m.role, parts: [{ type: 'text', text }] });
  }
  // O histórico enviado ao modelo precisa terminar numa mensagem do usuário.
  while (cleaned.length && cleaned[cleaned.length - 1].role !== 'user') cleaned.pop();
  return cleaned;
}

function dailyLimit() {
  return Number(process.env.CHAT_DAILY_LIMIT) || DEFAULT_DAILY_LIMIT;
}

// `CREATE TABLE IF NOT EXISTS` custa uma ida ao banco por chamada: faz uma vez
// por instância da function (as tabelas não somem).
let usageTableReady = false;
async function ensureUsageTable(sql) {
  if (usageTableReady) return;
  await sql`CREATE TABLE IF NOT EXISTS chat_usage (
    day DATE PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0
  )`;
  usageTableReady = true;
}

// GET /api/itinerary?action=chatUsage — quantas mensagens o assistente já
// recebeu hoje (de todo mundo, o contador é global) e o teto diário. Só lê,
// não incrementa. A tela de chat mostra isso como uma etiqueta discreta e
// atualiza sozinha (ver ChatScreen.jsx).
export async function handleChatUsage(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const limit = dailyLimit();
  try {
    const sql = getSql();
    await ensureUsageTable(sql);
    const rows = await sql`SELECT count FROM chat_usage WHERE day = (now() AT TIME ZONE 'America/New_York')::date`;
    // Tentativas além do teto também são contadas (ver bumpDailyCount), mas
    // pra quem olha o número só importa até o limite.
    const count = Math.min(rows[0]?.count ?? 0, limit);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ count, limit });
  } catch {
    return res.status(503).json({ error: 'unavailable' });
  }
}

// Conta uma mensagem no dia de hoje e devolve o total — upsert atômico, sem
// corrida entre duas requisições simultâneas. A tabela é criada sob demanda
// (mesmo padrão de exchange_rates em api/weather.js).
async function bumpDailyCount(sql) {
  await ensureUsageTable(sql);
  const rows = await sql`
    INSERT INTO chat_usage (day, count) VALUES ((now() AT TIME ZONE 'America/New_York')::date, 1)
    ON CONFLICT (day) DO UPDATE SET count = chat_usage.count + 1
    RETURNING count`;
  return rows[0].count;
}

// ---- Resposta com o app fora de vista -------------------------------------
// A resposta normal chega pelo stream. Se o app está em segundo plano/fechado
// (o iOS suspende a página e a conexão morre), o servidor termina de gerar
// mesmo assim (consumeStream), GUARDA a resposta (chat_replies) e manda um push
// pro aparelho que perguntou; o app busca a resposta guardada ao voltar (ver
// handleChatReplies e hooks/chatStore.js). Se o aparelho está com a tela do
// chat aberta e visível, nada disso é necessário — ele já recebe ao vivo.
const PRESENCE_FRESH_SECONDS = 15;
const REPLY_TTL_DAYS = 3;
const PUSH_BODY_MAX = 140;
const REPLY_TIMEOUT_MS = 120000;

function cleanDeviceId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(value) ? value : null;
}

let replyTablesReady = false;
async function ensureReplyTables(sql) {
  if (replyTablesReady) return;
  await sql`CREATE TABLE IF NOT EXISTS chat_replies (
    message_id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
  await sql`CREATE TABLE IF NOT EXISTS chat_presence (
    device_id TEXT PRIMARY KEY,
    chat_open BOOLEAN NOT NULL DEFAULT false,
    seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
  replyTablesReady = true;
}

// POST /api/itinerary?action=chatPresence — o app avisa, enquanto espera uma
// resposta, se está com a tela do chat aberta e visível (ver chatStore.js).
export async function handleChatPresence(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const deviceId = cleanDeviceId(req.body?.deviceId);
  if (!deviceId) return res.status(400).json({ error: 'bad_request' });
  try {
    const sql = getSql();
    await ensureReplyTables(sql);
    await sql`INSERT INTO chat_presence (device_id, chat_open, seen_at) VALUES (${deviceId}, ${Boolean(req.body?.chatOpen)}, now())
      ON CONFLICT (device_id) DO UPDATE SET chat_open = EXCLUDED.chat_open, seen_at = now()`;
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(503).json({ error: 'unavailable' });
  }
}

// GET /api/itinerary?action=chatReplies&deviceId=... — entrega (e apaga) as
// respostas que ficaram guardadas pra este aparelho enquanto o app estava fora.
export async function handleChatReplies(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const deviceId = cleanDeviceId(req.query.deviceId);
  if (!deviceId) return res.status(400).json({ error: 'bad_request' });
  try {
    const sql = getSql();
    await ensureReplyTables(sql);
    await sql`DELETE FROM chat_replies WHERE created_at < now() - make_interval(days => ${REPLY_TTL_DAYS})`;
    const rows = await sql`DELETE FROM chat_replies WHERE device_id = ${deviceId} RETURNING message_id, text`;
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(rows.map((r) => ({ messageId: r.message_id, text: r.text })));
  } catch {
    return res.status(503).json({ error: 'unavailable' });
  }
}

async function isChatOpenNow(sql, deviceId) {
  const rows = await sql`SELECT chat_open, seen_at > now() - make_interval(secs => ${PRESENCE_FRESH_SECONDS}) AS fresh
    FROM chat_presence WHERE device_id = ${deviceId}`;
  return Boolean(rows[0]?.fresh && rows[0]?.chat_open);
}

async function afterReply({ sql, deviceId, pushEndpoint, messageId, text }) {
  if (!deviceId || !messageId || !text) return;
  try {
    await ensureReplyTables(sql);
    if (await isChatOpenNow(sql, deviceId)) return;
    await sql`INSERT INTO chat_replies (message_id, device_id, text) VALUES (${messageId}, ${deviceId}, ${text})
      ON CONFLICT (message_id) DO UPDATE SET text = EXCLUDED.text, device_id = EXCLUDED.device_id, created_at = now()`;
    if (pushEndpoint) {
      const oneLine = text
        .replace(/\[\[(atracao|lugar):\d+\]\]/g, '')
        .replace(/\*\*|(?<![\w*])\*(?=\S)|(?<=\S)\*(?![\w*])/g, '')
        .replace(/^\s*(?:[-•]|\d+\.)\s+/gm, '')
        .replace(/\s+/g, ' ')
        .trim();
      await sendPushToEndpoint(pushEndpoint, {
        title: 'Assistente Mágico',
        body: oneLine.length > PUSH_BODY_MAX ? `${oneLine.slice(0, PUSH_BODY_MAX - 1)}…` : oneLine,
        url: '/#/chat',
        tag: 'chat-reply',
      });
    }
  } catch (err) {
    console.error('chat afterReply error:', err?.message);
  }
}

export async function handleChat(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'not_configured', message: 'O assistente ainda não foi configurado.' });
  }

  const messages = sanitizeMessages(req.body?.messages);
  if (messages.length === 0) {
    return res.status(400).json({ error: 'bad_request', message: 'Nenhuma mensagem válida.' });
  }

  // Identificação do aparelho (pra guardar a resposta e mandar o push só pra
  // ele) e a inscrição de push dele — ambos opcionais.
  const deviceId = cleanDeviceId(req.body?.deviceId);
  const pushEndpoint = typeof req.body?.pushEndpoint === 'string' ? req.body.pushEndpoint.slice(0, 700) : null;
  const messageId = messages[messages.length - 1].id;
  // Quem é o usuário neste aparelho (a identidade escolhida no app) — usado pra
  // lista de compras. Só aceita um nome da lista fixa de viajantes.
  const traveler = TRAVELER_NAMES.includes(req.body?.traveler) ? req.body.traveler : null;

  const sql = getSql();
  const limit = dailyLimit();

  // Tudo que não depende de outra coisa começa AGORA e em paralelo: contar a
  // mensagem, montar o contexto (roteiro, catálogo, compras) e carregar o SDK.
  // Antes era uma fila de idas ao banco, e cada uma somava na espera.
  const countPromise = bumpDailyCount(sql).catch(() => null); // banco fora do ar: segue sem o contador
  const contextPromise = Promise.all([getStaticContext(sql), buildShoppingContext(sql, traveler)]);
  contextPromise.catch(() => {}); // o erro é tratado (uma vez) mais abaixo
  // Import dinâmico: o SDK só carrega quando alguém usa o chat, sem pesar
  // no cold start das outras rotas desta mesma function (itinerário).
  const sdkPromise = Promise.all([import('ai'), import('zod'), import('@openrouter/ai-sdk-provider')]);
  sdkPromise.catch(() => {});

  const count = await countPromise;
  if (count != null && count > limit) {
    return res.status(429).json({
      error: 'daily_limit',
      message: 'O limite de mensagens de hoje foi atingido. Tente de novo amanhã.',
    });
  }

  try {
    const [ai, zod, openrouterSdk] = await sdkPromise;
    const { streamText, convertToModelMessages, toUIMessageStream, pipeUIMessageStreamToResponse, tool, isStepCount } = ai;
    const { z } = zod;
    const { createOpenRouter } = openrouterSdk;

    const models = configuredModels();
    // Esforço de raciocínio baixo: os modelos de raciocínio "pensam" antes de
    // escrever, e é isso que mais demora até a primeira palavra. Dá pra
    // trocar com CHAT_REASONING_EFFORT (minimal/low/medium/high) ou desligar
    // com CHAT_REASONING_EFFORT=off.
    // MEDIDO (nemotron-3.5-lightning e 3-ultra, mesmo roteiro): os níveis
    // "low"/"minimal" NÃO seguram esses modelos — eles continuam gerando
    // centenas de blocos de raciocínio (9s+ até a primeira palavra, e no
    // "minimal" chegou a não escrever nada em 14s). Só desligar de vez
    // (`enabled: false`) funciona: ~0,3s até a primeira palavra. Por isso o
    // padrão é "off" = desligado; os níveis ficam só como opção explícita.
    const effort = (process.env.CHAT_REASONING_EFFORT || 'off').trim();
    const openrouter = createOpenRouter({
      apiKey,
      extraBody: { models, reasoning: effort === 'off' ? { enabled: false } : { effort } },
    });
    const [{ itinerary, catalog }, shopping] = await contextPromise;
    // Sem identificação do aparelho não há como confirmar uma proposta: só leitura.
    const canAct = Boolean(deviceId);

    // `finished` só resolve depois de o servidor terminar de pós-processar a
    // resposta (guardar + push) — a function precisa ficar viva até lá, mesmo
    // que o navegador já tenha desconectado.
    let markFinished;
    const finished = new Promise((resolve) => {
      markFinished = resolve;
    });

    const result = streamText({
      model: openrouter.chat(models[0]),
      instructions: buildInstructions(itinerary, catalog, shopping, traveler, canAct),
      ...(canAct ? { tools: buildTools({ tool, z, sql, deviceId, traveler }), stopWhen: isStepCount(5) } : {}),
      messages: await convertToModelMessages(messages),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      // O OpenRouter já tenta o próximo modelo da lista sozinho; repetir a
      // chamada aqui (padrão 2x, com espera crescente) só somava segundos
      // quando o modelo grátis estava limitado.
      maxRetries: 1,
      onEnd: async ({ text }) => {
        try {
          await afterReply({ sql, deviceId, pushEndpoint, messageId, text: (text || '').trim() });
        } finally {
          markFinished();
        }
      },
      onError: () => markFinished(),
    });

    // Gera até o fim mesmo se o navegador desconectar (app fechado/em segundo
    // plano) — sem isso a geração seria abortada junto com a conexão.
    result.consumeStream();

    try {
      await pipeUIMessageStreamToResponse({
        response: res,
        stream: toUIMessageStream({
          stream: result.stream,
          // Nunca vaza o erro cru do provedor pro navegador.
          onError: (error) => {
            console.error('chat stream error:', error?.message || error, error?.statusCode || '', String(error?.responseBody || '').slice(0, 300));
            return 'O assistente não conseguiu responder agora. Tente de novo em instantes.';
          },
        }),
      });
    } catch {
      // Conexão do navegador caiu no meio — a geração segue em consumeStream.
    }

    await Promise.race([finished, new Promise((resolve) => setTimeout(resolve, REPLY_TIMEOUT_MS))]);
  } catch (err) {
    console.error('chat error:', err?.message);
    if (!res.headersSent) {
      return res.status(502).json({ error: 'upstream', message: 'O assistente não conseguiu responder agora. Tente de novo em instantes.' });
    }
    res.end();
  }
}
