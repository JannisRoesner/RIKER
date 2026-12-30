import React, { useEffect, useState } from 'react'
import { buttonColor, cartLine, hasChoices, itemButtons, pickTextColor, splitNotes } from './shared'

// Bausteine für Bestellen und Bezahlen. Kasse, Selbstbestellung und Anleitung
// (Tour.jsx) nutzen dieselben, damit die Anleitung immer zur Kasse passt.

// Always-visible touch grid: one tap selects a table (no extra "Tisch wählen" step)
export function InlineTableGrid({ tables, value, onSelect, title = 'Tisch wählen', subtitle = 'Tippe auf einen Tisch, um direkt zu bestellen.' }) {
  const [page, setPage] = useState(0)
  const pageSize = 40
  const totalPages = Math.max(1, Math.ceil(tables.length / pageSize))
  const currentPage = Math.min(page, totalPages - 1)
  const slice = tables.slice(currentPage * pageSize, currentPage * pageSize + pageSize)

  return (
    <div className="panel">
      <h2 style={{ marginBottom: 4 }}>{title}</h2>
      <div className="muted" style={{ marginBottom: 12 }}>{subtitle}</div>
      {tables.length === 0 ? (
        <div className="muted">Keine Tische angelegt.</div>
      ) : (
        <>
          <div className="table-grid">
            {slice.map(t => (
              <button
                key={t.id}
                className={`table-btn ${String(value) === String(t.number) ? 'active' : ''}`}
                onClick={() => onSelect(t.number)}
              >
                <div className="num">{t.number}</div>
              </button>
            ))}
          </div>
          {totalPages > 1 && (
            <div className="pager">
              <button className="btn btn-ghost btn-sm" disabled={currentPage === 0} onClick={() => setPage(p => Math.max(0, p - 1))}>Zurück</button>
              <span className="muted">Seite {currentPage + 1} / {totalPages}</span>
              <button className="btn btn-ghost btn-sm" disabled={currentPage === totalPages - 1} onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))}>Weiter</button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

// Compact header chip showing the active table with a quick "Ändern" action
export function TableHeaderChip({ value, onChange }) {
  return (
    <div className="table-chip">
      <div className="table-chip-info">
        <span className="muted">Aktueller Tisch</span>
        <strong className="table-chip-num">Tisch {value}</strong>
      </div>
      <button className="btn btn-ghost btn-sm" onClick={() => onChange('')}>Ändern</button>
    </div>
  )
}

// Ohne showColors neutral, so auch immer in der Selbstbestellung der Gäste.
// buttonColors: eigene Farben der Bedienung.
// isSplit(item): Artikel mit Auswahl als einzelne Knöpfe statt mit Auswahlfenster.
export function MenuGrid({ menu, onAddItem, showColors = false, buttonColors = {}, isSplit = () => false, optionRequired = false, pulseId }) {
  return (
    <div className="menu-grid">
      {menu.map(cat => (
        <div key={cat.id} className="category">
          <h3>{cat.name}</h3>
          <div
            className="items"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 6,
              width: '100%'
            }}
          >
            {cat.items.flatMap(it => itemButtons(it, isSplit(it), optionRequired).map(b => {
              const color = showColors ? buttonColor(it, b, buttonColors) : null
              const colorStyle = color
                ? { width: '100%', background: color, color: pickTextColor(color), borderColor: 'transparent' }
                : { width: '100%' }
              return (
                <button
                  key={`${it.id}-${b.key}`}
                  className={`item ${it.id === pulseId ? 'pulse' : ''}`}
                  onClick={() => onAddItem(it, b.choice, b)}
                  style={colorStyle}
                >
                  <div>{b.name}</div>
                  <small style={color ? { color: pickTextColor(color), opacity: 0.85 } : undefined}>{b.price}</small>
                </button>
              )
            }))}
          </div>
        </div>
      ))}
    </div>
  )
}

export function Cart({ items, onRemove, onSubmit, onEditNotes, table }) {
  const total = items.reduce((s, it) => s + it.price * it.qty, 0)
  return (
    <div className="panel" style={{minWidth:280}}>
      <h2>Bestellung Tischnr {table}</h2>
      <ul>
        {items.map((it, idx) => (
          <li key={idx}>
            <div style={{flex:1}}>
              {it.qty}× {cartLine(it).name}
              <div className="muted" style={{fontSize:12,marginTop:2}}>{(it.price * it.qty).toFixed(2)}€</div>
              {cartLine(it).notes && <div className="muted" style={{fontSize:12,marginTop:2}}>{cartLine(it).notes}</div>}
            </div>
            <div style={{display:'flex',gap:4}}>
              <button className="btn btn-ghost btn-sm" onClick={() => onEditNotes(idx)} title="Notizen bearbeiten">✏️</button>
              <button className="btn btn-ghost btn-sm" onClick={() => onRemove(idx)}>✕</button>
            </div>
          </li>
        ))}
      </ul>
      <div className="total">Summe: {total.toFixed(2)}€</div>
      <button className="btn btn-primary btn-block" disabled={items.length===0 || !table} onClick={() => onSubmit()}>Bestellung abschicken</button>
    </div>
  )
}

export function EditNotesModal({ item, menu, optionRequired, onCancel, onSave }) {
  // Aus dem aktuellen Menü, falls sich die Optionen seit dem Antippen geändert haben
  const current = menu.flatMap(c => c.items).find(it => it.id === item.id)
  const noteOptions = current?.noteOptions || item.noteOptions || []
  const variants = current?.variants || item.variants || []
  // Bei eigenen Preisen bestimmt genau eine Auswahl den Preis, sonst gehen auch mehrere
  const single = variants.length > 0
  const choices = single ? variants : noteOptions.map(name => ({ name }))
  const isChoice = name => choices.some(c => c.name === name)
  // Hat das Produkt erst seit eben eigene Preise, steht die Auswahl noch in den Notizen
  const inNotes = item.variant ? [] : splitNotes(item.notes).filter(isChoice)
  const [selected, setSelected] = useState(() => single && item.variant ? [item.variant].filter(isChoice) : single ? inNotes.slice(0, 1) : inNotes)
  const [text, setText] = useState(() => splitNotes(item.notes).filter(n => !inNotes.includes(n)).join(', '))
  const [error, setError] = useState('')
  const required = optionRequired && choices.length > 0

  function toggle(name) {
    setSelected(s => s.includes(name) ? s.filter(n => n !== name) : single ? [name] : [...s, name])
    setError('')
  }

  function save() {
    if ((single || required) && !selected.some(isChoice)) {
      setError('Bitte hier zuerst etwas auswählen.')
      return
    }
    const variant = single ? variants.find(v => v.name === selected[0]) : undefined
    const notes = [...(single ? [] : selected), text.trim()].filter(Boolean).join(', ')
    onSave({ notes, variant: variant?.name, price: variant ? variant.price : current?.price ?? item.price })
  }

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h3>{choices.length > 0 ? 'Auswahl' : 'Sonderwünsche'} für {item.name}</h3>
        {choices.length > 0 && (
          <div style={{marginBottom: 16}}>
            <div className={`choices ${error ? 'invalid' : ''}`} role="group" aria-label="Auswahl">
              {choices.map(c => (
                <button key={c.name} type="button" aria-pressed={selected.includes(c.name)}
                  className={selected.includes(c.name) ? 'active' : ''} onClick={() => toggle(c.name)}>
                  <i className={`fa-solid ${selected.includes(c.name) ? 'fa-circle-check' : 'fa-circle'}`} aria-hidden="true" />
                  <span>{c.name}</span>
                  {single && <strong>{c.price.toFixed(2)}€</strong>}
                </button>
              ))}
            </div>
            {error && <p className="form-error" role="alert">{error}</p>}
          </div>
        )}
        <div>
          <label htmlFor="extra-notes">Zusätzliche Notizen (freiwillig)</label>
          <textarea
            id="extra-notes"
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="z.B. ohne Zwiebeln, extra scharf, ohne Eis..."
          />
        </div>
        <div className="actions">
          <button className="btn btn-primary" onClick={save}>Speichern</button>
          <button className="btn btn-ghost" onClick={onCancel}>Abbrechen</button>
        </div>
      </div>
    </div>
  )
}

