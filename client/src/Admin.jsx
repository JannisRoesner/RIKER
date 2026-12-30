import React, { useEffect, useRef, useState } from 'react'
import { LegalPanel } from './Legal'
import { SortPref } from './Preferences'
import { pickTextColor, priceLabel, staffFetch } from './shared'
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip
} from 'recharts'

const SECTIONS = [
  { id: 'overview', label: 'Übersicht', icon: 'fa-chart-line' },
  { id: 'products', label: 'Produkte', icon: 'fa-utensils' },
  { id: 'tables', label: 'Tische', icon: 'fa-table-cells' },
  { id: 'settlement', label: 'Abrechnung', icon: 'fa-file-invoice' },
  { id: 'settings', label: 'Einstellungen', icon: 'fa-gear' }
]

// Schickt JSON und wirft bei Fehlern eine lesbare Meldung
async function send(url, method, body) {
  const res = await staffFetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || 'Das hat nicht geklappt. Bitte erneut versuchen.')
  return data
}

async function download(url, filename) {
  try {
    const res = await staffFetch(url)
    if (!res.ok) throw new Error('Datei konnte nicht erstellt werden')
    const objectUrl = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = objectUrl
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(objectUrl)
  } catch (err) {
    alert('Fehler beim Download: ' + err.message)
  }
}

export default function Admin({ onRefreshMenu, onLogout }) {
  const [section, setSection] = useState('overview')
  const [loggingOut, setLoggingOut] = useState(false)

  async function logout() {
    setLoggingOut(true)
    try {
      await onLogout()
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <div className="admin">
      <aside className="admin-side">
        <div className="admin-title">Admin</div>
        <nav className="admin-nav" aria-label="Admin-Bereiche">
          {SECTIONS.map(s => (
            <button
              key={s.id}
              className={section === s.id ? 'active' : ''}
              aria-current={section === s.id ? 'page' : undefined}
              onClick={() => { setSection(s.id); window.scrollTo(0, 0) }}
            >
              <i className={`fa-solid ${s.icon}`} aria-hidden="true" />
              <span>{s.label}</span>
            </button>
          ))}
        </nav>
        <button className="btn btn-ghost admin-logout" onClick={logout} disabled={loggingOut}>
          <i className="fa-solid fa-right-from-bracket" aria-hidden="true" />
          Abmelden
        </button>
      </aside>
      <div className="admin-content">
        {section === 'overview' && <AdminDashboard />}
        {section === 'products' && <ProductsSection onRefreshMenu={onRefreshMenu} />}
        {section === 'tables' && <TablesSection />}
        {section === 'settlement' && <SettlementSection />}
        {section === 'settings' && <SettingsSection />}
      </div>
    </div>
  )
}

// Eine Aktion mit kurzer Erklärung, damit Knöpfe nicht nebeneinander raten lassen
function ActionRow({ title, text, children }) {
  return (
    <div className="action-row">
      <div>
        <strong>{title}</strong>
        <div className="muted">{text}</div>
      </div>
      <div className="action-row-buttons">{children}</div>
    </div>
  )
}

function ProductsSection({ onRefreshMenu }) {
  const [tab, setTab] = useState('items')
  const [categories, setCategories] = useState([])
  const [items, setItems] = useState(null)
  const [offers, setOffers] = useState(null) // { activeId, lists }
  const [loadError, setLoadError] = useState('')

  useEffect(() => { load() }, [])

  async function load() {
    try {
      const [cats, its, offerLists] = await Promise.all(['categories', 'items', 'offer-lists'].map(path => send('api/admin/' + path, 'GET')))
      setCategories(cats)
      setOffers(offerLists)
      setItems(its)
      setLoadError('')
    } catch {
      setLoadError('Produkte konnten nicht geladen werden. Bitte die Seite neu laden.')
    }
  }

  function changed() {
    onRefreshMenu?.()
    return load()
  }

  const tabs = [['items', 'Produkte'], ['categories', 'Kategorien'], ['order', 'Reihenfolge'], ['offers', 'Angebotslisten'], ['files', 'Import und Export']]

  return (
    <div className="panel">
      <h2>Produkte</h2>
      <div className="segments product-tabs" role="group" aria-label="Bereich wählen">
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? 'active' : ''} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {loadError && <p className="form-error" role="alert">{loadError}</p>}
      {items && categories.some(c => !c.kind) && (
        <div className="warning-box" role="alert">
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
          <div>
            Für Abrechnung und Bon-Druck fehlt noch, ob es Speisen oder Getränke sind: <strong>{categories.filter(c => !c.kind).map(c => c.name).join(', ')}</strong>.{' '}
            {tab === 'categories' ? 'Bitte auf „Bearbeiten“ tippen und wählen.' : <button className="btn btn-ghost btn-sm" onClick={() => setTab('categories')}>Jetzt eintragen</button>}
          </div>
        </div>
      )}
      {items && tab === 'items' && <OptionRequiredSwitch />}
      {items && tab === 'items' && <ItemList items={items} categories={categories} offers={offers} onChanged={changed} />}
      {items && tab === 'categories' && <CategoryList items={items} categories={categories} onChanged={changed} />}
      {items && tab === 'order' && <DefaultOrder items={items} />}
      {items && tab === 'offers' && <OfferLists items={items} offers={offers} onChanged={changed} />}
      {offers && tab === 'files' && <ProductFiles lists={offers.lists} onChanged={changed} />}
    </div>
  )
}

