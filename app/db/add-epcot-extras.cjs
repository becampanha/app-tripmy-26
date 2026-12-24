// Coisas do Epcot que não são atração (lojas, degustação, shows ao vivo, tour),
// na mesma tabela `attractions` pra aparecerem na tela de Atrações e poderem ser
// postas no Roteiro. O tipo começa com "Extra ·" pra diferenciar. Fotos do
// Google Places. Idempotente. Rodar: node db/add-epcot-extras.cjs
const fs = require('fs');
const path = require('path');
const { neon } = require('@neondatabase/serverless');

const env = fs.readFileSync(path.join(__dirname, '../.env.local'), 'utf-8');
const get = (k) => env.match(new RegExp(`^${k}="?([^"\\n]+)"?`, 'm'))[1];
const sql = neon(get('DATABASE_URL'));

// [nome, área, tipo, restrição, placeId, índice da foto]
const ITEMS = [
  ['Club Cool (Coca-Cola: prove sabores do mundo)', 'WORLD CELEBRATION', 'Extra · Degustação grátis', 'Sem restrições', 'ChIJAXG-npF_3YgReyKVUvvMSwY', 0],
  ['Creations Shop (a loja grande do Epcot)', 'WORLD CELEBRATION', 'Extra · Loja', 'Sem restrições', 'ChIJZzw3pMV_3YgRbkc3nsyPe_0', 0],
  ['(Japan) Mitsukoshi Department Store', 'WORLD SHOWCASE', 'Extra · Loja', 'Sem restrições', 'ChIJuV6I8Kh_3YgRnFUKuGnD0bg', 0],
  ['(Japan) Matsuriza, tambores taiko', 'WORLD SHOWCASE', 'Extra · Show ao vivo', 'Sem restrições', 'ChIJ-9Ca6Kh_3YgRuFb_vo7GuQ0', 0],
  ['(Mexico) Mariachi Cobre', 'WORLD SHOWCASE', 'Extra · Show ao vivo', 'Sem restrições', 'ChIJG3Mj8KV_3YgRt_hQ4TtGxDg', 0],
  ['(USA) Voices of Liberty, coral a capela', 'WORLD SHOWCASE', 'Extra · Show ao vivo', 'Sem restrições', 'ChIJ9yUGh6h_3YgRIAoc7kLnXl4', 2],
  ['Behind the Seeds, tour pelas estufas', 'WORLD NATURE', 'Extra · Tour pago', 'Pago à parte', 'ChIJG7mRXK5_3YgRiDKBvUSYy50', 2],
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
       FROM attractions WHERE park_id = 'epcot' AND area = $1 GROUP BY 1, 2, 3, 4`, [area]);
    const [row] = await sql.query(
      `INSERT INTO attractions (park_id, park_name, park_emoji, park_sort_order, area, area_sort_order, name, sort_order,
         required, type, restrictions, parent_swap, photo)
       VALUES ('epcot',$1,$2,$3,$4,$5,$6,$7,false,$8,$9,false,$10) RETURNING id`,
      [base.park_name, base.park_emoji, base.park_sort_order, area, base.area_sort_order, name, base.next, type, restrictions, await photo(placeId, index)]);
    console.log('Inserida', row.id, name);
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
