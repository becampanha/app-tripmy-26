// Lojas e oficinas do Galaxy's Edge (Hollywood Studios), no mesmo padrão de
// add-epcot-extras.cjs. Idempotente. Rodar: node db/add-hollywood-extras.cjs
const fs = require('fs');
const path = require('path');
const { neon } = require('@neondatabase/serverless');

const env = fs.readFileSync(path.join(__dirname, '../.env.local'), 'utf-8');
const get = (k) => env.match(new RegExp(`^${k}="?([^"\\n]+)"?`, 'm'))[1];
const sql = neon(get('DATABASE_URL'));

// [nome, área, tipo, restrição, placeId, índice da foto]
const AREA = "STAR WARS: GALAXY'S EDGE";
const ITEMS = [
  ['For the First Time in Forever: A Frozen Sing-Along Celebration', 'ECHO LAKE', 'Show', 'Sem restrições', 'ChIJSzaIh_1-3YgRc0CPNzOltxY', 2],
  ['The Magic of Disney Animation', 'ANIMATION COURTYARD', 'Extra · Área de animação', 'Sem restrições', 'ChIJ20OjGgJ_3YgRU8ekQE0q5XQ', 1],
  ['Droid Depot (monte seu robô)', AREA, 'Extra · Oficina paga', 'Pago à parte', 'ChIJkdPtzxR_3YgRTbtXRNi7IEg', 1],
  ["Dok-Ondar's Den of Antiquities", AREA, 'Extra · Loja', 'Sem restrições', 'ChIJ6yccCn1_3YgRav4khLocgWk', 1],
  ["Savi's Workshop (monte seu sabre de luz)", AREA, 'Extra · Oficina paga', 'Pago à parte', 'ChIJr0BZ4RF_3YgR1YcaJujiPhE', 1],
];

async function photo(placeId, index) {
  const key = get('GOOGLE_PLACES_API_KEY');
  const details = await (await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'photos' },
  })).json();
  const res = await fetch(`https://places.googleapis.com/v1/${details.photos[index].name}/media?maxWidthPx=800&key=${key}`);
  if (!res.ok) throw new Error(`foto ${placeId}: ${res.status}`);
  const type = res.headers.get('content-type') || 'image/jpeg';
  const { put } = await import('@vercel/blob');
  const blob = await put(`places/${placeId}-${Date.now()}-0.${type.includes('png') ? 'png' : 'jpg'}`, Buffer.from(await res.arrayBuffer()), {
    access: 'public', contentType: type, token: get('BLOB_READ_WRITE_TOKEN'),
  });
  return blob.url;
}

async function main() {
  for (const [name, area, type, restrictions, placeId, index] of ITEMS) {
    const existing = await sql.query('SELECT id FROM attractions WHERE name = $1', [name]);
    if (existing.length) { console.log('Já existe', existing[0].id, name); continue; }
    const [base] = await sql.query(
      `SELECT park_name, park_emoji, park_sort_order, area_sort_order, MAX(sort_order) + 1 AS next
       FROM attractions WHERE park_id = 'hollywood-studios' AND area = $1 GROUP BY 1, 2, 3, 4`, [area]);
    const [row] = await sql.query(
      `INSERT INTO attractions (park_id, park_name, park_emoji, park_sort_order, area, area_sort_order, name, sort_order,
         required, type, restrictions, parent_swap, photo)
       VALUES ('hollywood-studios',$1,$2,$3,$4,$5,$6,$7,false,$8,$9,false,$10) RETURNING id`,
      [base.park_name, base.park_emoji, base.park_sort_order, area, base.area_sort_order, name, base.next, type, restrictions, await photo(placeId, index)]);
    console.log('Inserida', row.id, name);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
