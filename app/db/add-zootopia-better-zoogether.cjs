// Adiciona a atração "Zootopia: Better Zoogether!" (Animal Kingdom, Discovery
// Island, Tree of Life Theater, estreou em 07/11/2025). Foto vem do Google
// Places (mesmo padrão das demais atrações, no Blob em places/), vídeo é o
// show completo no canal WDW News Today (validado via oEmbed).
// Idempotente. Rodar uma vez: node db/add-zootopia-better-zoogether.cjs

const fs = require('fs');
const path = require('path');
const { neon } = require('@neondatabase/serverless');

const env = fs.readFileSync(path.join(__dirname, '../.env.local'), 'utf-8');
const get = (k) => env.match(new RegExp(`^${k}="?([^"\\n]+)"?`, 'm'))[1];
const sql = neon(get('DATABASE_URL'));

const PLACE_ID = 'ChIJm8a6qY9-3YgRJ2fHuFhjako';
const NAME = 'Zootopia: Better Zoogether!';

async function main() {
  const existing = await sql.query('SELECT id FROM attractions WHERE name = $1', [NAME]);
  if (existing.length) { console.log('Já existe, id', existing[0].id); return; }

  const key = get('GOOGLE_PLACES_API_KEY');
  const details = await (await fetch(`https://places.googleapis.com/v1/places/${PLACE_ID}`, {
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'photos' },
  })).json();
  const ref = details.photos?.[0];
  let photoUrl = null;
  if (ref) {
    const res = await fetch(`https://places.googleapis.com/v1/${ref.name}/media?maxWidthPx=800&key=${key}`, { redirect: 'follow' });
    const type = res.headers.get('content-type') || 'image/jpeg';
    const { put } = await import('@vercel/blob');
    const blob = await put(`places/${PLACE_ID}-${Date.now()}-0.${type.includes('png') ? 'png' : 'jpg'}`, Buffer.from(await res.arrayBuffer()), {
      access: 'public', contentType: type, token: get('BLOB_READ_WRITE_TOKEN'),
    });
    photoUrl = blob.url;
  }

  const [{ next }] = await sql.query(
    "SELECT COALESCE(MAX(sort_order),-1)+1 AS next FROM attractions WHERE park_id='animal-kingdom' AND area='DISCOVERY ISLAND'");
  const [row] = await sql.query(
    `INSERT INTO attractions (park_id, park_name, park_emoji, park_sort_order, area, area_sort_order, name, sort_order,
       required, type, duration, queue_time, best_time, restrictions, parent_swap, intensity, photo, youtube_video_id)
     VALUES ('animal-kingdom','Animal Kingdom','🦒',3,'DISCOVERY ISLAND',1,$1,$2,false,'Show 4D','~9 min',NULL,NULL,
       'Sem restrições',false,'Baixa',$3,'y6P5gJ3OU1M') RETURNING id`,
    [NAME, next, photoUrl]);
  console.log('Inserida, id', row.id, photoUrl);
}
main().catch((e) => { console.error(e); process.exit(1); });