// Warenkorb samt Auswahlfenster. onAddItem bekommt choice, wenn ein Einzelknopf
// die Auswahl schon festlegt.
export function useCart() {
  const [cart, setCart] = useState([])
  const [editing, setEditing] = useState(null) // { index } oder { newItem }

  function addLine(line) {
    setCart(c => {
      const idx = c.findIndex(it => it.id === line.id && it.variant === line.variant && (it.notes || '') === (line.notes || ''))
      return idx >= 0 ? c.map((it, i) => i === idx ? { ...it, qty: it.qty + 1 } : it) : [...c, line]
    })
  }

  function addItem(item, choice) {
    const line = { id: item.id, name: item.name, price: item.price, qty: 1, notes: '', noteOptions: item.noteOptions || [], variants: item.variants }
    if (!choice && hasChoices(item)) setEditing({ newItem: line })
    else addLine({ ...line, ...choice })
  }

  function saveEdit(change) {
    if (editing.newItem) addLine({ ...editing.newItem, ...change })
    else setCart(c => c.map((it, i) => i === editing.index ? { ...it, ...change } : it))
    setEditing(null)
  }

  return {
    cart,
    addItem,
    clear: () => setCart([]),
    removeItem: idx => setCart(c => c.filter((_, i) => i !== idx)),
    editItem: index => setEditing({ index }),
    editing: editing && (editing.newItem || cart[editing.index]),
    cancelEdit: () => setEditing(null),
    saveEdit
  }
}

