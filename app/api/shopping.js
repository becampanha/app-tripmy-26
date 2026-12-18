import { getSql } from './_db.js';

// Mesma lista de src/data/shoppingCategories.js (não importável aqui — API
// roda fora do bundle do Vite) — barra na origem a categoria inválida que já
// causou um bug real (item gravado com a chave interna "__summary__" da aba
// Resumo em vez de uma categoria de produto, inflando o total geral sem
// aparecer em nenhum card de categoria).
const VALID_CATEGORIES = ['Vestuário', 'Calçados', 'Acessórios', 'Eletrônicos', 'Brinquedos', 'Beleza', 'Saúde', 'Casa', 'Alimentação', 'Presentes', 'Esportes', 'Outros'];

// Abas padrão (iguais a DEFAULT_SHOPPING_TABS no front) e marca interna que
// indica que o viajante já configurou as suas abas.
const DEFAULT_TABS = ['Vestuário', 'Alimentação', 'Outros'];
const TABS_MARKER = '__configured__';

// Quantidade de unidades do item (1 a 99); `price` é o valor unitário.
function parseQuantity(value) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return 1;
  return Math.min(99, Math.max(1, n));
}

// GET    /api/shopping?traveler=... — lista os itens de um viajante
// GET    /api/shopping?action=fetchLinkImage&url=... — extrai a og:image da
//        página de um link, pra pré-visualizar no cadastro/edição de item
//        (ver ShoppingItemModal.jsx) — rodado no servidor porque sites como
//        Amazon/Ralph Lauren bloqueiam essa requisição por CORS se feita
//        direto do navegador.
// POST   /api/shopping — cria um item novo
// PUT    /api/shopping?id=... — edita um item
// PUT    /api/shopping?id=...&action=togglePurchased — body: { purchased }
//        marca/desmarca "comprado", sem precisar reenviar o item inteiro
//        (ver o check no card, ShoppingScreen.jsx)
// DELETE /api/shopping?id=... — remove um item
async function fetchLinkImage(req, res) {
  const { url } = req.query;
  if (!url || typeof url !== 'string') {
    return res.status(400).json({ error: 'Parâmetro "url" é obrigatório' });
  }

  try {
    const response = await fetch(url, {
      headers: {
        // Vários sites (Amazon incluso) recusam ou servem HTML incompleto
        // pra requisições sem User-Agent de navegador.
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!response.ok) {
      return res.status(200).json({ image: null });
    }

    // Só lê os primeiros ~300KB do HTML — as tags og:image/twitter:image
    // quase sempre ficam no <head>, bem no início do documento; páginas de
    // e-commerce podem ter HTML de vários MB, sem necessidade de baixar
    // tudo isso só pra achar uma meta tag.
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let html = '';
    while (html.length < 300_000) {
      const { done, value } = await reader.read();
      if (done) break;
      html += decoder.decode(value, { stream: true });
    }
    reader.cancel().catch(() => {});

    const ogMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    const twitterMatch = html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i);

    const image = ogMatch?.[1] || twitterMatch?.[1] || null;
    return res.status(200).json({ image: image ? image.replace(/&amp;/g, '&') : null });
  } catch (err) {
    // Link fora do ar, timeout, bloqueio do site — não é um erro fatal pro
    // usuário, só significa "essa imagem não está disponível".
    return res.status(200).json({ image: null });
  }
}

// POST /api/shopping?action=scanReceipt — body { image } (data URL JPEG já
// reduzida no navegador). Um modelo com visão lê a nota fiscal e devolve os
// itens (nome, quantidade, preço UNITÁRIO sem imposto, categoria) + total e
// imposto da nota. Não grava nada: o app mostra uma tela de revisão antes.
const RECEIPT_PROMPT = `Você lê fotos de notas fiscais / recibos de lojas dos EUA (Flórida) e extrai os itens comprados.
Responda SOMENTE com um JSON válido, sem texto antes ou depois, neste formato:
{"store": string|null, "items": [{"name": string, "quantity": number, "unitPrice": number, "category": string}], "subtotal": number|null, "tax": number|null, "total": number|null}
Regras:
- "name": nome curto do produto em português do Brasil (traduza do inglês, ex: "Girls cardigan" vira "Cardigan menina"). Sem códigos/SKU.
- "quantity": inteiro (1 se não indicado). "unitPrice": preço de UMA unidade em dólares, SEM imposto (se a linha traz o total da linha e a quantidade, divida). Se houver desconto/cupom no item, use o preço já com desconto.
- "category": exatamente uma de: ${VALID_CATEGORIES.join(', ')}. Roupa infantil ou adulta = Vestuário; tênis/sapato/sandália = Calçados; remédio/vitamina = Saúde; shampoo/maquiagem/perfume = Beleza; comida/doce = Alimentação; toalha/lençol/utensílio = Casa; se não souber, Outros.
- Ignore linhas que não são produtos (subtotal, tax, total, troco, forma de pagamento, pontos de fidelidade).
- "subtotal", "tax" e "total" são os valores impressos na nota (null se não aparecerem).
- Se a imagem não for uma nota fiscal legível, responda {"store": null, "items": [], "subtotal": null, "tax": null, "total": null}.`;

async function scanReceipt(req, res) {
  const { image } = req.body || {};
  if (!image || typeof image !== 'string' || !image.startsWith('data:image/')) {
    return res.status(400).json({ error: 'Campo "image" (data URL de imagem) é obrigatório' });
  }
  const apiKey = (process.env.OPENROUTER_API_KEY || '').trim();
  if (!apiKey) return res.status(500).json({ error: 'OPENROUTER_API_KEY não configurada' });

  try {
    const [{ generateText }, { createOpenRouter }] = await Promise.all([
      import('ai'),
      import('@openrouter/ai-sdk-provider'),
    ]);
    // Modelos com visão em ordem de preferência; o OpenRouter tenta o próximo
    // sozinho se um falhar (máximo de 3 modelos). A conta não tem créditos, então só gratuitos
    // (que oscilam entre 429 e indisponível) — com créditos, colocar um pago
    // (ex: um Gemini/Haiku) primeiro em OCR_MODELS.
    const models = (process.env.OCR_MODELS || 'google/gemma-4-31b-it:free,nvidia/nemotron-3.5-super-vl:free,google/gemma-4-26b-a4b-it:free')
      .split(',').map((m) => m.trim()).filter(Boolean);
    const openrouter = createOpenRouter({ apiKey, extraBody: { models, reasoning: { enabled: false } } });
    const { text } = await generateText({
      model: openrouter.chat(models[0]),
      maxRetries: 4,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: RECEIPT_PROMPT },
          { type: 'file', mediaType: image.slice(5, image.indexOf(';')), data: image.slice(image.indexOf(',') + 1) },
        ],
      }],
      maxOutputTokens: 3000,
      abortSignal: AbortSignal.timeout(50000),
    });

    const json = text.match(/\{[\s\S]*\}/)?.[0];
    const parsed = json ? JSON.parse(json) : null;
    if (!parsed || !Array.isArray(parsed.items)) {
      return res.status(422).json({ error: 'Não consegui ler essa nota. Tente outra foto, com mais luz e a nota inteira.' });
    }
    const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
    const items = parsed.items
      .filter((i) => i && typeof i.name === 'string' && i.name.trim())
      .map((i) => ({
        name: i.name.trim().slice(0, 120),
        quantity: parseQuantity(i.quantity),
        unitPrice: Math.max(0, num(i.unitPrice) ?? 0),
        category: VALID_CATEGORIES.includes(i.category) ? i.category : 'Outros',
      }));
    return res.status(200).json({
      store: typeof parsed.store === 'string' ? parsed.store : null,
      items,
      subtotal: num(parsed.subtotal),
      tax: num(parsed.tax),
      total: num(parsed.total),
    });
  } catch (err) {
    console.error('scanReceipt falhou:', err?.message);
    return res.status(502).json({ error: 'Falha ao ler a nota fiscal. Tente de novo em instantes.' });
  }
}

