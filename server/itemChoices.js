// Auswahl eines Produkts, z. B. Käse und Lachs. Die Namen stehen mit Komma
// getrennt in items.note_options, eigene Preise als JSON in items.option_prices.
// Hat ein Eintrag einen eigenen Preis, bestimmt genau eine Auswahl den Preis und
// steht in order_items.variant. Sonst gehen auch mehrere, sie stehen in
// order_items.notes. Angezeigt wird die Auswahl immer im Namen, siehe orderedLine.
const { InputError, splitOptions } = require('./orderInput');

// Name einer bestellten Position in Berichten: nur eine Auswahl mit eigenem Preis
// zählt getrennt. Erwartet items i und order_items oi.
const ORDERED_NAME_SQL = "i.name || COALESCE(' ' || oi.variant, '')";

// Name und Notizen einer bestellten Position für Bon, Küche, Bezahlen und SPOCK2.
// Die Auswahl steht immer im Namen („Pommes Ketchup“), nur freier Text bleibt
// Notiz. SPOCK2 druckt beides unverändert.
function orderedLine(name, variant, notes, noteOptions) {
  if (variant) return { name: `${name} ${variant}`, notes };
  const options = splitOptions(noteOptions);
  const parts = splitOptions(notes);
  const chosen = parts.filter(p => options.includes(p));
  if (!chosen.length) return { name, notes };
  return { name: `${name} ${chosen.join(', ')}`, notes: parts.filter(p => !options.includes(p)).join(', ') };
}

function readPrices(item) {
  const prices = item.option_prices ? JSON.parse(item.option_prices) : {};
  return new Map(splitOptions(item.note_options).filter(n => Object.hasOwn(prices, n)).map(n => [n, prices[n]]));
}

// [{ name, price }], leer ohne eigene Preise
function itemVariants(item) {
  const prices = readPrices(item);
  if (prices.size === 0) return [];
  return splitOptions(item.note_options).map(name => ({ name, price: prices.get(name) ?? item.price }));
}

// Prüft { Name: Preis } und liefert den Text für die Datenbank
function pricesToDb(noteOptions, prices) {
  if (!prices || typeof prices !== 'object' || Array.isArray(prices)) throw new InputError('Ungültige Preise');
  const own = splitOptions(noteOptions).filter(n => Object.hasOwn(prices, n));
  for (const name of own) {
    if (typeof prices[name] !== 'number' || !Number.isFinite(prices[name]) || prices[name] < 0) {
      throw new InputError(`Ungültiger Preis für „${name}“`);
    }
  }
  return own.length ? JSON.stringify(Object.fromEntries(own.map(n => [n, prices[n]]))) : null;
}

// Excel-Spalte „Optionen“: „Käse, Lachs=4.50“. Beim Einlesen geht auch 4,50.
function choicesToText(item) {
  const prices = readPrices(item);
  return splitOptions(item.note_options).map(n => prices.has(n) ? `${n}=${prices.get(n).toFixed(2)}` : n).join(', ');
}

function textToChoices(text) {
  const names = [];
  const prices = {};
  for (const part of splitOptions(text.replace(/=\s*(\d+),(\d{1,2})(?=\s*€?\s*(?:,|$))/g, '=$1.$2'))) {
    const at = part.lastIndexOf('=');
    const name = (at < 0 ? part : part.slice(0, at)).trim();
    if (at >= 0) {
      const price = part.slice(at + 1).replace('€', '').trim();
      if (!name || !/^\d+(\.\d+)?$/.test(price)) throw new InputError(`Ungültiger Preis bei der Option „${part}“`);
      prices[name] = Number(price);
    }
    names.push(name);
  }
  const noteOptions = names.join(', ') || null;
  return { noteOptions, optionPrices: pricesToDb(noteOptions, prices) };
}

// Prüft die Auswahl einer Bestellposition und liefert Preis und Anzeige
function resolveChoice(item, variantName, notes, optionRequired) {
  const variants = itemVariants(item);
  if (variants.length === 0) {
    // Kasse oder Gast hatte die Karte noch mit eigenen Preisen offen
    if (variantName) throw new InputError(`„${item.name}“ wurde geändert. Bitte aus der Bestellung entfernen und neu auswählen.`);
    const options = optionRequired ? splitOptions(item.note_options) : [];
    if (options.length && !splitOptions(notes).some(n => options.includes(n))) {
      throw new InputError(`Bitte bei „${item.name}“ eine Option auswählen: ${options.join(', ')}`);
    }
    return { price: item.price, variant: null, line: orderedLine(item.name, null, notes, item.note_options) };
  }
  const names = variants.map(v => v.name).join(', ');
  if (!variantName) throw new InputError(`Bitte bei „${item.name}“ etwas auswählen: ${names}. Fehlt die Auswahl, bitte die Seite neu laden.`);
  const variant = variants.find(v => v.name === variantName);
  if (!variant) throw new InputError(`„${item.name} ${variantName}“ gibt es nicht mehr. Bitte neu auswählen: ${names}`);
  return { price: variant.price, variant: variant.name, line: orderedLine(item.name, variant.name, notes) };
}

module.exports = { ORDERED_NAME_SQL, choicesToText, itemVariants, orderedLine, pricesToDb, readPrices, resolveChoice, textToChoices };
