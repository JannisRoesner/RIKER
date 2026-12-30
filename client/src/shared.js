// Choose readable text color (black/white) for a given hex background
export function pickTextColor(hex) {
  if (!hex || typeof hex !== 'string') return '#ffffff'
  const m = hex.replace('#', '')
  if (m.length !== 6 && m.length !== 3) return '#ffffff'
  const full = m.length === 3 ? m.split('').map(c => c + c).join('') : m
  const r = parseInt(full.slice(0, 2), 16)
  const g = parseInt(full.slice(2, 4), 16)
  const b = parseInt(full.slice(4, 6), 16)
  // Relative luminance
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum > 0.6 ? '#0b0f14' : '#ffffff'
}

// Fetch für Bereiche mit Anmeldung. Bei abgelaufener Sitzung erscheint wieder
// die Anmeldung; Tisch und Warenkorb bleiben erhalten.
export async function staffFetch(url, options) {
  const res = await fetch(url, options)
  if (res.status === 401) {
    window.dispatchEvent(new Event('riker-session-expired'))
    throw new Error('Nicht angemeldet')
  }
  return res
}

// Optionen und Notizen stehen in der Bestellung gemeinsam als Text, z. B. „Ketchup, extra scharf“
export function splitNotes(text) {
  return (text || '').split(',').map(s => s.trim()).filter(Boolean)
}

// Anzeige im Warenkorb wie auf dem Bon (orderedLine in server/itemChoices.js):
// Die Auswahl steht im Namen, nur freier Text darunter
export function cartLine({ name, variant, notes, noteOptions = [] }) {
  if (variant) return { name: `${name} ${variant}`, notes }
  const parts = splitNotes(notes)
  const chosen = parts.filter(p => noteOptions.includes(p))
  if (!chosen.length) return { name, notes }
  return { name: `${name} ${chosen.join(', ')}`, notes: parts.filter(p => !noteOptions.includes(p)).join(', ') }
}

// „ab“, sobald die Auswahl verschieden viel kostet
export function priceLabel(item) {
  const prices = (item.variants || []).map(v => v.price)
  if (!prices.length) return Number(item.price).toFixed(2) + '€'
  const min = Math.min(...prices)
  return (min === Math.max(...prices) ? '' : 'ab ') + min.toFixed(2) + '€'
}

export function hasChoices(item) {
  return (item.variants?.length || item.noteOptions?.length || 0) > 0
}

// Knöpfe eines Artikels. split: je Auswahl ein eigener, dazu einer ohne Auswahl,
// falls sie freiwillig ist. choice ist dann schon die fertige Auswahl.
export function itemButtons(item, split, optionRequired) {
  const whole = { key: 'item', colorKey: String(item.id), name: item.name, price: priceLabel(item) }
  if (!split || !hasChoices(item)) return [whole]
  if (item.variants?.length) {
    return item.variants.map(v => ({
      key: v.name, colorKey: `${item.id}:${v.name}`, name: `${item.name} ${v.name}`, price: v.price.toFixed(2) + '€', choice: { variant: v.name, price: v.price }
    }))
  }
  const single = item.noteOptions.map(n => ({ ...whole, key: `option-${n}`, colorKey: `${item.id}:${n}`, name: `${item.name} ${n}`, choice: { notes: n } }))
  return optionRequired ? single : [{ ...whole, colorKey: `${item.id}:`, choice: {} }, ...single]
}

// Eigene Farbe des Knopfs, sonst die eigene des ganzen Artikels, sonst die aus
// dem Admin-Bereich. '' heißt bewusst ohne Farbe.
export function buttonColor(item, button, buttonColors) {
  return buttonColors[button.colorKey] ?? buttonColors[item.id] ?? item.color
}
