import { getSql } from './_db.js';

// Medidas de cada viajante (tela Mais > Medidas). Uma linha por campo
// (traveler + key), com o valor no padrão brasileiro (br) e no americano (us).
// A chave especial "__category" guarda a categoria da pessoa (masculino,
// feminino, infantil) em `br`; "__notes" guarda a observação livre.
// Roda dentro de api/itinerary/index.js (?action=measurements) pra não criar
// uma 13ª function (limite de 12 do plano Hobby).
const KEY_RE = /^[a-zA-Z0-9_]{1,40}$/;
const MAX_VALUE = 500;

const TRAVELER_NAMES = [
  'Luciane', 'Marcos', 'Giulia', 'Bruno', 'Maria Luiza', 'Anna', 'Nicolas', 'Pedro', 'Isabela', 'Marco',
];

let tableReady = false;
async function ensureTable(sql) {
  if (tableReady) return;
  await sql.query(`
    CREATE TABLE IF NOT EXISTS measurements (
      traveler TEXT NOT NULL,
      key TEXT NOT NULL,
      br TEXT NOT NULL DEFAULT '',
      us TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (traveler, key)
    )
  `);
  tableReady = true;
}

function clean(value) {
  return typeof value === 'string' ? value.trim().slice(0, MAX_VALUE) : '';
}

// GET /api/itinerary?action=measurements&traveler=Bruno
//   → { values: { [key]: { br, us } } }
// PUT /api/itinerary?action=measurements — body { traveler, key, br, us }
//   grava (ou apaga, se br e us vierem vazios) um campo de um viajante.
// Observação de cada card da tela: "__notes" (Corpo) e "__notes:<título do card>".
const NOTES_KEY_RE = /^__notes(:[\p{L}\p{N} ]{1,40})?$/u;

export async function handleMeasurements(req, res) {
  const sql = getSql();
  await ensureTable(sql);

  if (req.method === 'GET') {
    const { traveler } = req.query;
    if (!TRAVELER_NAMES.includes(traveler)) {
      return res.status(400).json({ error: 'Viajante inválido' });
    }
    const rows = await sql.query('SELECT key, br, us FROM measurements WHERE traveler = $1', [traveler]);
    const values = {};
    for (const row of rows) values[row.key] = { br: row.br, us: row.us };
    return res.status(200).json({ values });
  }

  if (req.method === 'PUT') {
    const { traveler, key } = req.body || {};
    if (!TRAVELER_NAMES.includes(traveler)) {
      return res.status(400).json({ error: 'Viajante inválido' });
    }
    if (typeof key !== 'string' || !(KEY_RE.test(key) || key === '__category' || NOTES_KEY_RE.test(key))) {
      return res.status(400).json({ error: 'Campo inválido' });
    }
    const br = clean(req.body.br);
    const us = clean(req.body.us);
    if (!br && !us) {
      await sql.query('DELETE FROM measurements WHERE traveler = $1 AND key = $2', [traveler, key]);
    } else {
      await sql.query(
        `INSERT INTO measurements (traveler, key, br, us) VALUES ($1, $2, $3, $4)
         ON CONFLICT (traveler, key) DO UPDATE SET br = EXCLUDED.br, us = EXCLUDED.us, updated_at = NOW()`,
        [traveler, key, br, us],
      );
    }
    return res.status(200).json({ ok: true });
  }

  res.setHeader('Allow', 'GET, PUT');
  return res.status(405).json({ error: 'Method not allowed' });
}
