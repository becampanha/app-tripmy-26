// Adiciona o ícone opcional ao lado do título de cada item do roteiro
// (activities.icon = chave de src/data/activityIcons.js). Idempotente.
// Rodar uma vez: node db/add-activity-icon.cjs

const fs = require('fs');
const path = require('path');
const { neon } = require('@neondatabase/serverless');

const env = fs.readFileSync(path.join(__dirname, '../.env.local'), 'utf-8');
const sql = neon(env.match(/^DATABASE_URL="(.+)"$/m)[1]);

async function main() {
  await sql.query('ALTER TABLE activities ADD COLUMN IF NOT EXISTS icon TEXT');
  console.log('Migração concluída: activities.icon pronto.');
}
main().catch((e) => { console.error(e); process.exit(1); });
