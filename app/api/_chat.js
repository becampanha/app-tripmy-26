import { getSql } from './_db.js';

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
const DEFAULT_MODELS = ['nvidia/nemotron-3-ultra-550b-a55b:free', 'google/gemma-4-31b-it:free'];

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
      a.time, a.title, a.subtitle, a.address, a.type AS activity_type, a.parent_activity_id,
      p.name AS place_name, p.category AS place_category, p.cost AS place_cost,
      p.rating AS place_rating, p.hours AS place_hours,
      att.name AS att_name, att.park_name AS att_park, att.duration AS att_duration,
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
    byDate.get(key).lines.push(`${indent}- ${time}: ${clean(r.title)}${details.length ? ` (${details.join('; ')})` : ''}`);
  }

  return days.map((d) => [d.header, ...d.lines].join('\n')).join('\n\n');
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

function buildInstructions(itinerary) {
  return `Você é o assistente do Family Trip, app de roteiro de uma viagem em família a Orlando e Disney. Fale sempre em português do Brasil, de forma curta, simpática e direta.

Regras:
- Para fatos sobre o roteiro (dias, horários, lugares, atrações, filas, custos), use SOMENTE os dados do roteiro abaixo. Se a informação não estiver lá, diga claramente que não consta no roteiro. Nunca invente horário, preço ou nome.
- Você pode dar dicas gerais de viagem e de parques, mas deixe claro que são dicas gerais, e não algo do roteiro.
- Responda em texto simples, sem markdown: não use asteriscos, hashtags nem tabelas. Para listas, use uma linha por item começando com hífen. Não acrescente emojis por conta própria.
- Quando falarem em "hoje" ou "amanhã", considere a data de hoje informada abaixo.

Hoje é ${todayLabel()} (horário da Flórida).

ROTEIRO DA VIAGEM:
${itinerary || '(o roteiro ainda está vazio)'}`;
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

// Conta uma mensagem no dia de hoje e devolve o total — upsert atômico, sem
// corrida entre duas requisições simultâneas. A tabela é criada sob demanda
// (mesmo padrão de exchange_rates em api/weather.js).
async function bumpDailyCount(sql) {
  await sql`CREATE TABLE IF NOT EXISTS chat_usage (
    day DATE PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0
  )`;
  const rows = await sql`
    INSERT INTO chat_usage (day, count) VALUES ((now() AT TIME ZONE 'America/New_York')::date, 1)
    ON CONFLICT (day) DO UPDATE SET count = chat_usage.count + 1
    RETURNING count`;
  return rows[0].count;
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

  const sql = getSql();
  const limit = Number(process.env.CHAT_DAILY_LIMIT) || DEFAULT_DAILY_LIMIT;
  try {
    const count = await bumpDailyCount(sql);
    if (count > limit) {
      return res.status(429).json({
        error: 'daily_limit',
        message: 'O limite de mensagens de hoje foi atingido. Tente de novo amanhã.',
      });
    }
  } catch {
    // Banco fora do ar: segue sem o contador em vez de derrubar o chat.
  }

  try {
    // Import dinâmico: o SDK só carrega quando alguém usa o chat, sem pesar
    // no cold start das outras rotas desta mesma function (itinerário).
    const { streamText, convertToModelMessages, toUIMessageStream, pipeUIMessageStreamToResponse } = await import('ai');
    const { createOpenRouter } = await import('@openrouter/ai-sdk-provider');

    const models = configuredModels();
    const openrouter = createOpenRouter({ apiKey, extraBody: { models } });
    const itinerary = await buildItineraryContext(sql);

    const result = streamText({
      model: openrouter.chat(models[0]),
      instructions: buildInstructions(itinerary),
      messages: await convertToModelMessages(messages),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    });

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
  } catch (err) {
    console.error('chat error:', err?.message);
    if (!res.headersSent) {
      return res.status(502).json({ error: 'upstream', message: 'O assistente não conseguiu responder agora. Tente de novo em instantes.' });
    }
    res.end();
  }
}
