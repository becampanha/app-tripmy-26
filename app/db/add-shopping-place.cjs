// Adiciona o "local de compra" (lugar do app) a cada item de Compras
// (shopping_items.place_id -> places.id). Opcional; se o lugar for apagado o
// item perde só o vínculo. Idempotente. Rodar uma vez: node db/add-shopping-place.cjs

const fs = require('fs');
const path = require('path');
const { neon } = require('@neondatabase/serverless');

const env = fs.readFileSync(path.join(__dirname, '../.env.local'), 'utf-8');
const sql = neon(env.match(/^DATABASE_URL="(.+)"$/m)[1]);

async function main() {
  await sql.query('ALTER TABLE shopping_items ADD COLUMN IF NOT EXISTS place_id TEXT REFERENCES places(id) ON DELETE SET NULL');
  console.log('Migração concluída: shopping_items.place_id pronto.');
}
main().catch((e) => { console.error(e); process.exit(1); });
