// Adiciona a imagem própria de cada item do roteiro (activities.photo, URL do
// Blob). Opcional; quando existe, tem prioridade sobre a foto do lugar/atração
// vinculado. Idempotente. Rodar uma vez: node db/add-activity-photo.cjs

const fs = require('fs');
const path = require('path');
const { neon } = require('@neondatabase/serverless');

const env = fs.readFileSync(path.join(__dirname, '../.env.local'), 'utf-8');
const sql = neon(env.match(/^DATABASE_URL="(.+)"$/m)[1]);

async function main() {
  await sql.query('ALTER TABLE activities ADD COLUMN IF NOT EXISTS photo TEXT');
  console.log('Migração concluída: activities.photo pronto.');
}
main().catch((e) => { console.error(e); process.exit(1); });
