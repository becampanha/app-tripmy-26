import { getSql } from './_db.js';
import { sendPushToAll } from './_push.js';

// Ações do assistente de IA (criar/editar/mover/apagar coisas pelo chat).
// Arquivo "_" (não vira function — api/ já está no limite de 12 do Hobby),
// usado por api/_chat.js (ferramentas) e api/itinerary/index.js (confirmação).
//
// MODELO DE SEGURANÇA: a IA NUNCA grava nada. Cada ferramenta só valida o
// pedido e guarda uma PROPOSTA (tabela chat_actions, presa ao aparelho que
// pediu); quem executa é o toque em "Confirmar" no app (handleChatConfirm).
// Assim, mesmo texto malicioso dentro de uma dica ou nome de lugar que tente
// "instruir" a IA só consegue gerar uma proposta que um humano precisa aceitar.
// Os argumentos ficam no servidor: o navegador só manda o id da proposta.

const SHOPPING_CATEGORIES = ['Vestuário', 'Calçados', 'Acessórios', 'Eletrônicos', 'Brinquedos', 'Beleza', 'Saúde', 'Casa', 'Alimentação', 'Presentes', 'Esportes', 'Outros'];
const TIP_CATEGORIES = ['Comida', 'Compras', 'Passeios', 'Transporte', 'Hospedagem', 'Outro'];
export const TRAVELER_NAMES = ['Luciane', 'Marcos', 'Giulia', 'Bruno', 'Maria Luiza', 'Anna', 'Nicolas', 'Pedro', 'Isabela', 'Marco'];
const ACTION_TTL_HOURS = 24;

export async function ensureActionsTable(sql) {
  await sql`CREATE TABLE IF NOT EXISTS chat_actions (
    id TEXT PRIMARY KEY,
    device_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    payload JSONB NOT NULL,
    title TEXT NOT NULL,
    lines JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
}

async function propose(sql, deviceId, kind, payload, title, lines) {
  const id = crypto.randomUUID();
  await ensureActionsTable(sql);
  await sql`INSERT INTO chat_actions (id, device_id, kind, payload, title, lines)
    VALUES (${id}, ${deviceId}, ${kind}, ${JSON.stringify(payload)}::jsonb, ${title}, ${JSON.stringify(lines.filter(Boolean))}::jsonb)`;
  // `aviso` é lido só pelo modelo (o cartão do app ignora): evita que ele diga
  // "adicionei/removi" como se já tivesse feito — nada é aplicado antes do toque em Confirmar.
  return {
    pending: true,
    actionId: id,
    title,
    lines: lines.filter(Boolean),
    aviso: 'PROPOSTA preparada, NADA foi aplicado ainda. Diga que PREPAROU e peça para o usuário tocar em Confirmar. Não diga que já adicionou, removeu ou alterou.',
  };
}

// ---- Resolução de nomes -> ids ---------------------------------------------

function normalizeDate(input) {
  const m = String(input || '').match(/(\d{1,2})\s*\/\s*(\d{1,2})/);
  return m ? `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}` : null;
}

async function findDay(sql, input) {
  const date = normalizeDate(input);
  if (!date) return { error: `Data inválida: "${input}". Use o formato dd/mm, ex: 25/12.` };
  const rows = await sql.query('SELECT id, date, weekday, theme FROM days WHERE date = $1', [date]);
  if (!rows[0]) return { error: `Não existe o dia ${date} no roteiro.` };
  return rows[0];
}

async function findActivity(sql, id) {
  const rows = await sql.query(
    `SELECT a.id, a.title, a.time, a.type, a.day_id, a.parent_activity_id, d.date, d.weekday
     FROM activities a JOIN days d ON d.id = a.day_id WHERE a.id = $1`,
    [Number(id)]
  );
  return rows[0] || null;
}

// Lugar/atração por nome: aceita o nome exato (sem diferenciar maiúsculas) ou
// um único resultado parcial; vários candidatos viram erro pra IA perguntar.
async function resolveByName(sql, table, name) {
  const term = String(name || '').trim();
  if (!term) return { match: null };
  const exact = await sql.query(`SELECT id, name FROM ${table} WHERE lower(name) = lower($1) LIMIT 2`, [term]);
  if (exact.length === 1) return { match: exact[0] };
  const like = await sql.query(`SELECT id, name FROM ${table} WHERE name ILIKE $1 ORDER BY name LIMIT 6`, [`%${term}%`]);
  if (like.length === 1) return { match: like[0] };
  if (like.length === 0) return { match: null, notFound: term };
  return { error: `"${term}" bate com vários: ${like.map((r) => r.name).join('; ')}. Pergunte ao usuário qual deles.` };
}

async function resolveLink(sql, place, attraction) {
  const out = { placeId: undefined, attractionId: undefined, notes: [] };
  if (place) {
    const r = await resolveByName(sql, 'places', place);
    if (r.error) return { error: r.error };
    if (r.match) { out.placeId = r.match.id; out.notes.push(`Lugar: ${r.match.name}`); }
    else out.notes.push(`Lugar "${place}" não encontrado: ficará sem vínculo`);
  }
  if (attraction) {
    const r = await resolveByName(sql, 'attractions', attraction);
    if (r.error) return { error: r.error };
    if (r.match) { out.attractionId = r.match.id; out.notes.push(`Atração: ${r.match.name}`); }
    else out.notes.push(`Atração "${attraction}" não encontrada: ficará sem vínculo`);
  }
  return out;
}

const needTraveler = (traveler) =>
  traveler ? null : { error: 'Este aparelho ainda não sabe quem é o usuário. Peça para abrir a aba Compras (ou a tela Mais) e escolher o nome.' };

async function ownItem(sql, itemId, traveler) {
  const rows = await sql.query('SELECT * FROM shopping_items WHERE id = $1', [Number(itemId)]);
  const item = rows[0];
  if (!item) return { error: `Não existe o item #${itemId} na lista de compras.` };
  if (item.traveler !== traveler) return { error: `O item #${itemId} é da lista de ${item.traveler}, não da lista deste usuário.` };
  return { item };
}

