// Angebotslisten: legen fest, welche Produkte gerade bestellbar sind. Ohne aktive
// Liste sind es alle. Bezahlen, Küche, Berichte und SPOCK2 merken davon nichts,
// denn Produkte und Bestellungen selbst ändern sich nicht.
const { getSetting, setSetting } = require('./security');
const { InputError, cleanName } = require('./orderInput');

// Die Einstellung entsteht beim ersten Start mit diesen Listen. Ist sie da,
// werden gelöschte Vorgaben nicht wieder angelegt. Leer heißt: alle Produkte.
const ACTIVE_KEY = 'active_offer_list';
const DEFAULT_LISTS = ['Kinderfasching', 'Prunksitzung'];

// SQL-Bedingung für items i. Parameter ist die Liste, bei null passt jedes Produkt.
const OFFERED_SQL = 'NOT EXISTS (SELECT 1 FROM offer_list_hidden h WHERE h.item_id = i.id AND h.list_id = ?)';

async function initOfferLists(db) {
  if (await getSetting(db, ACTIVE_KEY) !== null) return;
  for (const name of DEFAULT_LISTS) await db.run('INSERT INTO offer_lists (name) VALUES (?)', name);
  await setSetting(db, ACTIVE_KEY, '');
}

async function activeOfferList(db) {
  const id = Number(await getSetting(db, ACTIVE_KEY));
  return id ? (await db.get('SELECT id, name FROM offer_lists WHERE id = ?', id)) || null : null;
}

async function requireList(db, id) {
  const list = await db.get('SELECT id, name FROM offer_lists WHERE id = ?', Number(id) || 0);
  if (!list) throw new InputError('Diese Angebotsliste gibt es nicht mehr. Bitte die Seite neu laden.');
  return list;
}

async function readOfferLists(db) {
  const lists = await db.all('SELECT id, name FROM offer_lists ORDER BY name COLLATE NOCASE ASC');
  const hidden = await db.all('SELECT list_id, item_id FROM offer_list_hidden');
  const active = await activeOfferList(db);
  return {
    activeId: active ? active.id : null,
    lists: lists.map(l => ({ ...l, hiddenItemIds: hidden.filter(h => h.list_id === l.id).map(h => h.item_id) }))
  };
}

async function parseListName(db, value, ownId = 0) {
  const name = cleanName(value);
  if (!name) throw new InputError('Bitte einen Namen für die Liste eingeben.');
  const others = await db.all('SELECT name FROM offer_lists WHERE id != ?', ownId);
  if ([...others.map(o => o.name), 'Alle Produkte'].some(n => n.toLowerCase() === name.toLowerCase())) {
    throw new InputError(`Die Liste „${name}“ gibt es schon.`);
  }
  return name;
}

function parseIds(value) {
  if (!Array.isArray(value) || !value.every(Number.isSafeInteger)) throw new InputError('Ungültige Auswahl');
  return value;
}

async function createOfferList(tx, body) {
  const name = await parseListName(tx, body.name);
  return (await tx.run('INSERT INTO offer_lists (name) VALUES (?)', name)).lastID;
}

async function updateOfferList(tx, id, { name, hiddenItemIds }) {
  const list = await requireList(tx, id);
  if (name !== undefined) await tx.run('UPDATE offer_lists SET name = ? WHERE id = ?', [await parseListName(tx, name, list.id), list.id]);
  if (hiddenItemIds === undefined) return;
  const ids = parseIds(hiddenItemIds);
  await tx.run('DELETE FROM offer_list_hidden WHERE list_id = ?', list.id);
  // Über items, damit inzwischen gelöschte Produkte nicht stören
  for (const itemId of ids) {
    await tx.run('INSERT OR IGNORE INTO offer_list_hidden (list_id, item_id) SELECT ?, id FROM items WHERE id = ?', [list.id, itemId]);
  }
}

async function deleteOfferList(tx, id) {
  const list = await requireList(tx, id);
  const active = await activeOfferList(tx);
  // Sonst wären mitten im Verkauf plötzlich alle Produkte bestellbar
  if (active && active.id === list.id) throw new InputError(`„${list.name}“ ist gerade aktiv. Bitte zuerst eine andere Liste aktivieren.`);
  await tx.run('DELETE FROM offer_lists WHERE id = ?', list.id);
}

async function activateOfferList(tx, id) {
  if (id === undefined) throw new InputError('id fehlt');
  await setSetting(tx, ACTIVE_KEY, id === null ? '' : String((await requireList(tx, id)).id));
}

// Aus dem Produkt heraus: in welchen Listen es fehlt. Ohne Angabe bleibt alles.
async function setItemHidden(tx, itemId, listIds) {
  if (listIds === undefined) return;
  const ids = parseIds(listIds);
  await tx.run('DELETE FROM offer_list_hidden WHERE item_id = ?', itemId);
  for (const listId of ids) {
    await tx.run('INSERT OR IGNORE INTO offer_list_hidden (list_id, item_id) SELECT l.id, i.id FROM offer_lists l, items i WHERE l.id = ? AND i.id = ?', [listId, itemId]);
  }
}

module.exports = {
  OFFERED_SQL, activateOfferList, activeOfferList, createOfferList, deleteOfferList,
  initOfferLists, readOfferLists, requireList, setItemHidden, updateOfferList
};
