// Adiciona a quantidade de unidades a cada item da lista de Compras
// (shopping_items.quantity). `price` passa a ser o valor UNITÁRIO; o total do
// item é price * quantity (ver shoppingItemTotal em src/data/shoppingCategories.js).
// DEFAULT 1 preserva 100% dos itens já cadastrados, sem backfill necessário.
// Idempotente (IF NOT EXISTS). Rodar uma vez: node db/add-shopping-quantity.cjs

const fs = require('fs');
const path = require('path');
const { neon } = require('@neondatabase/serverless');

const env = fs.readFileSync(path.join(__dirname, '../.env.local'), 'utf-8');
const dbUrlMatch = env.match(/^DATABASE_URL="(.+)"$/m);

const sql = neon(dbUrlMatch[1]);

async function main() {
  await sql.query('ALTER TABLE shopping_items ADD COLUMN IF NOT EXISTS quantity INTEGER NOT NULL DEFAULT 1');
  console.log('Migração concluída: shopping_items.quantity pronto.');
}

main().then(() => process.exit(0)).catch((err) => {
  console.error(err);
  process.exit(1);
});