const fmtUSD = (v) => `US$ ${Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ---- Ferramentas (só PROPÕEM) ------------------------------------------------

export function buildTools({ tool, z, sql, deviceId, traveler }) {
  const guard = (fn) => async (input) => {
    try {
      return await fn(input);
    } catch (err) {
      console.error('chat tool error:', err?.message);
      return { error: 'Não consegui preparar essa ação agora.' };
    }
  };

  return {
    addActivity: tool({
      description: 'Prepara a CRIAÇÃO de uma atividade no fim de um dia do roteiro. Só propõe; o usuário confirma com um botão.',
      inputSchema: z.object({
        date: z.string().describe('Dia no formato dd/mm, ex: 25/12'),
        title: z.string().describe('Título da atividade'),
        time: z.string().optional().describe('Horário, ex: 12h ou 12h - 13h'),
        subtitle: z.string().optional().describe('Descrição curta'),
        place: z.string().optional().describe('Nome de um lugar JÁ cadastrado para vincular'),
        attraction: z.string().optional().describe('Nome de uma atração JÁ cadastrada para vincular'),
      }),
      execute: guard(async ({ date, title, time, subtitle, place, attraction }) => {
        const day = await findDay(sql, date);
        if (day.error) return day;
        const link = await resolveLink(sql, place, attraction);
        if (link.error) return link;
        return propose(sql, deviceId, 'addActivity',
          { dayId: day.id, time: time || '', title, subtitle: subtitle || '', placeId: link.placeId || null, attractionId: link.attractionId || null },
          'Adicionar atividade',
          [`Dia ${day.date} (${day.weekday})`, `${time || 'sem horário'}: ${title}`, subtitle, ...link.notes]);
      }),
    }),

    updateActivity: tool({
      description: 'Prepara a EDIÇÃO de uma atividade existente (use o id entre [#] do roteiro). Informe só o que muda.',
      inputSchema: z.object({
        activityId: z.number().describe('Id da atividade, o número do [#id] no roteiro'),
        title: z.string().optional(),
        time: z.string().optional(),
        subtitle: z.string().optional(),
        place: z.string().optional().describe('Nome de um lugar JÁ cadastrado para vincular'),
        attraction: z.string().optional().describe('Nome de uma atração JÁ cadastrada para vincular'),
      }),
      execute: guard(async ({ activityId, title, time, subtitle, place, attraction }) => {
        const act = await findActivity(sql, activityId);
        if (!act) return { error: `Não existe a atividade #${activityId}.` };
        const link = await resolveLink(sql, place, attraction);
        if (link.error) return link;
        const changes = {};
        const lines = [`Atividade #${act.id} em ${act.date}: ${act.title}`];
        if (title !== undefined) { changes.title = title; lines.push(`Título: ${act.title} → ${title}`); }
        if (time !== undefined) { changes.time = time; lines.push(`Horário: ${act.time || 'sem horário'} → ${time || 'sem horário'}`); }
        if (subtitle !== undefined) { changes.subtitle = subtitle; lines.push('Descrição atualizada'); }
        if (link.placeId) { changes.placeId = link.placeId; }
        if (link.attractionId) { changes.attractionId = link.attractionId; }
        lines.push(...link.notes);
        if (Object.keys(changes).length === 0) return { error: 'Nenhuma mudança informada.' };
        return propose(sql, deviceId, 'updateActivity', { activityId: act.id, changes }, 'Editar atividade', lines);
      }),
    }),

    moveActivity: tool({
      description: 'Prepara MOVER uma atividade para outro dia e/ou para outra posição do dia. Só atividades de nível principal (não subitens de um card).',
      inputSchema: z.object({
        activityId: z.number().describe('Id da atividade, o número do [#id]'),
        toDate: z.string().optional().describe('Dia de destino, dd/mm (omita para ficar no mesmo dia)'),
        afterActivityId: z.number().optional().describe('Colocar logo DEPOIS desta atividade (id do [#id])'),
        toStart: z.boolean().optional().describe('true para colocar no início do dia'),
      }),
      execute: guard(async ({ activityId, toDate, afterActivityId, toStart }) => {
        const act = await findActivity(sql, activityId);
        if (!act) return { error: `Não existe a atividade #${activityId}.` };
        if (act.parent_activity_id) return { error: 'Subitens de um card não podem ser movidos por aqui.' };
        let day = { id: act.day_id, date: act.date, weekday: act.weekday };
        let after = null;
        if (afterActivityId) {
          after = await findActivity(sql, afterActivityId);
          if (!after || after.parent_activity_id) return { error: `A atividade #${afterActivityId} não existe ou é um subitem.` };
          day = { id: after.day_id, date: after.date, weekday: after.weekday };
        } else if (toDate) {
          const d = await findDay(sql, toDate);
          if (d.error) return d;
          day = d;
        }
        const where = afterActivityId ? `depois de "${after.title}"` : toStart ? 'no início' : 'no fim';
        return propose(sql, deviceId, 'moveActivity',
          { activityId: act.id, dayId: day.id, afterActivityId: afterActivityId || null, toStart: Boolean(toStart) },
          'Mover atividade',
          [`${act.time ? `${act.time}: ` : ''}${act.title}`, `De ${act.date} para ${day.date} (${day.weekday}), ${where}`]);
      }),
    }),

    deleteActivity: tool({
      description: 'Prepara APAGAR uma atividade (ou um card de roteiro com seus subitens). Ação destrutiva; o usuário confirma com um botão.',
      inputSchema: z.object({ activityId: z.number().describe('Id da atividade, o número do [#id]') }),
      execute: guard(async ({ activityId }) => {
        const act = await findActivity(sql, activityId);
        if (!act) return { error: `Não existe a atividade #${activityId}.` };
        const kids = await sql.query('SELECT count(*)::int AS n FROM activities WHERE parent_activity_id = $1', [act.id]);
        const n = kids[0]?.n || 0;
        return propose(sql, deviceId, 'deleteActivity', { activityId: act.id }, 'Remover atividade',
          [`${act.time ? `${act.time}: ` : ''}${act.title}`, `Dia ${act.date} (${act.weekday})`, n ? `Também remove ${n} subitem(ns) do card` : null]);
      }),
    }),

    updateDayTheme: tool({
      description: 'Prepara a mudança do TEMA (título) de um dia do roteiro.',
      inputSchema: z.object({ date: z.string().describe('Dia, dd/mm'), theme: z.string().describe('Novo tema do dia') }),
      execute: guard(async ({ date, theme }) => {
        const day = await findDay(sql, date);
        if (day.error) return day;
        return propose(sql, deviceId, 'updateDayTheme', { dayId: day.id, theme }, 'Mudar tema do dia',
          [`Dia ${day.date} (${day.weekday})`, `${day.theme} → ${theme}`]);
      }),
    }),

    swapDays: tool({
      description: 'Prepara TROCAR todo o conteúdo (tema e atividades) de dois dias entre si.',
      inputSchema: z.object({ dateA: z.string().describe('Primeiro dia, dd/mm'), dateB: z.string().describe('Segundo dia, dd/mm') }),
      execute: guard(async ({ dateA, dateB }) => {
        const a = await findDay(sql, dateA);
        if (a.error) return a;
        const b = await findDay(sql, dateB);
        if (b.error) return b;
        if (a.id === b.id) return { error: 'Os dois dias são o mesmo.' };
        return propose(sql, deviceId, 'swapDays', { dayIdA: a.id, dayIdB: b.id }, 'Trocar dois dias',
          [`${a.date} (${a.theme})`, `⇄ ${b.date} (${b.theme})`]);
      }),
    }),

    addShoppingItem: tool({
      description: 'Prepara ADICIONAR um item na lista de compras do usuário. `price` é o valor UNITÁRIO em dólares.',
      inputSchema: z.object({
        category: z.enum(SHOPPING_CATEGORIES),
        name: z.string(),
        quantity: z.number().int().min(1).max(99).optional(),
        price: z.number().min(0).optional().describe('Valor unitário em US$'),
        brand: z.string().optional(),
        link: z.string().optional(),
        notes: z.string().optional(),
      }),
      execute: guard(async ({ category, name, quantity, price, brand, link, notes }) => {
        const bad = needTraveler(traveler);
        if (bad) return bad;
        const qty = quantity || 1;
        return propose(sql, deviceId, 'addShoppingItem', { traveler, category, name, quantity: qty, price: price ?? null, brand: brand || null, link: link || null, notes: notes || null },
          'Adicionar à lista de compras',
          [`${qty}x ${name}${brand ? ` (${brand})` : ''}`, `Categoria: ${category}`, price != null ? `${fmtUSD(price)} cada${qty > 1 ? `, total ${fmtUSD(price * qty)}` : ''}` : null, `Lista de ${traveler}`]);
      }),
    }),

    updateShoppingItem: tool({
      description: 'Prepara a EDIÇÃO de um item da lista de compras do usuário (id do [#] na lista). Informe só o que muda.',
      inputSchema: z.object({
        itemId: z.number(),
        category: z.enum(SHOPPING_CATEGORIES).optional(),
        name: z.string().optional(),
        quantity: z.number().int().min(1).max(99).optional(),
        price: z.number().min(0).optional().describe('Valor unitário em US$'),
        brand: z.string().optional(),
        link: z.string().optional(),
        notes: z.string().optional(),
      }),
      execute: guard(async ({ itemId, ...changes }) => {
        const bad = needTraveler(traveler);
        if (bad) return bad;
        const own = await ownItem(sql, itemId, traveler);
        if (own.error) return own;
        const clean = Object.fromEntries(Object.entries(changes).filter(([, v]) => v !== undefined));
        if (Object.keys(clean).length === 0) return { error: 'Nenhuma mudança informada.' };
        const lines = [`Item #${own.item.id}: ${own.item.name}`];
        if (clean.name) lines.push(`Nome: ${own.item.name} → ${clean.name}`);
        if (clean.quantity) lines.push(`Quantidade: ${own.item.quantity} → ${clean.quantity}`);
        if (clean.price !== undefined) lines.push(`Valor unitário: ${own.item.price != null ? fmtUSD(own.item.price) : 'sem valor'} → ${fmtUSD(clean.price)}`);
        if (clean.category) lines.push(`Categoria: ${own.item.category} → ${clean.category}`);
        if (clean.brand) lines.push(`Marca: ${clean.brand}`);
        if (clean.link) lines.push('Link atualizado');
        if (clean.notes) lines.push('Observação atualizada');
        return propose(sql, deviceId, 'updateShoppingItem', { itemId: own.item.id, traveler, changes: clean }, 'Editar item de compras', lines);
      }),
    }),

    deleteShoppingItem: tool({
      description: 'Prepara REMOVER um item da lista de compras do usuário.',
      inputSchema: z.object({ itemId: z.number() }),
      execute: guard(async ({ itemId }) => {
        const bad = needTraveler(traveler);
        if (bad) return bad;
        const own = await ownItem(sql, itemId, traveler);
        if (own.error) return own;
        return propose(sql, deviceId, 'deleteShoppingItem', { itemId: own.item.id, traveler }, 'Remover da lista de compras',
          [`${own.item.quantity}x ${own.item.name}`, `Lista de ${traveler}`]);
      }),
    }),

    setShoppingPurchased: tool({
      description: 'Prepara MARCAR ou DESMARCAR um item da lista de compras do usuário como comprado.',
      inputSchema: z.object({ itemId: z.number(), purchased: z.boolean() }),
      execute: guard(async ({ itemId, purchased }) => {
        const bad = needTraveler(traveler);
        if (bad) return bad;
        const own = await ownItem(sql, itemId, traveler);
        if (own.error) return own;
        return propose(sql, deviceId, 'setShoppingPurchased', { itemId: own.item.id, traveler, purchased },
          purchased ? 'Marcar como comprado' : 'Desmarcar como comprado',
          [`${own.item.quantity}x ${own.item.name}`]);
      }),
    }),

    addTip: tool({
      description: 'Prepara PUBLICAR uma dica (recomendação) na aba Dicas. Todos os viajantes recebem uma notificação.',
      inputSchema: z.object({
        description: z.string().describe('Texto da dica'),
        title: z.string().optional(),
        category: z.enum(TIP_CATEGORIES).optional(),
        place: z.string().optional().describe('Nome de um lugar JÁ cadastrado ao qual a dica se refere'),
      }),
      execute: guard(async ({ description, title, category, place }) => {
        const link = await resolveLink(sql, place, null);
        if (link.error) return link;
        return propose(sql, deviceId, 'addTip',
          { title: title || null, description, author: traveler || null, category: category || 'Outro', placeId: link.placeId || null },
          'Publicar dica',
          [title, description.length > 160 ? `${description.slice(0, 159)}…` : description, `Categoria: ${category || 'Outro'}`, traveler ? `Por ${traveler}` : null, ...link.notes, 'Todos recebem uma notificação']);
      }),
    }),
  };
}

