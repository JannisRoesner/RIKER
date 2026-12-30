// Name und Ansicht einer Bedienung, je Gerät. Liegt auf dem Server, weil manche
// Browser (Safari) ihren lokalen Speicher nach einigen Tagen ohne Besuch leeren.
// Das Cookie enthält nur eine zufällige Kennung und übersteht auch das Abmelden.
const crypto = require('crypto');
const { InputError, cleanName } = require('./orderInput');

const COOKIE = 'riker_profile';
// Länger lassen Browser ein Cookie nicht zu; jeder Aufruf verlängert es
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 400;
const MAX_IDS = 2000;
const MAX_COLORS = 1000;
const CHOICE_MODES = ['dialog', 'single', 'custom'];

function readId(req) {
  const match = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{22})(?:;|$)`));
  return match ? match[1] : null;
}

function sendCookie(req, res, id) {
  res.cookie(COOKIE, id, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: MAX_AGE_MS });
}

function parseIds(value) {
  if (!Array.isArray(value) || value.length > MAX_IDS || !value.every(Number.isSafeInteger)) throw new InputError('Ungültige Artikelliste');
  return [...new Set(value)];
}

// { "<Artikel>": Farbe, "<Artikel>:<Auswahl>": Farbe }, leer = bewusst ohne Farbe
function parseColors(value) {
  const entries = value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : null;
  if (!entries || entries.length > MAX_COLORS || !entries.every(([key, color]) => /^\d{1,15}(:.{0,200})?$/.test(key) && typeof color === 'string' && /^(#[0-9a-f]{6})?$/i.test(color))) {
    throw new InputError('Ungültige Knopffarben');
  }
  return Object.fromEntries(entries);
}

function parseTime(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new InputError('Ungültiger Zeitpunkt');
  return value;
}

function parseProfile(body) {
  // buttonColors und fixedTable fehlen bei Seiten, die noch von vor dem Update offen sind
  const { waiter, itemColors, buttonColors = {}, fixedTable = '', choiceMode, singleItems, itemOrder, tourSeenAt, savedAt } = body || {};
  if (typeof itemColors !== 'boolean') throw new InputError('itemColors muss true oder false sein');
  if (!CHOICE_MODES.includes(choiceMode)) throw new InputError('Ungültige Einstellung für die Auswahl');
  return {
    waiter: cleanName(waiter),
    itemColors,
    buttonColors: parseColors(buttonColors),
    fixedTable: cleanName(fixedTable),
    choiceMode,
    singleItems: parseIds(singleItems),
    itemOrder: parseIds(itemOrder),
    tourSeenAt: parseTime(tourSeenAt),
    savedAt: parseTime(savedAt)
  };
}

async function initStaffProfiles(db) {
  await db.run('DELETE FROM staff_profiles WHERE used_at < ?', Date.now() - MAX_AGE_MS);
}

// null, solange das Gerät noch nichts gespeichert hat
async function readProfile(db, req, res) {
  const id = readId(req);
  const row = id && await db.get('SELECT data FROM staff_profiles WHERE id = ?', id);
  if (!row) return null;
  await db.run('UPDATE staff_profiles SET used_at = ? WHERE id = ?', [Date.now(), id]);
  sendCookie(req, res, id);
  return JSON.parse(row.data);
}

async function saveProfile(db, req, res) {
  const profile = parseProfile(req.body);
  let id = readId(req);
  const updated = id && (await db.run('UPDATE staff_profiles SET data = ?, used_at = ? WHERE id = ?', [JSON.stringify(profile), Date.now(), id])).changes;
  if (!updated) {
    id = crypto.randomBytes(16).toString('base64url');
    await db.run('INSERT INTO staff_profiles (id, data, used_at) VALUES (?, ?, ?)', [id, JSON.stringify(profile), Date.now()]);
  }
  sendCookie(req, res, id);
  return profile;
}

module.exports = { initStaffProfiles, parseIds, readProfile, saveProfile };
