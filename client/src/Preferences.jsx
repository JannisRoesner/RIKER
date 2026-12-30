import React, { useEffect, useRef, useState } from 'react'
import { MenuGrid } from './OrderParts'
import { buttonColor, hasChoices, pickTextColor, priceLabel, staffFetch } from './shared'
import { isSplit, mergeOrder, sortMenu } from './profile'

export default function Preferences({ tables, onFixedTable, menu, optionRequired, profile, onChange, onStartTour }) {
  return (
    <div className="prefs">
      <div className="panel">
        <h2>Meine Ansicht</h2>
        <p className="muted prefs-intro">Gilt nur für dich auf diesem Gerät und bleibt gespeichert.</p>
        <button className="btn btn-secondary" onClick={onStartTour}>Anleitung starten</button>
      </div>
      <div className="panel">
        <h3>Thekenmodus</h3>
        <CounterPref tables={tables} value={profile.fixedTable} onChange={onFixedTable} />
      </div>
      <div className="panel">
        <h3>Artikel mit Auswahl</h3>
        <ChoicePref menu={menu} profile={profile} onChange={onChange} />
      </div>
      <div className="panel">
        <h3>Artikelfarben</h3>
        <ColorPref menu={menu} optionRequired={optionRequired} profile={profile} onChange={onChange} />
      </div>
      <div className="panel">
        <h3>Reihenfolge der Artikel</h3>
        <SortPref menu={menu} profile={profile} onChange={onChange} />
      </div>
    </div>
  )
}

function Switch({ checked, onChange, children }) {
  return (
    <label className="switch-row pref-switch">
      <span>{children}</span>
      <span className="switch">
        <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
        <span className="slider" />
      </span>
    </label>
  )
}

// Zur Wahl stehen nur Tische mit Namen, z. B. „Theke“ oder „Theke 2“
function CounterPref({ tables, value, onChange }) {
  const named = tables.map(t => t.number).filter(n => !/^\s*\d/.test(n))
  const counter = named.find(n => /theke/i.test(n)) || named[0]

  if (!value && !counter) return <p className="muted prefs-intro">Dafür muss es einen Tisch mit Namen geben, z. B. „Theke“. Anlegen lässt er sich unter Admin → Tische.</p>
  return (
    <div>
      <Switch checked={!!value} onChange={on => onChange(on ? counter : '')}>
        Dieses Gerät steht fest an der Theke
        <small className="muted">Alle Bestellungen gehen an {value || counter}, andere Tische sind gesperrt.</small>
      </Switch>
      {value && (named.length > 1 || !named.includes(value)) && (
        <label className="counter-select">
          Bestellungen gehen an
          <select value={value} onChange={e => onChange(e.target.value)}>
            {!named.includes(value) && <option value={value}>{value} (gibt es nicht mehr)</option>}
            {named.map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
      )}
    </div>
  )
}

// Zeigt die echten Knöpfe wie beim Bestellen, ein Tipp öffnet die Farbauswahl
export function ColorPref({ menu, optionRequired, profile, onChange, startOpen = false }) {
  const [open, setOpen] = useState(startOpen)
  const [editing, setEditing] = useState(null) // { item, button }
  const { itemColors, buttonColors } = profile
  const split = it => isSplit(profile, it)

  function reset() {
    if (confirm('Alle selbst gewählten Farben entfernen?')) onChange({ buttonColors: {} })
  }

  return (
    <div>
      <Switch checked={itemColors} onChange={on => onChange({ itemColors: on })}>Farbige Knöpfe</Switch>
      {itemColors && !open && <button className="btn btn-secondary" onClick={() => setOpen(true)}>Eigene Farben wählen</button>}
      {itemColors && open && (
        <div className="color-pref">
          <p className="muted hint">Tippe auf einen Knopf, um seine Farbe zu ändern. Hier wird nichts bestellt.</p>
          <MenuGrid menu={sortMenu(menu, profile.itemOrder)} onAddItem={(item, choice, button) => setEditing({ item, button })}
            showColors buttonColors={buttonColors} isSplit={split} optionRequired={optionRequired} />
          {Object.keys(buttonColors).length > 0 && <button className="btn btn-ghost" onClick={reset}>Alle eigenen Farben entfernen</button>}
        </div>
      )}
      {editing && (
        <ColorDialog {...editing} split={split(editing.item)} buttonColors={buttonColors} onClose={() => setEditing(null)}
          onSave={next => { onChange({ buttonColors: next }); setEditing(null) }} />
      )}
    </div>
  )
}

const PALETTE = [
  ['Rot', '#dc2626'], ['Orange', '#f97316'], ['Gelb', '#facc15'], ['Hellgrün', '#a3e635'], ['Grün', '#16a34a'], ['Türkis', '#14b8a6'],
  ['Hellblau', '#38bdf8'], ['Blau', '#2563eb'], ['Lila', '#9333ea'], ['Rosa', '#f9a8d4'], ['Pink', '#db2777'], ['Braun', '#92400e']
]

function ColorDialog({ item, button, split, buttonColors, onClose, onSave }) {
  const [color, setColor] = useState(buttonColors[button.colorKey]) // undefined = Standard, '' = ohne Farbe
  const [forAll, setForAll] = useState(false)

  // Neuer Stand aller Farben. Ein Eintrag für den ganzen Artikel ersetzt die seiner Knöpfe.
  const next = { ...buttonColors }
  if (forAll) for (const key of Object.keys(next)) if (key.split(':')[0] === String(item.id)) delete next[key]
  const target = forAll ? String(item.id) : button.colorKey
  if (color === undefined) delete next[target]
  else next[target] = color
  const shown = buttonColor(item, button, next)
  const isCustom = !!color && !PALETTE.some(([, hex]) => hex === color)

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={`Farbe für ${button.name}`} onClick={e => e.stopPropagation()}>
        <h3>Farbe für {button.name}</h3>
        <div className="item color-sample" style={shown ? { background: shown, color: pickTextColor(shown) } : undefined}>{button.name}</div>
        <div className="color-grid" role="group" aria-label="Farben">
          {PALETTE.map(([name, hex]) => (
            <button key={hex} type="button" className="swatch" aria-label={name} aria-pressed={color === hex} style={{ background: hex, color: pickTextColor(hex) }} onClick={() => setColor(hex)}>
              {color === hex && <i className="fa-solid fa-check" aria-hidden="true" />}
            </button>
          ))}
        </div>
        <div className="color-options">
          <button type="button" className={color === undefined ? 'active' : ''} aria-pressed={color === undefined} onClick={() => setColor(undefined)}>Standard</button>
          <button type="button" className={color === '' ? 'active' : ''} aria-pressed={color === ''} onClick={() => setColor('')}>Ohne Farbe</button>
          <label className={isCustom ? 'active' : ''}>
            Andere …
            <input type="color" aria-label="Andere Farbe" value={shown || '#4f46e5'} onChange={e => setColor(e.target.value)} />
          </label>
        </div>
        {split && <Switch checked={forAll} onChange={setForAll}>Für alle Knöpfe von „{item.name}“</Switch>}
        <div className="actions">
          <button className="btn btn-primary" onClick={() => onSave(next)}>Speichern</button>
          <button className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
        </div>
      </div>
    </div>
  )
}

