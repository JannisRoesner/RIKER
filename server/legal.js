// Angaben für Impressum-Link und Datenschutzseite, im Admin-Bereich gepflegt
const security = require('./security');
const { InputError } = require('./orderInput');

const MAX_URL = 500;
const MAX_TEXT = 1000;
const KEYS = {
  imprintUrl: 'legal_imprint_url',
  controller: 'legal_controller',
  hosting: 'legal_hosting',
  retention: 'legal_retention'
};

// Der Link steht öffentlich auf der Anmelde- und Gastseite, deshalb nur http(s)
function parseImprintUrl(value) {
  if (typeof value !== 'string') throw new InputError('Ungültiger Impressum-Link');
  const text = value.trim();
  if (!text) return '';
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/:]+:\d+(\/|$)/.test(text);
  let url;
  try { url = new URL(hasScheme ? text : `https://${text}`); } catch {}
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > MAX_URL) {
    throw new InputError('Der Impressum-Link muss eine gültige Adresse sein, z. B. https://www.example.de/impressum');
  }
  return url.href;
}

function parseText(value) {
  if (typeof value !== 'string') throw new InputError('Ungültiger Text');
  const text = value.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]+/g, ' ').trim();
  if (text.length > MAX_TEXT) throw new InputError(`Text zu lang (höchstens ${MAX_TEXT} Zeichen)`);
  return text;
}

async function getLegal(db) {
  const out = {};
  for (const [field, key] of Object.entries(KEYS)) out[field] = await security.getSetting(db, key) || '';
  return out;
}

// Speichert nur mitgeschickte Felder. Erst alles prüfen, dann schreiben.
async function saveLegal(db, body) {
  const changes = Object.keys(KEYS)
    .filter(field => body[field] !== undefined)
    .map(field => [KEYS[field], field === 'imprintUrl' ? parseImprintUrl(body[field]) : parseText(body[field])]);
  for (const [key, value] of changes) await security.setSetting(db, key, value);
}

module.exports = { getLegal, saveLegal };
