import { useEffect, useRef, useState } from 'react'
import { hasChoices, staffFetch } from './shared'

// Name und Ansicht der Bedienung auf diesem Gerät. Maßgeblich ist der neuere Stand
// aus Server und lokalem Speicher: Der Server hilft, wenn der Browser seinen
// Speicher geleert hat, der lokale Stand, wenn beim Speichern das Netz fehlte.
const KEY = 'riker-profile'
const DEFAULTS = {
  waiter: '',
  itemColors: true,
  buttonColors: {}, // eigene Knopffarben, siehe buttonColor in shared.js
  fixedTable: '', // Thekenmodus: alle Bestellungen dieses Geräts gehen an diesen Tisch
  choiceMode: 'dialog', // dialog | single | custom (dann zählt singleItems)
  singleItems: [],
  itemOrder: [], // Artikel-IDs, leer = Standard aus dem Admin-Bereich
  tourSeenAt: 0,
  savedAt: 0
}

function readLocal() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY))
    if (stored) return { ...DEFAULTS, ...stored }
    // Bis 0.11 gab es nur diese beiden Einträge
    const waiter = localStorage.getItem('waiter') || ''
    const itemColors = localStorage.getItem('itemColors') !== 'off'
    return { ...DEFAULTS, waiter, itemColors, savedAt: waiter || !itemColors ? 1 : 0 }
  } catch {
    return DEFAULTS
  }
}

function writeLocal(profile) {
  try {
    localStorage.setItem(KEY, JSON.stringify(profile))
    localStorage.removeItem('waiter')
    localStorage.removeItem('itemColors')
  } catch {}
}

export function useProfile(loggedIn) {
  const [profile, setProfile] = useState(readLocal)
  const [profileReady, setProfileReady] = useState(false)
  const current = useRef(profile)
  const sending = useRef(false)
  const changed = useRef(false)

  function apply(next) {
    current.current = next
    setProfile(next)
    writeLocal(next)
  }

  // Nacheinander, damit nie ein älterer Stand den neueren überschreibt. Schlägt es
  // fehl, holt es die nächste Änderung oder der nächste Aufruf nach.
  async function push() {
    changed.current = true
    if (sending.current) return
    sending.current = true
    while (changed.current) {
      changed.current = false
      try {
        await staffFetch('/api/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(current.current) })
      } catch {}
    }
    sending.current = false
  }

  function updateProfile(change) {
    apply({ ...current.current, ...change, savedAt: Date.now() })
    push()
  }

  useEffect(() => {
    if (!loggedIn) return
    staffFetch('/api/profile').then(r => r.ok ? r.json() : Promise.reject()).then(remote => {
      if (remote && remote.savedAt >= current.current.savedAt) apply({ ...DEFAULTS, ...remote })
      else if (current.current.savedAt) { writeLocal(current.current); push() }
    }).catch(() => {}).finally(() => setProfileReady(true))
  }, [loggedIn])

  return { profile, updateProfile, profileReady }
}

export function isSplit(profile, item) {
  if (!hasChoices(item)) return false
  return profile.choiceMode === 'single' || (profile.choiceMode === 'custom' && profile.singleItems.includes(item.id))
}

// Artikel ohne festen Platz, z. B. neue, stehen in der Standard-Reihenfolge am Ende ihrer Kategorie
export function sortMenu(menu, itemOrder) {
  if (itemOrder.length === 0) return menu
  const place = new Map(itemOrder.map((id, i) => [id, i]))
  const placeOf = it => place.get(it.id) ?? Infinity
  return menu.map(c => ({ ...c, items: [...c.items].sort((a, b) => placeOf(a) === placeOf(b) ? 0 : placeOf(a) - placeOf(b)) }))
}

// Neue Reihenfolge für ids. Alle anderen behalten ihren Platz, auch Artikel, die in
// der aktiven Angebotsliste gerade fehlen.
export function mergeOrder(itemOrder, ids) {
  const moving = new Set(ids)
  const next = [...ids]
  return [...itemOrder.map(id => moving.has(id) ? next.shift() : id), ...next]
}
