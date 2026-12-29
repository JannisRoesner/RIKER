// Bereich einer Kategorie: Speisen und Getränke werden verschieden besteuert.
// Danach teilen PDF-Bericht und Abrechnungszettel den Umsatz auf, und SPOCK2
// verteilt damit die Bons auf Küche und Theke.
const { InputError } = require('./orderInput');

const KINDS = ['Speisen', 'Getränke'];
// Kategorien, bei denen noch niemand gewählt hat. Es wird nichts geraten.
const UNASSIGNED = 'Nicht zugeordnet';

function parseKind(value) {
  const kind = KINDS.find(k => k.toLowerCase() === String(value ?? '').trim().toLowerCase());
  if (!kind) throw new InputError(`Bitte einen Bereich angeben: ${KINDS.join(' oder ')}.`);
  return kind;
}

async function initCategoryKinds(db) {
  const cols = await db.all("PRAGMA table_info('categories')");
  if (cols.find(c => c.name === 'kind')) return;
  await db.run('ALTER TABLE categories ADD COLUMN kind TEXT');
  console.log('Migration: added kind column to categories');
}

module.exports = { KINDS, UNASSIGNED, initCategoryKinds, parseKind };
