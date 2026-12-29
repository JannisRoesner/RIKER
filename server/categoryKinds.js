// Bereich einer Kategorie. Danach teilen PDF-Bericht und Abrechnungszettel den
// Umsatz auf, weil Speisen und Getränke verschieden besteuert werden.
const { InputError } = require('./orderInput');

const KINDS = ['Speisen', 'Getränke', 'Sonstiges'];
// Kategorien ohne Bereich. Berichte raten nicht, sondern weisen sie einzeln aus.
const UNASSIGNED = 'Nicht zugeordnet';

function parseKind(value) {
  const kind = KINDS.find(k => k.toLowerCase() === String(value ?? '').trim().toLowerCase());
  if (!kind) throw new InputError(`Bitte einen Bereich angeben: ${KINDS.join(', ')}.`);
  return kind;
}

const DRINKS = /getränk|drink|spiritu|schn[aä]ps|likör|cocktail|kaffee|(^|[^a-zäöüß])(biere?|weine?|sekt|tee)($|[^a-zäöüß])/;
const FOOD = /speise|imbiss|snack|kuchen|küche|(^|[^a-zäöüß])essen($|[^a-zäöüß])/;

// Nur bei eindeutigem Namen, sonst null (z. B. „Kaffee und Kuchen“)
function guessKind(name) {
  const text = String(name).toLowerCase();
  const drinks = DRINKS.test(text);
  if (drinks === FOOD.test(text)) return null;
  return drinks ? 'Getränke' : 'Speisen';
}

async function initCategoryKinds(db) {
  const cols = await db.all("PRAGMA table_info('categories')");
  if (!cols.find(c => c.name === 'kind')) {
    await db.run('ALTER TABLE categories ADD COLUMN kind TEXT');
    console.log('Migration: added kind column to categories');
  }
  for (const c of await db.all('SELECT id, name FROM categories WHERE kind IS NULL')) {
    const kind = guessKind(c.name);
    if (kind) await db.run('UPDATE categories SET kind = ? WHERE id = ?', [kind, c.id]);
  }
}

module.exports = { KINDS, UNASSIGNED, guessKind, initCategoryKinds, parseKind };