function OptionRequiredSwitch() {
  const [required, setRequired] = useState(null) // null = noch nicht geladen
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    send('api/admin/settings', 'GET').then(s => setRequired(s.optionRequired)).catch(() => setError('Einstellung konnte nicht geladen werden. Bitte die Seite neu laden.'))
  }, [])

  async function toggle(next) {
    setBusy(true)
    setError('')
    try {
      setRequired((await send('api/admin/settings', 'POST', { optionRequired: next })).optionRequired)
    } catch {
      setError('Einstellung konnte nicht gespeichert werden.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="option-required">
      <label className="switch-row">
        <span className="switch">
          <input type="checkbox" checked={!!required} disabled={required === null || busy} onChange={e => toggle(e.target.checked)} />
          <span className="slider" />
        </span>
        <span>Auswahl ist Pflicht</span>
      </label>
      <p className="muted hint">Gilt für alle Produkte mit Auswahl. Soll auch „nichts davon“ möglich sein, lege beim Produkt eine Auswahl wie „ohne“ an. Bei verschiedenen Preisen ist die Auswahl immer Pflicht. Notizen bleiben freiwillig.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  )
}

function groupByCategory(items) {
  // Der Server liefert nach Kategorie sortiert, ohne Kategorie zuletzt
  const groups = []
  for (const it of items) {
    const last = groups[groups.length - 1]
    if (last && last.id === it.category_id) last.items.push(it)
    else groups.push({ id: it.category_id, name: it.category, items: [it] })
  }
  return groups
}

function DefaultOrder({ items }) {
  const [itemOrder, setItemOrder] = useState(null) // null = noch nicht geladen
  const [error, setError] = useState('')
  const saving = useRef(Promise.resolve())

  useEffect(() => {
    send('api/admin/settings', 'GET').then(s => setItemOrder(s.itemOrder)).catch(() => setError('Reihenfolge konnte nicht geladen werden. Bitte die Seite neu laden.'))
  }, [])

  // Nacheinander speichern, damit bei schnellem Ziehen der letzte Stand gilt
  function change({ itemOrder: next }) {
    setItemOrder(next)
    saving.current = saving.current
      .then(() => send('api/admin/settings', 'POST', { itemOrder: next }))
      .then(() => setError(''), () => setError('Reihenfolge konnte nicht gespeichert werden. Bitte erneut versuchen.'))
  }

  return (
    <div className="default-order">
      <p className="muted offer-intro">Gilt für alle Bedienungen und für die Selbstbestellung. Wer unter „Meine Ansicht“ selbst sortiert hat, behält seine Reihenfolge.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      {itemOrder && <SortPref isDefault menu={groupByCategory(items.filter(it => it.category_id))} profile={{ itemOrder }} onChange={change} />}
    </div>
  )
}

function ItemList({ items, categories, offers, onChanged }) {
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(null) // Produkt oder {} für ein neues

  const needle = search.trim().toLowerCase()
  const visible = items.filter(it => !needle || `${it.name} ${it.category || ''}`.toLowerCase().includes(needle))
  const groups = groupByCategory(visible)
  const active = offers.lists.find(l => l.id === offers.activeId)

  return (
    <>
      <div className="list-toolbar">
        <input type="search" placeholder="Produkt suchen" aria-label="Produkt suchen" value={search} onChange={e => setSearch(e.target.value)} />
        <button className="btn btn-primary" onClick={() => setEditing({})}>Neues Produkt</button>
      </div>
      {items.length === 0 && <p className="muted">Noch keine Produkte. Lege eines an oder lade unter „Import und Export“ eine Preisliste hoch.</p>}
      {items.length > 0 && visible.length === 0 && <p className="muted">Kein Produkt passt zu „{search}“.</p>}
      {groups.map(g => (
        <section key={g.id ?? 'none'} className="product-group">
          <h3>{g.name || 'Ohne Kategorie'}</h3>
          {!g.name && <p className="form-error">Diese Produkte erscheinen nicht beim Bestellen, bis sie eine Kategorie haben.</p>}
          {g.items.map(it => (
            <button key={it.id} className="product-row" onClick={() => setEditing(it)} aria-label={`${it.name} bearbeiten`}>
              <span className="color-swatch" style={{ background: it.color || 'transparent', borderStyle: it.color ? 'solid' : 'dashed' }} />
              <span className="product-name">
                {it.name}
                {it.note_options && <small className="muted">{optionNames(it).map(n => it.option_prices[n] === undefined ? n : `${n} ${it.option_prices[n].toFixed(2)}€`).join(', ')}</small>}
                {active?.hiddenItemIds.includes(it.id) && <small className="not-offered">Gerade nicht im Angebot („{active.name}“)</small>}
              </span>
              <span className="product-price">{priceLabel(it)}</span>
              <i className="fa-solid fa-pen muted" aria-hidden="true" />
            </button>
          ))}
        </section>
      ))}
      {editing && (
        <ItemDialog
          item={editing}
          categories={categories}
          lists={offers.lists}
          onClose={() => setEditing(null)}
          onSaved={async () => { await onChanged(); setEditing(null) }}
        />
      )}
    </>
  )
}

function optionNames(item) {
  return (item.note_options || '').split(',').map(o => o.trim()).filter(Boolean)
}

function ItemDialog({ item, categories, lists, onClose, onSaved }) {
  const isNew = !item.id
  const [form, setForm] = useState({
    name: item.name || '',
    category_id: item.category_id ? String(item.category_id) : '',
    price: isNew ? '' : Number(item.price).toFixed(2).replace('.', ','),
    color: item.color || ''
  })
  const [hiddenInLists, setHiddenInLists] = useState(() => lists.filter(l => l.hiddenItemIds.includes(item.id)).map(l => l.id))
  const money = n => Number(n).toFixed(2).replace('.', ',')
  const parsePrice = text => Number(text.replace('€', '').replace(',', '.').trim() || NaN)
  const [choices, setChoices] = useState(() => optionNames(item).map(name => {
    const own = item.option_prices[name]
    return { name, price: own === undefined ? '' : money(own) }
  }))
  const [choiceError, setChoiceError] = useState(null) // { row, field, text }
  const priced = choices.some(c => c.price.trim())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function setChoice(row, change) {
    setChoices(cs => cs.map((c, i) => i === row ? { ...c, ...change } : c))
    setChoiceError(null)
  }

  // Leere Zeilen zählen nicht. Liefert null, wenn etwas nicht stimmt.
  function checkChoices() {
    const used = choices.map((c, row) => ({ row, name: c.name.trim(), price: c.price.trim() })).filter(c => c.name || c.price)
    const fail = (row, field, text) => { setChoiceError({ row, field, text }); return null }
    for (const c of used) {
      if (!c.name) return fail(c.row, 'name', 'Bitte einen Namen eintippen, z. B. Käse.')
      if (c.name.includes(',')) return fail(c.row, 'name', 'Bitte ohne Komma. Für jede Auswahl eine eigene Zeile anlegen.')
      if (c.price && !(parsePrice(c.price) >= 0)) return fail(c.row, 'price', `Bitte einen gültigen Preis für „${c.name}“ eintippen, z. B. 3,50, oder das Feld leer lassen.`)
      if (used.some(o => o.row < c.row && o.name.toLowerCase() === c.name.toLowerCase())) return fail(c.row, 'name', `„${c.name}“ gibt es schon.`)
    }
    return used.map(c => ({ name: c.name, price: c.price ? parsePrice(c.price) : null }))
  }

  const set = (field) => (e) => setForm(f => ({ ...f, [field]: e.target.value }))

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
      await onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  function save(e) {
    e.preventDefault()
    const name = form.name.trim()
    if (!name) return setError('Bitte einen Namen eingeben.')
    const newChoices = checkChoices()
    if (!newChoices) return
    const price = parsePrice(form.price)
    if (!Number.isFinite(price)) return setError('Bitte einen gültigen Preis eingeben, z. B. 3,50.')
    run(() => send(isNew ? 'api/admin/items' : 'api/admin/items/' + item.id, isNew ? 'POST' : 'PUT', {
      name,
      price,
      note_options: newChoices.map(c => c.name).join(', ') || null,
      option_prices: Object.fromEntries(newChoices.filter(c => c.price !== null).map(c => [c.name, c.price])),
      category_id: form.category_id ? Number(form.category_id) : null,
      available: isNew || item.available ? 1 : 0,
      color: form.color || null,
      hiddenInLists
    }))
  }

  function remove() {
    if (!confirm(`„${item.name}“ löschen?`)) return
    run(async () => {
      const res = await staffFetch('api/admin/items/' + item.id, { method: 'DELETE' })
      if (res.status === 409) throw new Error('Das Produkt wurde schon bestellt und lässt sich erst löschen, wenn die Kasse auf Null gesetzt ist.')
      if (!res.ok) throw new Error('Löschen fehlgeschlagen')
    })
  }

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="item-dialog-title">
        <h3 id="item-dialog-title">{isNew ? 'Neues Produkt' : 'Produkt bearbeiten'}</h3>
        <form className="stack-form" onSubmit={save}>
          <label htmlFor="item-name">Name</label>
          <input id="item-name" value={form.name} onChange={set('name')} autoFocus={isNew} />
          <label htmlFor="item-category">Kategorie</label>
          <select id="item-category" value={form.category_id} onChange={set('category_id')}>
            <option value="">Keine Kategorie</option>
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {!form.category_id && <small className="muted">Ohne Kategorie erscheint das Produkt nicht beim Bestellen.</small>}
          <label htmlFor="item-price">Preis in Euro</label>
          <input id="item-price" inputMode="decimal" placeholder="3,50" value={form.price} onChange={set('price')} />
          <div id="choices-label" className="field-label">Auswahl</div>
          <div className="choice-editor" role="group" aria-labelledby="choices-label">
            {choices.length > 0 && <div className="choice-row choice-head muted"><span>Name</span><span>Eigener Preis</span></div>}
            {choices.map((c, row) => (
              <React.Fragment key={row}>
                <div className="choice-row">
                  <input aria-label={`Auswahl ${row + 1}: Name`} placeholder={['z. B. Käse', 'z. B. Lachs'][row] || 'Name'} value={c.name} autoFocus={!c.name && row === choices.length - 1}
                    aria-invalid={choiceError?.row === row && choiceError.field === 'name'} onChange={e => setChoice(row, { name: e.target.value })} />
                  <input aria-label={`Auswahl ${row + 1}: eigener Preis, freiwillig`} className="choice-price" inputMode="decimal" placeholder={form.price || 'leer'} value={c.price}
                    aria-invalid={choiceError?.row === row && choiceError.field === 'price'} onChange={e => setChoice(row, { price: e.target.value })} />
                  <button type="button" className="btn btn-ghost" aria-label={`${c.name || `Auswahl ${row + 1}`} entfernen`}
                    onClick={() => { setChoices(cs => cs.filter((_, i) => i !== row)); setChoiceError(null) }}>
                    <i className="fa-solid fa-trash" aria-hidden="true" />
                  </button>
                </div>
                {choiceError?.row === row && <p className="form-error" role="alert">{choiceError.text}</p>}
              </React.Fragment>
            ))}
            <button type="button" className="btn btn-secondary" onClick={() => setChoices(cs => [...cs, { name: '', price: '' }])}>
              <i className="fa-solid fa-plus" aria-hidden="true" /> Auswahl hinzufügen
            </button>
            <small className="muted">
              {choices.length === 0 && 'Zum Beispiel Käse und Lachs oder Ketchup und Mayo.'}
              {choices.length > 0 && !priced && 'Alles kostet gleich viel. Beim Bestellen kann man auch mehrere antippen. Für verschiedene Preise rechts einen eigenen Preis eintragen.'}
              {priced && `Beim Bestellen wählt man genau eine.${choices.some(c => c.name.trim() && !c.price.trim()) ? ` Ohne eigenen Preis gilt der Produktpreis${form.price.trim() ? ` von ${form.price.trim()} €` : ''}.` : ''}`}
            </small>
          </div>
          <label htmlFor="item-color">Farbe des Knopfs</label>
          <div className="color-row">
            <span className="color-pick">
              <input id="item-color" type="color" value={form.color || '#1f2937'} onChange={set('color')} />
            </span>
            <span className="color-preview" style={form.color ? { background: form.color, color: pickTextColor(form.color) } : undefined}>
              {form.name || 'Vorschau'}
            </span>
            {form.color && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setForm(f => ({ ...f, color: '' }))}>Entfernen</button>}
          </div>
          {lists.length > 0 && (
            <fieldset className="check-group">
              <legend>In diesen Angebotslisten</legend>
              {lists.map(l => (
                <CheckRow key={l.id} checked={!hiddenInLists.includes(l.id)} onChange={on => setHiddenInLists(ids => on ? ids.filter(id => id !== l.id) : [...ids, l.id])}>{l.name}</CheckRow>
              ))}
            </fieldset>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Moment…' : 'Speichern'}</button>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Abbrechen</button>
            {!isNew && <button type="button" className="btn btn-danger-ghost push-right" onClick={remove} disabled={busy}>Löschen</button>}
          </div>
        </form>
      </div>
    </div>
  )
}

// Eingabe mit Knopf. Der Knopf bleibt immer antippbar: Fehlt noch etwas, steht
// der Grund direkt am Feld, statt dass der Knopf nur gesperrt aussieht.
// onSubmit liefert die Erfolgsmeldung oder wirft einen Fehler.
function EntryForm({ id, label, button, emptyMessage, clean = v => v, onSubmit, ...inputProps }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef(null)

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setError('')
    setDone('')
    setBusy(true)
    try {
      if (!value.trim()) throw new Error(emptyMessage)
      setDone(await onSubmit(value.trim()) || '')
      setValue('')
    } catch (err) {
      setError(err.message)
      input.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="entry-form" onSubmit={submit} noValidate>
      <label htmlFor={id}>{label}</label>
      <div className="list-toolbar">
        <input
          {...inputProps}
          id={id}
          ref={input}
          value={value}
          aria-invalid={!!error}
          aria-describedby={`${id}-message`}
          onChange={e => { setValue(clean(e.target.value)); setError(''); setDone('') }}
        />
        <button type="submit" className="btn btn-primary">{button}</button>
      </div>
      <p id={`${id}-message`} className={error ? 'form-error' : 'form-done'} role="status">{error || done}</p>
    </form>
  )
}

const KINDS = ['Speisen', 'Getränke']

function KindPicker({ label, value, onChange }) {
  return (
    <div className="segments kind-picker" role="group" aria-label={label}>
      {KINDS.map(kind => (
        <button key={kind} type="button" className={value === kind ? 'active' : ''} aria-pressed={value === kind} onClick={() => onChange(kind)}>{kind}</button>
      ))}
    </div>
  )
}

// Fragt nach dem Update einmal alle Kategorien ab, bei denen noch nicht steht,
// ob es Speisen oder Getränke sind. Erscheint wieder, solange welche fehlen.
export function CategoryKindsSetup({ onSaved }) {
  const [missing, setMissing] = useState([])
  const [chosen, setChosen] = useState({}) // id -> Bereich
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    send('api/admin/categories', 'GET').then(cats => setMissing(cats.filter(c => !c.kind))).catch(() => {})
  }, [])

  if (missing.length === 0) return null

  async function save() {
    const open = missing.filter(c => !chosen[c.id])
    if (open.length) return setError(`Bitte noch wählen: ${open.map(c => c.name).join(', ')}.`)
    setBusy(true)
    setError('')
    try {
      for (const c of missing) await send('api/admin/categories/' + c.id, 'PUT', { kind: chosen[c.id] })
      setMissing([])
      onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-label="Speisen oder Getränke?">
        <h3>Speisen oder Getränke?</h3>
        <p className="muted">Bitte wähle für jede Kategorie, was sie ist. Danach richten sich die Abrechnung für die Steuer und welcher Drucker den Bon bekommt.</p>
        {missing.map(c => (
          <div key={c.id} className="kind-row">
            <span>{c.name}</span>
            <KindPicker label={c.name} value={chosen[c.id]} onChange={kind => { setChosen(ch => ({ ...ch, [c.id]: kind })); setError('') }} />
          </div>
        ))}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="actions">
          <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Moment…' : 'Speichern'}</button>
          <button className="btn btn-ghost" onClick={() => setMissing([])} disabled={busy}>Später</button>
        </div>
      </div>
    </div>
  )
}

