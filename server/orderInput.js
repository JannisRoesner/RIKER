// Prüfung eingehender Bestellungen (Kasse und Gäste)

// Gilt pro Position und für die ganze Bestellung. Das Bezahlen listet jedes
// Stück einzeln auf und wäre mit riesigen Mengen nicht mehr benutzbar.
const MAX_QTY = 999;
const MAX_GUEST_QTY = 50;
const MAX_LINES = 100;
const MAX_NOTES = 500;
const MAX_NAME = 100;

class InputError extends Error {}

// Steuerzeichen und Zeilenumbrüche würden auf dem Bon eigene Zeilen oder
// Druckerbefehle ergeben
function cleanText(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' && typeof value !== 'number') throw new InputError('Ungültiger Text');
  return String(value).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim();
}

function cleanName(value) {
  return Array.from(cleanText(value)).slice(0, MAX_NAME).join('');
}

function parseQty(value) {
  if (value === undefined || value === null) return 1;
  const qty = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
    throw new InputError(`Ungültige Menge (erlaubt sind 1 bis ${MAX_QTY})`);
  }
  return qty;
}

function parseItems(items, maxTotal = MAX_QTY) {
  if (items.length > MAX_LINES) throw new InputError(`Zu viele Positionen (höchstens ${MAX_LINES})`);
  const parsed = items.map(it => {
    const id = it && Number(it.id);
    if (!Number.isInteger(id) || id <= 0) throw new InputError('Ungültiger Artikel');
    const notes = cleanText(it.notes);
    if (notes.length > MAX_NOTES) throw new InputError(`Notiz zu lang (höchstens ${MAX_NOTES} Zeichen)`);
    return { id, qty: parseQty(it.qty), notes, variant: cleanText(it.variant) };
  });
  if (parsed.reduce((sum, it) => sum + it.qty, 0) > maxTotal) {
    throw new InputError(`Zu viele Artikel in einer Bestellung (höchstens ${maxTotal})`);
  }
  return parsed;
}

// Optionen und Notizen stehen beide als Text mit Komma dazwischen
function splitOptions(value) {
  return String(value || '').split(',').map(s => s.trim()).filter(Boolean);
}

module.exports = { InputError, MAX_GUEST_QTY, MAX_QTY, cleanName, cleanText, parseItems, splitOptions };