// Zeilen für die Bestellung: gleiche Artikel zusammengefasst
export function orderLines(cart) {
  const lines = []
  for (const { id, qty, notes, variant } of cart) {
    const same = lines.find(l => l.id === id && l.variant === variant && (l.notes || '') === (notes || ''))
    if (same) same.qty += qty
    else lines.push({ id, qty, notes, variant })
  }
  return lines
}

// Offene Posten eines Tischs. Neue items setzen die Auswahl zurück.
export function PayPanel({ items, onPay, paying = false }) {
  const [selected, setSelected] = useState(new Set())

  useEffect(() => { setSelected(new Set()) }, [items])

  function toggle(id) {
    setSelected(s => { const c = new Set([...s]); if (c.has(id)) c.delete(id); else c.add(id); return c; })
  }

  const allSelected = items.length > 0 && items.every(it => selected.has(it.id))

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(items.map(it => it.id)))
  }

  const total = items.reduce((sum, it) => selected.has(it.id) ? sum + it.price : sum, 0)

  return (
    <div className="panel">
      <h2>Bezahlen — Tisch bezahlen</h2>
      <div className="pay-head">
        <div></div>
        <div className="muted">Artikel</div>
        <div className="muted align-right">Preis</div>
      </div>
      <ul className="pay-list">
        {items.map(it => (
          <li key={it.id} onClick={() => toggle(it.id)} style={{cursor:'pointer'}}>
            {/* Umschalten übernimmt der Klick auf die Zeile, ein eigener Handler würde doppelt umschalten */}
            <input type="checkbox" checked={selected.has(it.id)} readOnly />
            <div className="pay-desc">
              <div className="line">
                <span className="badge">#{it.order_id}</span>
                <span>1× {it.name}</span>
              </div>
              {it.notes ? <div className="muted" style={{fontSize:12}}>{it.notes}</div> : null}
            </div>
            <div className="pay-price">{it.price.toFixed(2)}€</div>
          </li>
        ))}
      </ul>
      <div className="pay-actions">
        <button className="btn btn-secondary" onClick={toggleAll} disabled={items.length===0 || paying}>{allSelected ? 'Alles abwählen' : 'Alles auswählen'}</button>
        <strong className="pay-total">Summe: {total.toFixed(2)}€</strong>
        <button className="btn btn-primary" onClick={() => onPay([...selected])} disabled={selected.size===0 || paying}>Bezahlen</button>
      </div>
    </div>
  )
}