const CHOICE_MODES = [
  { id: 'dialog', title: 'Auswahlfenster', text: 'Ein Knopf je Artikel, danach wählst du aus.' },
  { id: 'single', title: 'Einzelne Knöpfe', text: 'Für jede Auswahl ein eigener Knopf, ein Tipp genügt.' },
  { id: 'custom', title: 'Je Artikel entscheiden', text: 'Du legst für jeden Artikel fest, was dir lieber ist.' }
]

export function ChoicePref({ menu, profile, onChange }) {
  const items = menu.flatMap(c => c.items).filter(hasChoices)

  function toggleItem(id, single) {
    onChange({ singleItems: single ? [...profile.singleItems, id] : profile.singleItems.filter(i => i !== id) })
  }

  return (
    <div>
      <div className="choices" role="group" aria-label="Artikel mit Auswahl">
        {CHOICE_MODES.map(m => {
          const active = profile.choiceMode === m.id
          return (
            <button key={m.id} type="button" aria-pressed={active} className={active ? 'active' : ''} onClick={() => onChange({ choiceMode: m.id })}>
              <i className={`fa-solid ${active ? 'fa-circle-check' : 'fa-circle'}`} aria-hidden="true" />
              <span><strong>{m.title}</strong><small>{m.text}</small></span>
            </button>
          )
        })}
      </div>
      {profile.choiceMode === 'custom' && (
        <div className="pref-items">
          <div className="muted">Einzelne Knöpfe für:</div>
          {items.length === 0 && <p className="muted">Gerade gibt es keine Artikel mit Auswahl.</p>}
          {items.map(it => (
            <Switch key={it.id} checked={profile.singleItems.includes(it.id)} onChange={on => toggleItem(it.id, on)}>
              {it.name}
              <small className="muted">{(it.variants?.length ? it.variants.map(v => v.name) : it.noteOptions).join(', ')}</small>
            </Switch>
          ))}
        </div>
      )}
      {profile.choiceMode !== 'dialog' && <p className="muted hint">Mehreres zusammen oder eine Notiz? Tippe in der Bestellung auf den Stift.</p>}
    </div>
  )
}

const byName = (a, b) => a.name.localeCompare(b.name, 'de')