export default async function handler(req, res) {
  const sql = getSql();

  if (req.method === 'POST' && req.query.action === 'scanReceipt') {
    return scanReceipt(req, res);
  }

  if (req.method === 'GET' && req.query.action === 'fetchLinkImage') {
    return fetchLinkImage(req, res);
  }

  // Abas de categoria ativas de cada viajante (botão "+" da fileira de abas).
  // GET ?action=tabs&traveler=... -> { configured, tabs } — `configured` é
  //     false enquanto o viajante nunca mexeu nas abas (o app usa as padrão).
  // PUT ?action=tabs body { traveler, category, enabled } — liga/desliga uma
  //     aba. Recusa desligar categoria que tem itens (409).
  if (req.query.action === 'tabs') {
    if (req.method === 'GET') {
      const { traveler } = req.query;
      if (!traveler) return res.status(400).json({ error: 'Parâmetro "traveler" é obrigatório' });
      const rows = await sql.query('SELECT category FROM shopping_tabs WHERE traveler = $1', [traveler]);
      const cats = rows.map((r) => r.category);
      const orderRows = await sql.query('SELECT categories FROM shopping_tab_order WHERE traveler = $1', [traveler]);
      return res.status(200).json({
        configured: cats.includes(TABS_MARKER),
        tabs: cats.filter((c) => c !== TABS_MARKER),
        order: orderRows[0]?.categories ?? null,
      });
    }
    if (req.method === 'PUT') {
      const { traveler, category, enabled } = req.body || {};
      if (!traveler || !VALID_CATEGORIES.includes(category)) {
        return res.status(400).json({ error: 'Campos "traveler" e "category" válidos são obrigatórios' });
      }
      if (enabled === false) {
        const used = await sql.query('SELECT 1 FROM shopping_items WHERE traveler = $1 AND category = $2 LIMIT 1', [traveler, category]);
        if (used.length > 0) {
          return res.status(409).json({ error: 'Categoria com itens não pode ser removida' });
        }
      }
      const existing = await sql.query('SELECT category FROM shopping_tabs WHERE traveler = $1', [traveler]);
      if (!existing.some((r) => r.category === TABS_MARKER)) {
        // Primeira configuração: grava as abas padrão + a marca de "configurado".
        for (const c of [...DEFAULT_TABS, TABS_MARKER]) {
          await sql.query('INSERT INTO shopping_tabs (traveler, category) VALUES ($1, $2) ON CONFLICT DO NOTHING', [traveler, c]);
        }
      }
      if (enabled === false) {
        await sql.query('DELETE FROM shopping_tabs WHERE traveler = $1 AND category = $2', [traveler, category]);
      } else {
        await sql.query('INSERT INTO shopping_tabs (traveler, category) VALUES ($1, $2) ON CONFLICT DO NOTHING', [traveler, category]);
      }
      return res.status(200).json({ ok: true });
    }
  }

  // Ordem das categorias (arrastar na gestão de abas).
  // PUT ?action=tabOrder body { traveler, order: [categorias] }
  if (req.query.action === 'tabOrder' && req.method === 'PUT') {
    const { traveler, order } = req.body || {};
    if (!traveler || !Array.isArray(order)) {
      return res.status(400).json({ error: 'Campos "traveler" e "order" (lista) são obrigatórios' });
    }
    const clean = order.filter((c, i) => VALID_CATEGORIES.includes(c) && order.indexOf(c) === i);
    await sql.query(
      `INSERT INTO shopping_tab_order (traveler, categories) VALUES ($1, $2)
       ON CONFLICT (traveler) DO UPDATE SET categories = EXCLUDED.categories`,
      [traveler, clean]
    );
    return res.status(200).json({ ok: true });
  }

  // Saldos em dólar de cada viajante: "compras" (balance) e "alimentação"
  // (food_balance), cada um com seu card no Resumo.
  // GET ?action=balance&traveler=... -> { balance, foodBalance } (null se nunca definido)
  // PUT ?action=balance body { traveler, balance, kind } — kind 'shopping' (padrão)
  //     ou 'food'; balance null apaga aquele saldo.
  if (req.query.action === 'balance') {
    if (req.method === 'GET') {
      const { traveler } = req.query;
      if (!traveler) return res.status(400).json({ error: 'Parâmetro "traveler" é obrigatório' });
      const rows = await sql.query('SELECT balance, food_balance FROM shopping_balances WHERE traveler = $1', [traveler]);
      return res.status(200).json({ balance: rows[0]?.balance ?? null, foodBalance: rows[0]?.food_balance ?? null });
    }
    if (req.method === 'PUT') {
      const { traveler, balance, kind } = req.body || {};
      if (!traveler) return res.status(400).json({ error: 'Campo "traveler" é obrigatório' });
      const column = kind === 'food' ? 'food_balance' : 'balance';
      const value = balance == null || balance === '' ? null : Number(balance);
      await sql.query(
        `INSERT INTO shopping_balances (traveler, ${column}) VALUES ($1, $2)
         ON CONFLICT (traveler) DO UPDATE SET ${column} = EXCLUDED.${column}`,
        [traveler, value]
      );
      await sql.query('DELETE FROM shopping_balances WHERE traveler = $1 AND balance IS NULL AND food_balance IS NULL', [traveler]);
      return res.status(200).json({ ok: true });
    }
  }

  if (req.method === 'GET') {
    const { traveler } = req.query;
    if (!traveler || typeof traveler !== 'string') {
      return res.status(400).json({ error: 'Parâmetro "traveler" é obrigatório' });
    }

    const rows = await sql.query(
      `SELECT s.*, p.name AS place_name, p.tag AS place_tag
       FROM shopping_items s LEFT JOIN places p ON p.id = s.place_id
       WHERE s.traveler = $1 ORDER BY s.created_at DESC`,
      [traveler]
    );

    const items = rows.map((r) => ({
      id: r.id,
      traveler: r.traveler,
      category: r.category,
      name: r.name,
      brand: r.brand,
      link: r.link,
      price: r.price,
      quantity: r.quantity,
      notes: r.notes,
      photo: r.photo,
      linkImage: r.link_image,
      useLinkImage: r.use_link_image,
      purchased: r.purchased,
      placeId: r.place_id,
      placeName: r.place_name,
      placeTag: r.place_tag,
      createdAt: r.created_at,
    }));

    return res.status(200).json(items);
  }

  if (req.method === 'POST') {
    const { traveler, category, name, brand, link, price, quantity, notes, photo, linkImage, useLinkImage, purchased, placeId } = req.body || {};
    if (!traveler || !category || !name) {
      return res.status(400).json({ error: 'Campos "traveler", "category" e "name" são obrigatórios' });
    }
    if (!VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: `"category" inválida: ${category}` });
    }

    const rows = await sql.query(
      `INSERT INTO shopping_items (traveler, category, name, brand, link, price, quantity, notes, photo, link_image, use_link_image, purchased, place_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [traveler, category, name, brand || null, link || null, price ?? null, parseQuantity(quantity), notes || null, photo || null, linkImage || null, Boolean(useLinkImage), Boolean(purchased), placeId || null]
    );

    const r = rows[0];
    return res.status(201).json({
      id: r.id,
      traveler: r.traveler,
      category: r.category,
      name: r.name,
      brand: r.brand,
      link: r.link,
      price: r.price,
      quantity: r.quantity,
      notes: r.notes,
      photo: r.photo,
      linkImage: r.link_image,
      useLinkImage: r.use_link_image,
      purchased: r.purchased,
      placeId: r.place_id,
      createdAt: r.created_at,
    });
  }

  if (req.method === 'PUT') {
    const { id, action } = req.query;
    if (!id) {
      return res.status(400).json({ error: 'Parâmetro "id" é obrigatório' });
    }

    if (action === 'togglePurchased') {
      const { purchased } = req.body || {};
      await sql.query('UPDATE shopping_items SET purchased = $1 WHERE id = $2', [Boolean(purchased), id]);
      return res.status(200).json({ ok: true });
    }

    const { category, name, brand, link, price, quantity, notes, photo, linkImage, useLinkImage, placeId } = req.body || {};
    if (!category || !name) {
      return res.status(400).json({ error: 'Campos "category" e "name" são obrigatórios' });
    }
    if (!VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: `"category" inválida: ${category}` });
    }

    await sql.query(
      'UPDATE shopping_items SET category = $1, name = $2, brand = $3, link = $4, price = $5, quantity = $6, notes = $7, photo = $8, link_image = $9, use_link_image = $10, place_id = $11 WHERE id = $12',
      [category, name, brand || null, link || null, price ?? null, parseQuantity(quantity), notes || null, photo || null, linkImage || null, Boolean(useLinkImage), placeId || null, id]
    );
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'DELETE') {
    const { id } = req.query;
    if (!id) {
      return res.status(400).json({ error: 'Parâmetro "id" é obrigatório' });
    }
    await sql.query('DELETE FROM shopping_items WHERE id = $1', [id]);
    return res.status(200).json({ ok: true });
  }

  res.setHeader('Allow', 'GET, POST, PUT, DELETE');
  return res.status(405).json({ error: 'Method not allowed' });
}