// ---- Execução (só depois do toque em "Confirmar") ----------------------------

async function runAction(sql, kind, p) {
  switch (kind) {
    case 'addActivity': {
      const [{ next_order }] = await sql.query(
        'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM activities WHERE day_id = $1 AND parent_activity_id IS NULL', [p.dayId]);
      await sql.query(
        `INSERT INTO activities (day_id, time, title, subtitle, place_id, attraction_id, sort_order, type)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'simple')`,
        [p.dayId, p.time || '', p.title, p.subtitle || '', p.attractionId ? null : p.placeId || null, p.attractionId || null, next_order]);
      return { scope: 'itinerary', message: 'Atividade adicionada ao roteiro.' };
    }
    case 'updateActivity': {
      const c = p.changes;
      const fields = [];
      const values = [];
      let i = 1;
      for (const key of ['time', 'title', 'subtitle']) {
        if (c[key] !== undefined) { fields.push(`${key} = $${i++}`); values.push(c[key]); }
      }
      // Lugar e atração são mutuamente exclusivos (mesma regra de api/activities/[id].js).
      if (c.placeId) { fields.push(`place_id = $${i++}`, `attraction_id = $${i++}`); values.push(c.placeId, null); }
      if (c.attractionId) { fields.push(`attraction_id = $${i++}`, `place_id = $${i++}`); values.push(c.attractionId, null); }
      if (!fields.length) throw new Error('sem campos');
      values.push(p.activityId);
      await sql.query(`UPDATE activities SET ${fields.join(', ')} WHERE id = $${i}`, values);
      return { scope: 'itinerary', message: 'Atividade atualizada.' };
    }
    case 'moveActivity': {
      const act = await findActivity(sql, p.activityId);
      if (!act) throw new Error('atividade não existe mais');
      const siblings = await sql.query(
        'SELECT id FROM activities WHERE day_id = $1 AND parent_activity_id IS NULL AND id <> $2 ORDER BY sort_order, id', [p.dayId, act.id]);
      let index = siblings.length;
      if (p.afterActivityId) {
        const at = siblings.findIndex((s) => s.id === p.afterActivityId);
        if (at >= 0) index = at + 1;
      } else if (p.toStart) {
        index = 0;
      }
      const ordered = [...siblings.slice(0, index).map((s) => s.id), act.id, ...siblings.slice(index).map((s) => s.id)];
      for (let order = 0; order < ordered.length; order++) {
        await sql.query('UPDATE activities SET sort_order = $1, day_id = $2 WHERE id = $3', [order, p.dayId, ordered[order]]);
      }
      // Um card de roteiro leva os subitens junto (mesma regra de api/activities/[id].js).
      await sql.query('UPDATE activities SET day_id = $1 WHERE parent_activity_id = $2', [p.dayId, act.id]);
      return { scope: 'itinerary', message: 'Atividade movida.' };
    }
    case 'deleteActivity':
      await sql.query('DELETE FROM activities WHERE id = $1', [p.activityId]);
      return { scope: 'itinerary', message: 'Atividade removida.' };
    case 'updateDayTheme':
      await sql.query('UPDATE days SET theme = $1 WHERE id = $2', [p.theme, p.dayId]);
      return { scope: 'itinerary', message: 'Tema do dia atualizado.' };
    case 'swapDays': {
      const days = await sql.query('SELECT id, theme FROM days WHERE id = $1 OR id = $2', [p.dayIdA, p.dayIdB]);
      const a = days.find((d) => d.id === p.dayIdA);
      const b = days.find((d) => d.id === p.dayIdB);
      if (!a || !b) throw new Error('dia não existe mais');
      await sql.transaction([
        sql.query('UPDATE days SET theme = $1 WHERE id = $2', [b.theme, p.dayIdA]),
        sql.query('UPDATE days SET theme = $1 WHERE id = $2', [a.theme, p.dayIdB]),
        sql.query('UPDATE activities SET day_id = CASE WHEN day_id = $1 THEN $2 ELSE $1 END WHERE day_id IN ($1, $2)', [p.dayIdA, p.dayIdB]),
      ]);
      return { scope: 'itinerary', message: 'Dias trocados.' };
    }
    case 'addShoppingItem':
      await sql.query(
        `INSERT INTO shopping_items (traveler, category, name, brand, link, price, quantity, notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [p.traveler, p.category, p.name, p.brand, p.link, p.price, p.quantity || 1, p.notes]);
      return { scope: 'shopping', message: 'Item adicionado à lista de compras.' };
    case 'updateShoppingItem': {
      const allowed = ['category', 'name', 'brand', 'link', 'price', 'quantity', 'notes'];
      const fields = [];
      const values = [];
      let i = 1;
      for (const key of allowed) {
        if (p.changes[key] !== undefined) { fields.push(`${key} = $${i++}`); values.push(p.changes[key]); }
      }
      if (!fields.length) throw new Error('sem campos');
      values.push(p.itemId, p.traveler);
      await sql.query(`UPDATE shopping_items SET ${fields.join(', ')} WHERE id = $${i} AND traveler = $${i + 1}`, values);
      return { scope: 'shopping', message: 'Item atualizado.' };
    }
    case 'deleteShoppingItem':
      await sql.query('DELETE FROM shopping_items WHERE id = $1 AND traveler = $2', [p.itemId, p.traveler]);
      return { scope: 'shopping', message: 'Item removido da lista.' };
    case 'setShoppingPurchased':
      await sql.query('UPDATE shopping_items SET purchased = $1 WHERE id = $2 AND traveler = $3', [Boolean(p.purchased), p.itemId, p.traveler]);
      return { scope: 'shopping', message: p.purchased ? 'Marcado como comprado.' : 'Desmarcado.' };
    case 'addTip':
      await sql.query(
        `INSERT INTO place_recommendations (place_id, title, author, description, category) VALUES ($1,$2,$3,$4,$5)`,
        [p.placeId, p.title, p.author, p.description, p.category || 'Outro']);
      // Mesmo aviso que a tela de Dicas dispara ao publicar (api/places/recommendations.js).
      await sendPushToAll({ title: 'Nova dica no Family Trip', body: p.title || p.description || 'Alguém acabou de adicionar uma nova dica.', url: '/dicas' }).catch(() => {});
      return { scope: 'tips', message: 'Dica publicada.' };
    default:
      throw new Error(`ação desconhecida: ${kind}`);
  }
}

// POST /api/itinerary?action=chatConfirm — body: { deviceId, actionId, decision }
// decision: 'confirm' executa a proposta guardada; 'cancel' a descarta.
// Só age numa proposta PENDENTE, do MESMO aparelho e com menos de 24h; o
// "pendente -> executando" é atômico, então tocar duas vezes não executa duas.
export async function handleChatConfirm(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { deviceId, actionId, decision } = req.body || {};
  if (typeof deviceId !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(deviceId) || typeof actionId !== 'string' || actionId.length > 64) {
    return res.status(400).json({ error: 'bad_request' });
  }
  const sql = getSql();
  try {
    await ensureActionsTable(sql);

    if (decision === 'cancel') {
      await sql`UPDATE chat_actions SET status = 'cancelled' WHERE id = ${actionId} AND device_id = ${deviceId} AND status = 'pending'`;
      return res.status(200).json({ status: 'cancelled' });
    }
    if (decision !== 'confirm') return res.status(400).json({ error: 'bad_request' });

    const claimed = await sql`UPDATE chat_actions SET status = 'running'
      WHERE id = ${actionId} AND device_id = ${deviceId} AND status = 'pending'
        AND created_at > now() - make_interval(hours => ${ACTION_TTL_HOURS})
      RETURNING kind, payload`;

    if (!claimed[0]) {
      const current = await sql`SELECT status FROM chat_actions WHERE id = ${actionId} AND device_id = ${deviceId}`;
      const status = current[0]?.status;
      if (status === 'done') return res.status(200).json({ status: 'done', message: 'Já foi aplicado.' });
      if (status === 'cancelled') return res.status(200).json({ status: 'cancelled' });
      return res.status(200).json({ status: 'expired', message: 'Essa proposta expirou. Peça de novo ao assistente.' });
    }

    try {
      const result = await runAction(sql, claimed[0].kind, claimed[0].payload);
      await sql`UPDATE chat_actions SET status = 'done' WHERE id = ${actionId}`;
      return res.status(200).json({ status: 'done', ...result });
    } catch (err) {
      console.error('chat action failed:', claimed[0].kind, err?.message);
      await sql`UPDATE chat_actions SET status = 'failed' WHERE id = ${actionId}`;
      return res.status(200).json({ status: 'failed', message: 'Não consegui aplicar isso agora. Tente de novo.' });
    }
  } catch {
    return res.status(503).json({ error: 'unavailable' });
  }
}