// isDefault: legt im Admin-Bereich die Standard-Reihenfolge für alle fest
export function SortPref({ menu, profile, onChange, isDefault = false }) {
  const [message, setMessage] = useState(null) // { text, undo }
  const sorted = sortMenu(menu, profile.itemOrder)

  function apply(itemOrder, text) {
    setMessage({ text, undo: profile.itemOrder })
    onChange({ itemOrder })
  }

  function sortBy(compare, text) {
    apply(mergeOrder(profile.itemOrder, menu.flatMap(c => [...c.items].sort(compare)).map(it => it.id)), text)
  }

  async function sortByPopularity() {
    try {
      const res = await staffFetch('/api/item-popularity')
      if (!res.ok) throw new Error()
      const sold = new Map((await res.json()).map(p => [p.id, p.qty]))
      if (sold.size === 0) { setMessage({ text: 'Es gibt noch keine Bestellungen, nach denen sortiert werden kann.' }); return }
      const qty = it => sold.get(it.id) || 0
      sortBy((a, b) => qty(b) - qty(a) || byName(a, b), 'Nach Häufigkeit sortiert.')
    } catch {
      setMessage({ text: 'Das hat nicht geklappt. Bitte erneut versuchen.' })
    }
  }

  function move(ids) {
    setMessage(null)
    onChange({ itemOrder: mergeOrder(profile.itemOrder, ids) })
  }

  return (
    <div>
      <div className="sort-actions">
        <button className="btn btn-secondary" onClick={sortByPopularity}>Nach Häufigkeit sortieren</button>
        <button className="btn btn-secondary" onClick={() => isDefault ? apply([], 'Alphabetisch sortiert.') : sortBy(byName, 'Alphabetisch sortiert.')}>Alphabetisch sortieren</button>
        {!isDefault && <button className="btn btn-secondary" onClick={() => apply([], 'Standard-Reihenfolge übernommen.')}>Standard-Reihenfolge</button>}
      </div>
      <p className="sort-message" role="status">
        {message?.text}
        {message?.undo && <button className="btn btn-ghost btn-sm" onClick={() => { onChange({ itemOrder: message.undo }); setMessage(null) }}>Rückgängig</button>}
      </p>
      <p className="muted hint">Oder am Griff <i className="fa-solid fa-grip-lines" aria-hidden="true" /> an die gewünschte Stelle ziehen. „Nach Häufigkeit“ zählt die letzten Bestellungen aller Bedienungen.</p>
      {sorted.map(cat => (
        <div key={cat.id} className="sort-category">
          <h4>{cat.name}</h4>
          <DragList items={cat.items} onReorder={move} />
        </div>
      ))}
    </div>
  )
}

// Beim Ziehen ändert sich nur die CSS-Reihenfolge. Würden die Zeilen im Dokument
// wandern, bräche der Browser auf Touch-Geräten das Ziehen ab.
function DragList({ items, onReorder }) {
  const [drag, setDrag] = useState(null) // { id, order }
  const listRef = useRef(null)
  const stopRef = useRef(null)
  const order = drag ? drag.order : items.map(it => it.id)

  useEffect(() => () => stopRef.current?.(), [])

  function start(e, id) {
    if (e.button > 0 || stopRef.current) return
    e.preventDefault()
    const { pointerId } = e
    const scroller = e.currentTarget.closest('.tour-body') || document.scrollingElement
    const before = items.map(it => it.id)
    const startY = e.clientY
    let y = startY
    let next = before
    let frame

    const step = () => {
      // Am Rand weiterscrollen, aber nicht schon beim Antippen einer Zeile am Rand
      if (y < 130 && y < startY) scroller.scrollBy(0, -8)
      else if (y > window.innerHeight - 100 && y > startY) scroller.scrollBy(0, 8)
      const above = [...listRef.current.children].filter(row => {
        const box = row.getBoundingClientRect()
        return Number(row.dataset.id) !== id && box.top + box.height / 2 < y
      }).length
      const others = before.filter(i => i !== id)
      const target = [...others.slice(0, above), id, ...others.slice(above)]
      if (target.join() !== next.join()) { next = target; setDrag({ id, order: next }) }
      frame = requestAnimationFrame(step)
    }
    const onMove = ev => { if (ev.pointerId === pointerId) y = ev.clientY }
    const onEnd = ev => {
      if (ev.pointerId !== pointerId) return
      stopRef.current()
      setDrag(null)
      if (ev.type === 'pointerup' && next.join() !== before.join()) onReorder(next)
    }
    stopRef.current = () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
      stopRef.current = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
    setDrag({ id, order: before })
    frame = requestAnimationFrame(step)
  }

  function onKeyDown(e, id) {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key]
    const ids = items.map(it => it.id)
    const from = ids.indexOf(id)
    if (!step || !ids[from + step]) return
    e.preventDefault()
    ids.splice(from, 1)
    ids.splice(from + step, 0, id)
    onReorder(ids)
  }

  return (
    <div className="drag-list" ref={listRef}>
      {items.map(it => (
        <div key={it.id} data-id={it.id} className={`drag-row ${drag?.id === it.id ? 'dragging' : ''}`} style={{ order: order.indexOf(it.id) }}>
          <span className="drag-name">{it.name}</span>
          <small className="muted">{priceLabel(it)}</small>
          <button type="button" className="drag-handle" aria-label={`${it.name} verschieben, mit Pfeiltasten hoch und runter`}
            onPointerDown={e => start(e, it.id)} onKeyDown={e => onKeyDown(e, it.id)}>
            <i className="fa-solid fa-grip-lines" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )
}