function CategoryList({ items, categories, onChanged }) {
  const [editing, setEditing] = useState(null) // Kategorie oder {} für eine neue

  return (
    <>
      <div className="list-toolbar">
        <button className="btn btn-primary" onClick={() => setEditing({})}>Neue Kategorie</button>
      </div>
      {categories.length === 0 && <p className="muted">Noch keine Kategorien.</p>}
      <ul>
        {categories.map(c => (
          <li key={c.id} className="category-row">
            <div>
              {c.name}
              <small className="muted">{productCount(items.filter(it => it.category_id === c.id).length)}</small>
            </div>
            <span className={c.kind ? 'muted' : 'kind-missing'}>{c.kind || 'Noch nicht gewählt'}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setEditing(c)} aria-label={`${c.name} bearbeiten`}>Bearbeiten</button>
          </li>
        ))}
      </ul>
      {editing && (
        <CategoryDialog
          category={editing}
          categories={categories}
          count={items.filter(it => it.category_id === editing.id).length}
          onClose={() => setEditing(null)}
          onSaved={async () => { await onChanged(); setEditing(null) }}
        />
      )}
    </>
  )
}

function CategoryDialog({ category, categories, count, onClose, onSaved }) {
  const isNew = !category.id
  const [name, setName] = useState(category.name || '')
  const [kind, setKind] = useState(category.kind || '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
      await onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  function save(e) {
    e.preventDefault()
    const newName = name.trim()
    if (!newName) return setError('Bitte einen Namen eingeben.')
    if (categories.some(c => c.id !== category.id && c.name.toLowerCase() === newName.toLowerCase())) return setError(`Die Kategorie „${newName}“ gibt es schon.`)
    if (!kind) return setError('Bitte „Speisen“ oder „Getränke“ antippen.')
    run(() => send('api/admin/categories' + (isNew ? '' : '/' + category.id), isNew ? 'POST' : 'PUT', { name: newName, kind }))
  }

  function remove() {
    if (count > 0) return setError(`„${category.name}“ enthält noch ${productCount(count)}. Verschiebe oder lösche sie zuerst.`)
    if (confirm(`Kategorie „${category.name}“ löschen?`)) run(() => send('api/admin/categories/' + category.id, 'DELETE'))
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={isNew ? 'Neue Kategorie' : 'Kategorie bearbeiten'} onClick={e => e.stopPropagation()}>
        <h3>{isNew ? 'Neue Kategorie' : 'Kategorie bearbeiten'}</h3>
        <form className="stack-form" onSubmit={save} noValidate>
          <label htmlFor="category-name">Name</label>
          <input id="category-name" placeholder="z. B. Spirituosen" autoComplete="off" value={name} onChange={e => { setName(e.target.value); setError('') }} autoFocus={isNew} />
          <div className="field-label">Speisen oder Getränke?</div>
          <KindPicker label="Speisen oder Getränke?" value={kind} onChange={value => { setKind(value); setError('') }} />
          <small className="muted">Danach richten sich die Abrechnung für die Steuer, auch für schon Verkauftes, und welcher Drucker den Bon bekommt.</small>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Moment…' : 'Speichern'}</button>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Abbrechen</button>
            {!isNew && <button type="button" className="btn btn-danger-ghost push-right" onClick={remove} disabled={busy}>Löschen</button>}
          </div>
        </form>
      </div>
    </div>
  )
}

function CheckRow({ checked, onChange, children }) {
  return (
    <label className="check-row">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  )
}

const productCount = n => n === 1 ? '1 Produkt' : `${n} Produkte`

function OfferLists({ items, offers, onChanged }) {
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function activate(id) {
    setBusy(true)
    setError('')
    try {
      await send('api/admin/offer-lists/active', 'POST', { id })
      await onChanged()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function add(name) {
    await send('api/admin/offer-lists', 'POST', { name })
    await onChanged()
    return `Liste „${name}“ hinzugefügt. Sie enthält noch alle Produkte, unter „Bearbeiten“ kannst du welche abwählen.`
  }

  const rows = [{ id: null, name: 'Alle Produkte', hiddenItemIds: [] }, ...offers.lists]

  return (
    <>
      <p className="muted offer-intro">Die aktive Liste bestimmt, was beim Bestellen erscheint. Offene Bestellungen, Bezahlen und Bons bleiben beim Umschalten, wie sie sind.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <ul className="offer-lists">
        {rows.map(l => {
          const active = l.id === offers.activeId
          return (
            <li key={l.id ?? 'all'} className={`category-row ${active ? 'active' : ''}`}>
              <div>
                {l.name}
                <small className="muted">{productCount(items.length - l.hiddenItemIds.length)}</small>
              </div>
              {l.id !== null && <button className="btn btn-ghost btn-sm" onClick={() => setEditing(l)} aria-label={`${l.name} bearbeiten`}>Bearbeiten</button>}
              {active
                ? <span className="offer-active"><i className="fa-solid fa-check" aria-hidden="true" /> Aktiv</span>
                : <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => activate(l.id)} aria-label={`${l.name} aktivieren`}>Aktivieren</button>}
            </li>
          )
        })}
      </ul>
      <EntryForm
        id="new-offer-list"
        label="Name der neuen Liste"
        placeholder="z. B. Sommerfest"
        button="Liste hinzufügen"
        emptyMessage="Bitte hier zuerst einen Namen eintippen."
        autoComplete="off"
        onSubmit={add}
      />
      {editing && (
        <OfferListDialog
          list={editing}
          items={items}
          active={editing.id === offers.activeId}
          onClose={() => setEditing(null)}
          onSaved={async () => { await onChanged(); setEditing(null) }}
        />
      )}
    </>
  )
}

function OfferListDialog({ list, items, active, onClose, onSaved }) {
  const [name, setName] = useState(list.name)
  const [hidden, setHidden] = useState(() => new Set(list.hiddenItemIds))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function setOffered(ids, on) {
    setHidden(prev => {
      const next = new Set(prev)
      ids.forEach(id => on ? next.delete(id) : next.add(id))
      return next
    })
  }

  async function run(action) {
    setBusy(true)
    setError('')
    try {
      await action()
      await onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  function save(e) {
    e.preventDefault()
    run(() => send('api/admin/offer-lists/' + list.id, 'PUT', { name, hiddenItemIds: [...hidden] }))
  }

  function remove() {
    if (active) return setError(`„${list.name}“ ist gerade aktiv. Bitte zuerst eine andere Liste aktivieren.`)
    if (confirm(`Liste „${list.name}“ löschen? Die Produkte selbst bleiben erhalten.`)) run(() => send('api/admin/offer-lists/' + list.id, 'DELETE'))
  }

  return (
    <div className="modal-backdrop">
      <div className="modal offer-dialog" role="dialog" aria-modal="true" aria-labelledby="offer-dialog-title">
        <h3 id="offer-dialog-title">Angebotsliste bearbeiten</h3>
        <form className="stack-form" onSubmit={save}>
          <label htmlFor="offer-name">Name</label>
          <input id="offer-name" value={name} onChange={e => setName(e.target.value)} />
          <p className="muted">Angehakte Produkte werden angeboten: {items.length - hidden.size} von {items.length}.</p>
          <div className="offer-items">
            {groupByCategory(items).map(g => {
              const ids = g.items.map(it => it.id)
              const allOn = ids.every(id => !hidden.has(id))
              return (
                <fieldset key={g.id ?? 'none'} className="check-group">
                  <legend>{g.name || 'Ohne Kategorie'}</legend>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOffered(ids, !allOn)} aria-label={`${g.name || 'Ohne Kategorie'}: ${allOn ? 'alle abwählen' : 'alle auswählen'}`}>{allOn ? 'Alle abwählen' : 'Alle auswählen'}</button>
                  {g.items.map(it => (
                    <CheckRow key={it.id} checked={!hidden.has(it.id)} onChange={on => setOffered([it.id], on)}>{it.name}</CheckRow>
                  ))}
                </fieldset>
              )
            })}
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Moment…' : 'Speichern'}</button>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>Abbrechen</button>
            <button type="button" className="btn btn-danger-ghost push-right" onClick={remove} disabled={busy}>Löschen</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ProductFiles({ lists, onChanged }) {
  const [priceList, setPriceList] = useState('')
  const [showImport, setShowImport] = useState(false)
  return (
    <>
      <ActionRow title="Preisliste hochladen" text="Produkte aus einer Excel- oder CSV-Datei anlegen und aktualisieren.">
        <button className="btn btn-primary" onClick={() => setShowImport(true)}>Hochladen</button>
      </ActionRow>
      <ActionRow title="Produkte als Excel" text="Aktuelle Produkte zum Bearbeiten herunterladen, oder eine leere Vorlage.">
        <button className="btn btn-secondary" onClick={() => download('/api/admin/export-products?mode=current', 'produkte-export.xlsx')}>Produkte</button>
        <button className="btn btn-secondary" onClick={() => download('/api/admin/export-products?mode=template', 'produkte-template.xlsx')}>Vorlage</button>
      </ActionRow>
      <ActionRow title="Preisliste als Word" text="„Speisen und Getränke“ zum Ausdrucken und Auslegen.">
        {lists.length > 0 && (
          <select aria-label="Angebotsliste für die Preisliste" value={priceList} onChange={e => setPriceList(e.target.value)}>
            <option value="">Alle Produkte</option>
            {lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        )}
        <button className="btn btn-secondary" onClick={() => download('/api/admin/export-pricelist' + (priceList && `?list=${priceList}`), 'speisen-und-getraenke.docx')}>Herunterladen</button>
      </ActionRow>
      {showImport && <ImportProductsModal onClose={() => setShowImport(false)} onSuccess={onChanged} />}
    </>
  )
}

function TablesSection() {
  const [tables, setTables] = useState(null)
  const [error, setError] = useState('')
  const [settings, setSettings] = useState(null) // null = noch nicht geladen

  useEffect(() => {
    run(async () => setSettings(await send('api/admin/settings', 'GET')))
  }, [])

  async function run(action) {
    setError('')
    try {
      await action()
      setTables(await send('api/admin/tables', 'GET'))
      return true
    } catch (err) {
      setError(err.message)
      return false
    }
  }

  async function add(value) {
    setError('')
    const range = value.match(/^(\d+)\s*[-–]\s*(\d+)$/)
    if (range && Number(range[1]) > Number(range[2])) throw new Error('Bitte den kleineren Tisch zuerst angeben, z. B. 1-30.')
    if (range && range[2] - range[1] >= 1000) throw new Error('Es gehen höchstens 1000 Tische auf einmal.')
    if (!range && tables?.some(t => t.number === value)) throw new Error(`Tisch ${value} gibt es schon.`)
    const created = await send('api/admin/tables', 'POST', range ? { range: `${range[1]}-${range[2]}` } : { number: value })
    setTables(await send('api/admin/tables', 'GET'))
    if (!range) return `Tisch ${value} hinzugefügt.`
    if (created.length === 0) return 'Diese Tische gibt es alle schon.'
    return created.length === 1 ? '1 Tisch hinzugefügt.' : `${created.length} Tische hinzugefügt.`
  }

  function saveSettings(change) {
    return run(async () => setSettings(await send('api/admin/settings', 'POST', change)))
  }

  function setAutoPaid(id, autoPaid) {
    return run(() => send('api/admin/tables/' + id, 'PUT', { autoPaid }))
  }

  function remove(t) {
    if (confirm(`Tisch ${t.number} löschen?`)) run(() => send('api/admin/tables/' + t.id, 'DELETE'))
  }

  return (
    <>
    <div className="panel">
      <h2>Tische {tables && <span className="badge">{tables.length}</span>}</h2>
      <EntryForm
        id="new-table"
        label="Tischnummer, Name oder Bereich"
        placeholder="z. B. 31, Theke oder 1-30"
        button="Tisch hinzufügen"
        emptyMessage="Bitte hier zuerst eine Tischnummer oder einen Namen eintippen."
        autoComplete="off"
        onSubmit={add}
      />
      <label className="table-sort">
        <span>Tische mit Namen, z. B. Theke</span>
        <select value={settings?.tableNamesPosition || ''} disabled={!settings} onChange={e => saveSettings({ tableNamesPosition: e.target.value })}>
          {!settings && <option value="">Wird geladen…</option>}
          <option value="before">vor den Nummern</option>
          <option value="after">nach den Nummern</option>
        </select>
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {tables?.length === 0 && <p className="muted">Noch keine Tische.</p>}
      <div className="table-chips">
        {tables?.map(t => (
          <div key={t.id} className="table-chip-admin">
            <strong>{t.number}</strong>
            <button onClick={() => remove(t)} aria-label={`Tisch ${t.number} löschen`} title="Löschen">
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </div>
    <AutoPaidPanel tables={tables || []} allPaid={settings?.autoPaidAll} selfOrdering={!!settings?.guestOrderingEnabled} onTable={setAutoPaid} onAll={next => saveSettings({ autoPaidAll: next })} />
    </>
  )
}

const AUTO_PAID_WARNING = 'Offene Beträge erscheinen dann nicht mehr unter „Bezahlen“. Wer nicht sofort kassiert, dem fehlt das Geld in der Kasse. Zurücknehmen lässt sich „bezahlt“ nicht.'

function AutoPaidPanel({ tables, allPaid, selfOrdering, onTable, onAll }) {
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const scope = `an jedem Tisch, auch von Kellnern${selfOrdering ? ' und bei Selbstbestellungen von Gästen' : ''}`
  const active = tables.filter(t => t.auto_paid)
  const available = tables.filter(t => !t.auto_paid)

  async function save(action) {
    setBusy(true)
    await action()
    setBusy(false)
  }

  async function add(e) {
    e.preventDefault()
    const table = available.find(t => String(t.id) === selected)
    setError(table ? '' : available.length ? 'Bitte hier zuerst einen Tisch wählen.' : 'Es ist kein weiterer Tisch angelegt.')
    if (!table || !confirm(`Neue Bestellungen für Tisch ${table.number} sofort als bezahlt markieren?\n\n${AUTO_PAID_WARNING}`)) return
    await save(() => onTable(table.id, true))
    setSelected('')
  }

  function toggleAll(next) {
    if (next && !confirm(`Wirklich ALLE neuen Bestellungen sofort als bezahlt markieren, ${scope}?\n\n${AUTO_PAID_WARNING}`)) return
    save(() => onAll(next))
  }

  return (
    <div className="panel">
      <h2>Automatisch bezahlt</h2>
      <p className="muted" style={{ marginTop: 0 }}>Für Tische, an denen sofort kassiert wird, z. B. Theke. Küche und SPOCK2 bekommen die Bestellungen wie gewohnt.</p>
      <div className="warning-box" role="note">
        <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
        <span><strong>Vorsicht:</strong> {AUTO_PAID_WARNING}</span>
      </div>
      <form className="list-toolbar" onSubmit={add}>
        <select aria-label="Tisch für automatisches Bezahlen" value={selected} aria-invalid={!!error} disabled={busy || !available.length} onChange={e => { setSelected(e.target.value); setError('') }}>
          <option value="">Tisch wählen…</option>
          {available.map(t => <option key={t.id} value={t.id}>{t.number}</option>)}
        </select>
        <button type="submit" className="btn btn-primary" disabled={busy}>Hinzufügen</button>
      </form>
      {error && <p className="form-error" role="alert">{error}</p>}
      {active.length === 0 && <p className="muted">Noch kein Tisch ausgewählt.</p>}
      <div className="table-chips">
        {active.map(t => (
          <div key={t.id} className="table-chip-admin">
            <strong>{t.number}</strong>
            <button disabled={busy} onClick={() => save(() => onTable(t.id, false))} aria-label={`Tisch ${t.number} nicht mehr automatisch bezahlt`} title="Entfernen">
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      {selfOrdering && !allPaid && (
        <p className="muted hint">Selbstbestellungen von Gästen an diesen Tischen bleiben offen, weil dabei niemand kassiert.</p>
      )}
      <label className="switch-row auto-paid-all">
        <span className="switch">
          <input type="checkbox" checked={!!allPaid} disabled={allPaid === undefined || busy} onChange={e => toggleAll(e.target.checked)} />
          <span className="slider" />
        </span>
        <span>Alle Bestellungen automatisch bezahlt</span>
      </label>
      {allPaid && (
        <div className="warning-box active" role="alert">
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
          <span><strong>Eingeschaltet:</strong> Jede neue Bestellung gilt sofort als bezahlt, {scope}.</span>
        </div>
      )}
    </div>
  )
}

function SettlementSection() {
  const [reportBusy, setReportBusy] = useState(false)
  const [settlementBusy, setSettlementBusy] = useState(false)
  const [showReset, setShowReset] = useState(false)

  async function downloadReport() {
    setReportBusy(true)
    await download('/api/admin/export-report', 'riker-komplettbericht.pdf')
    setReportBusy(false)
  }

  async function prepareSettlement() {
    setSettlementBusy(true)
    try {
      const data = await send('/api/admin/prepare-settlement', 'POST')
      alert(`Abrechnungszettel #${data.id} ist bereit. SPOCK2 druckt ihn, sobald es ihn abholt.`)
    } catch (err) {
      alert('Fehler: ' + err.message)
    } finally {
      setSettlementBusy(false)
    }
  }

  async function reset() {
    if (!confirm('Wirklich alle Bestellungen löschen und Kasse auf Null setzen?')) return
    try {
      await send('api/admin/reset', 'POST')
      alert('Kasse wurde zurückgesetzt.')
    } catch {
      alert('Zurücksetzen fehlgeschlagen')
    }
    setShowReset(false)
  }

  return (
    <>
      <div className="panel">
        <h2>Abrechnung</h2>
        <ActionRow title="Komplettbericht" text="PDF mit Umsatz, Bestellungen und verkauften Artikeln.">
          <button className="btn btn-primary" onClick={downloadReport} disabled={reportBusy}>{reportBusy ? 'Wird erstellt…' : 'Herunterladen'}</button>
        </ActionRow>
        <ActionRow title="Abrechnungszettel" text="Erstellt den Zettel, SPOCK2 holt ihn ab und druckt ihn.">
          <button className="btn btn-secondary" onClick={prepareSettlement} disabled={settlementBusy}>{settlementBusy ? 'Wird erstellt…' : 'Erstellen'}</button>
        </ActionRow>
      </div>
      <div className="panel danger-panel">
        <h2>Neue Veranstaltung</h2>
        <ActionRow title="Kasse auf Null setzen" text="Löscht alle Bestellungen und Bons endgültig. Vorher den Komplettbericht herunterladen.">
          <button className="btn btn-danger" onClick={() => setShowReset(true)}>Zurücksetzen</button>
        </ActionRow>
      </div>
      {showReset && <AdminResetModal onClose={() => setShowReset(false)} onConfirm={reset} />}
    </>
  )
}

function SettingsSection() {
  const [showPasswordDialog, setShowPasswordDialog] = useState(false)
  return (
    <>
      <PinPanel />
      <GuestPanel />
      <TourPanel />
      <div className="panel">
        <h3>Admin-Passwort</h3>
        <ActionRow title="Passwort ändern" text="Danach müssen sich alle anderen Geräte neu anmelden.">
          <button className="btn btn-secondary" onClick={() => setShowPasswordDialog(true)}>Ändern</button>
        </ActionRow>
      </div>
      <LegalPanel staffFetch={staffFetch} />
      {showPasswordDialog && <PasswordChangeDialog onClose={() => setShowPasswordDialog(false)} />}
    </>
  )
}

function TourPanel() {
  const [days, setDays] = useState('')
  const [result, setResult] = useState(null) // { ok, text }

  useEffect(() => {
    send('api/admin/settings', 'GET').then(s => setDays(String(s.tourRepeatDays)))
      .catch(() => setResult({ text: 'Einstellung konnte nicht geladen werden. Bitte die Seite neu laden.' }))
  }, [])

  async function save(e) {
    e.preventDefault()
    try {
      // Leer wäre als Zahl 0 und würde die Wiederholung still abschalten
      const saved = await send('api/admin/settings', 'POST', { tourRepeatDays: days.trim() ? Number(days) : -1 })
      setDays(String(saved.tourRepeatDays))
      setResult({ ok: true, text: 'Gespeichert.' })
    } catch (err) {
      setResult({ text: err.message })
    }
  }

  return (
    <div className="panel">
      <h3>Anleitung für Bedienungen</h3>
      <p className="muted" style={{ marginTop: 0 }}>Erscheint beim ersten Aufruf und danach alle paar Tage wieder. Name und eigene Einstellungen bleiben dabei erhalten.</p>
      <form className="entry-form" onSubmit={save} noValidate>
        <label htmlFor="tour-days">Erneut zeigen nach so vielen Tagen (0 = nie wieder)</label>
        <div className="list-toolbar">
          <input id="tour-days" type="number" min="0" max="365" inputMode="numeric" value={days} onChange={e => { setDays(e.target.value); setResult(null) }} />
          <button type="submit" className="btn btn-primary">Speichern</button>
        </div>
        <p className={result?.ok ? 'form-done' : 'form-error'} role="status">{result?.text}</p>
      </form>
    </div>
  )
}

function GuestPanel() {
  const [enabled, setEnabled] = useState(null) // null = noch nicht geladen
  const [allPaid, setAllPaid] = useState(false)
  const [busy, setBusy] = useState(false)

  function apply(settings) {
    setEnabled(!!settings.guestOrderingEnabled)
    setAllPaid(!!settings.autoPaidAll)
  }

  useEffect(() => {
    send('api/admin/settings', 'GET').then(apply).catch(() => {})
  }, [])

  async function toggle(next) {
    setBusy(true)
    try {
      apply(await send('api/admin/settings', 'POST', { guestOrderingEnabled: next }))
    } catch {
      alert('Einstellung konnte nicht gespeichert werden')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel">
      <h3>Selbstbestellung durch Gäste <span className="badge experimental">experimentell</span></h3>
      <p className="muted" style={{ marginTop: 0 }}>Gäste bestellen selbst über den Link ihres Tischs. Auf dem Bon steht dann „GAST“ und der Name.</p>
      <label className="switch-row">
        <span className="switch">
          <input type="checkbox" checked={!!enabled} disabled={enabled === null || busy} onChange={e => toggle(e.target.checked)} />
          <span className="slider" />
        </span>
        <span>{enabled === null ? 'Wird geladen…' : enabled ? 'Eingeschaltet' : 'Ausgeschaltet'}</span>
      </label>
      {enabled && <p className="muted hint">Link für Tisch 5: <code>{window.location.origin}/5</code></p>}
      {enabled && allPaid && (
        <div className="warning-box active" role="alert">
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" />
          <span><strong>Achtung:</strong> Unter „Tische“ ist „Alle Bestellungen automatisch bezahlt“ eingeschaltet. Auch Selbstbestellungen gelten damit sofort als bezahlt.</span>
        </div>
      )}
    </div>
  )
}

function StatCard({ label, value, accent, sub }) {
  return (
    <div className="stat-card" style={accent ? { borderTopColor: accent } : undefined}>
      <div className="stat-label">{label}</div>
      <div className="stat-value" style={accent ? { color: accent } : undefined}>{value}</div>
      {sub ? <div className="stat-sub muted">{sub}</div> : null}
    </div>
  )
}

function AdminDashboard() {
  const [summary, setSummary] = useState({ paid: 0, all: 0 })
  const [orders, setOrders] = useState([])
  const [items, setItems] = useState([])
  const [series, setSeries] = useState([])

  useEffect(() => {
    let cancelled = false
    async function tick() {
      try {
        const [s, sa, ord, it, ts] = await Promise.all([
          staffFetch('api/admin/reports/summary').then(r => r.json()),
          staffFetch('api/admin/reports/summary-all').then(r => r.json()),
          staffFetch('api/admin/reports/orders').then(r => r.json()),
          staffFetch('api/admin/reports/items').then(r => r.json()),
          staffFetch('api/admin/reports/timeseries').then(r => r.json())
        ])
        if (cancelled) return
        setSummary({ paid: s.revenuePaid || 0, all: sa.revenueAll || 0 })
        setOrders(Array.isArray(ord) ? ord : [])
        setItems(Array.isArray(it) ? it : [])
        setSeries(Array.isArray(ts) ? ts : [])
      } catch {}
    }
    tick()
    const id = setInterval(tick, 15000)
    return () => { cancelled = true; clearInterval(id) }
  }, [])

  const fmt = n => (Number(n) || 0).toFixed(2) + '€'
  const openCount = orders.filter(o => o.status === 'open').length
  const openRevenue = Math.max(0, (summary.all || 0) - (summary.paid || 0))
  const topItems = items.slice(0, 8).map(r => ({ name: r.name, Menge: r.soldQty || 0 }))

  return (
    <div className="panel dashboard">
      <div className="dashboard-head">
        <h2>Übersicht</h2>
        <span className="muted" style={{ fontSize: 12 }}>Aktualisiert automatisch alle 15 s</span>
      </div>
      <div className="stat-grid">
        <StatCard label="Umsatz (bezahlt)" value={fmt(summary.paid)} accent="#10b981" />
        <StatCard label="Umsatz (gesamt)" value={fmt(summary.all)} accent="#6366f1" sub="inkl. offener Positionen" />
        <StatCard label="Offen (Betrag)" value={fmt(openRevenue)} accent="#f59e0b" />
        <StatCard label="Offene Bestellungen" value={openCount} accent="#ef4444" sub={`${orders.length} gesamt`} />
      </div>

      <div className="chart-grid">
        <div className="chart-card">
          <div className="chart-title">Umsatzverlauf (kumuliert)</div>
          <ResponsiveContainer width="100%" height={240}>
            <AreaChart data={series} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
              <defs>
                <linearGradient id="gPaid" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.6} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.05} />
                </linearGradient>
                <linearGradient id="gAll" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0.03} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
              <XAxis dataKey="time" stroke="#9fb0c2" fontSize={11} />
              <YAxis stroke="#9fb0c2" fontSize={11} />
              <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#e8eef5' }} formatter={(v) => fmt(v)} />
              <Area type="monotone" dataKey="cumAll" name="Gesamt" stroke="#6366f1" fill="url(#gAll)" strokeWidth={2} />
              <Area type="monotone" dataKey="cumPaid" name="Bezahlt" stroke="#10b981" fill="url(#gPaid)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="chart-card">
          <div className="chart-title">Top-Artikel (verkaufte Menge)</div>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={topItems} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
              <XAxis dataKey="name" stroke="#9fb0c2" fontSize={11} interval={0} angle={-15} textAnchor="end" height={60} />
              <YAxis stroke="#9fb0c2" fontSize={11} allowDecimals={false} />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={{ background: '#0f172a', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, color: '#e8eef5' }} />
              <Bar dataKey="Menge" fill="#6366f1" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}

function PasswordChangeDialog({ onClose }) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (newPassword.length < 12) {
      setError('Neues Passwort muss mindestens 12 Zeichen lang sein')
      return
    }

    if (newPassword !== confirmPassword) {
      setError('Neue Passwörter stimmen nicht überein')
      return
    }

    setLoading(true)
    try {
      const res = await fetch('api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword })
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Passwort-Änderung fehlgeschlagen')
      } else {
        setSuccess('Passwort erfolgreich geändert')
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
        setTimeout(() => onClose(), 1200)
      }
    } catch {
      setError('Passwort-Änderung fehlgeschlagen')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Passwort ändern</h3>
        <form onSubmit={handleSubmit}>
          <div className="space-y-8">
            <div>
              <label htmlFor="currentPassword">Aktuelles Passwort</label>
              <input id="currentPassword" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} disabled={loading} required autoFocus />
            </div>
            <div>
              <label htmlFor="newPassword">Neues Passwort</label>
              <input id="newPassword" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} disabled={loading} required minLength={12} />
            </div>
            <div>
              <label htmlFor="confirmPassword">Neues Passwort bestätigen</label>
              <input id="confirmPassword" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} disabled={loading} required minLength={12} />
            </div>
          </div>
          {error && <div style={{marginTop:10, color:'#ff6b6b'}}>{error}</div>}
          {success && <div style={{marginTop:10, color:'#81c784'}}>{success}</div>}
          <div className="actions">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={loading}>Abbrechen</button>
            <button type="submit" className="btn btn-primary" disabled={loading}>{loading ? 'Ändern...' : 'Passwort ändern'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function PinPanel() {
  const [pinSet, setPinSet] = useState(null)

  useEffect(() => {
    fetch('api/auth/status').then(r => r.json()).then(d => setPinSet(!!d.pinSet)).catch(() => {})
  }, [])

  async function savePin(pin) {
    if (pin.length < 8) throw new Error(`Die PIN braucht mindestens 8 Ziffern, bisher sind es ${pin.length}.`)
    if (pinSet && !confirm('PIN ändern? Alle anderen Geräte und SPOCK2 brauchen danach die neue PIN. Bis dahin druckt SPOCK2 nicht.')) throw new Error('Nicht gespeichert, die bisherige PIN gilt weiter.')
    await send('api/admin/pin', 'POST', { pin })
    setPinSet(true)
    return 'PIN gespeichert.'
  }

  return (
    <div className="panel">
      <h3>PIN für Bediener und SPOCK2</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        {pinSet === false && <strong>Noch keine PIN gesetzt: Bediener und SPOCK2 haben keinen Zugang. </strong>}
        Bediener geben sie einmal pro Gerät ein, in SPOCK2 steht sie unter „Einstellungen → APIs“.
      </p>
      <EntryForm
        id="staff-pin"
        label="Neue PIN, 8 bis 12 Ziffern"
        button={pinSet ? 'PIN ändern' : 'PIN setzen'}
        emptyMessage="Bitte hier zuerst eine PIN eintippen."
        type="text"
        inputMode="numeric"
        autoComplete="off"
        clean={v => v.replace(/\D/g, '').slice(0, 12)}
        onSubmit={savePin}
      />
    </div>
  )
}

function AdminResetModal({ onClose, onConfirm }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e=>e.stopPropagation()}>
        <h3>Alle Bestellungen löschen?</h3>
        <p>
          Diese Aktion setzt die Kasse auf <strong>Null</strong> und löscht <strong>alle Bestellungen</strong> (inkl. Positionen).
          Bitte nur unmittelbar <strong>vor dem Start der Sitzung und des Einlasses</strong> durchführen.
        </p>
        <p className="muted">Bon-Dateien im Ordner <code>prints/</code> werden ebenfalls entfernt.</p>
        <div className="actions">
          <button className="btn btn-danger" onClick={onConfirm}>Ja, alles löschen</button>
          <button className="btn btn-ghost" onClick={onClose}>Abbrechen</button>
        </div>
      </div>
    </div>
  )
}

function ImportProductsModal({ onClose, onSuccess }) {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  async function handleFileSelect(e) {
    const f = e.target.files?.[0]
    if (!f) return
    setFile(f)
    setError(null)
    
    // Quick validation
    if (!f.name.endsWith('.xlsx') && !f.name.endsWith('.csv')) {
      setError('Nur Excel (.xlsx) oder CSV-Dateien erlaubt')
      setFile(null)
      return
    }
    
    if (f.size > 10 * 1024 * 1024) {
      setError('Datei ist zu groß (max. 10MB)')
      setFile(null)
      return
    }
    
    setPreview(`${f.name} (${(f.size / 1024).toFixed(0)} KB)`)
  }

  async function handleImport() {
    if (!file) return
    setLoading(true)
    setError(null)
    
    try {
      const formData = new FormData()
      formData.append('file', file)
      
      const res = await staffFetch('api/admin/import-products', {
        method: 'POST',
        body: formData
      })
      
      const data = await res.json()
      
      if (!res.ok) {
        setError(data.error || 'Import fehlgeschlagen')
        return
      }
      
      // Show summary
      let message = `Import erfolgreich! ${data.success} Produkte hinzugefügt/aktualisiert.`
      if (data.errors && data.errors.length > 0) {
        message += `\n\nWarnungen (${data.errors.length}):`
        data.errors.slice(0, 10).forEach(err => {
          message += `\n- Zeile ${err.line}: ${err.error}`
        })
        if (data.errors.length > 10) {
          message += `\n... und ${data.errors.length - 10} weitere`
        }
      }
      if (data.withoutKind?.length) {
        message += `\n\nBitte noch unter „Kategorien“ eintragen, ob es Speisen oder Getränke sind: ${data.withoutKind.join(', ')}`
      }
      alert(message)
      onSuccess?.()
      onClose()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h3>Preisliste importieren</h3>
        
        <div style={{ marginBottom: 16 }}>
          <div className="muted" style={{fontSize: 12, marginBottom: 8}}>
            Excel-Datei mit Spalten: <strong>Produktname, Kategorie, Preis, Optionen, Bereich</strong>
          </div>
          <div className="muted" style={{fontSize: 11}}>
            Verschiedene Preise stehen bei den Optionen, z. B. <strong>Käse, Lachs=4,50</strong>. Der Bereich sagt, was die Kategorie ist: <strong>Speisen oder Getränke</strong>. Ohne Angabe bleibt er, wie er ist. Bestehende Produkte mit gleichem Namen + Kategorie werden aktualisiert. Neue Produkte stehen zuerst in allen Angebotslisten.
          </div>
        </div>
        
        {error && (
          <p className="form-error" role="alert">{error}</p>
        )}
        
        <div style={{marginBottom: 16}}>
          <input 
            type="file" 
            accept=".xlsx,.csv"
            onChange={handleFileSelect}
            disabled={loading}
          />
          {preview && (
            <div className="muted" style={{fontSize: 12, marginTop: 8}}>✓ {preview}</div>
          )}
        </div>
        
        <div className="actions">
          <button 
            className="btn btn-primary" 
            onClick={handleImport}
            disabled={!file || loading}
          >
            {loading ? 'Wird importiert...' : 'Importieren'}
          </button>
          <button className="btn btn-ghost" onClick={onClose} disabled={loading}>Abbrechen</button>
        </div>
      </div>
    </div>
  )
}

// Customer-optimized self-ordering view reached via /<Tischnummer>
