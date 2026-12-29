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

// „ab“, sobald die Auswahl verschieden viel kostet
export function priceLabel(item) {
  const prices = (item.variants || []).map(v => v.price)
  if (!prices.length) return Number(item.price).toFixed(2) + '€'
  const min = Math.min(...prices)
  return (min === Math.max(...prices) ? '' : 'ab ') + min.toFixed(2) + '€'
}
