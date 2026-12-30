import React, { useEffect, useRef, useState } from 'react'
import { hasChoices, priceLabel, staffFetch } from './shared'
import { mergeOrder, sortMenu } from './profile'

export default function Preferences({ menu, profile, onChange, onStartTour }) {
  return (
    <div className="prefs">
      <div className="panel">
        <h2>Meine Ansicht</h2>
        <p className="muted prefs-intro">Gilt nur für dich auf diesem Gerät und bleibt gespeichert.</p>
        <button className="btn btn-secondary" onClick={onStartTour}>Anleitung starten</button>
      </div>
      <div className="panel">
        <h3>Artikelfarben</h3>
        <ColorPref profile={profile} onChange={onChange} />
      </div>
      <div className="panel">
        <h3>Artikel mit Auswahl</h3>
        <ChoicePref menu={menu} profile={profile} onChange={onChange} />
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

export function ColorPref({ profile, onChange }) {
  return <Switch checked={profile.itemColors} onChange={itemColors => onChange({ itemColors })}>Farbige Knöpfe</Switch>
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
