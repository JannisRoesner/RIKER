import React, { useEffect, useState } from 'react'
import logo from './bildmarke.png'
import Admin, { CategoryKindsSetup } from './Admin'
import { LegalLinks, PrivacyPage } from './Legal'
import { cartLine, pickTextColor, priceLabel, splitNotes, staffFetch } from './shared'

function WaiterLoginModal({ onWaiterSet }) {
  const [name, setName] = useState('')

  function handleSubmit(e) {
    e.preventDefault()
    if (name.trim()) {
      localStorage.setItem('waiter', name.trim())
      onWaiterSet(name.trim())
    }
  }

  return (
    <div className="modal-backdrop">
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h3>Willkommen bei RIKER</h3>
        <p className="muted">Bitte gib deinen Namen ein, um Bestellungen aufzugeben.</p>
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 16 }}>
            <label htmlFor="waiter-name">Dein Name</label>
            <input
              id="waiter-name"
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="z.B. Max"
              autoFocus
              style={{ width: '100%', padding: '8px 12px', fontSize: 16 }}
            />
          </div>
          <button type="submit" className="btn btn-primary btn-block" disabled={!name.trim()}>
            Bestätigen
          </button>
        </form>
      </div>
    </div>
  )
}

// Bediener melden sich einmal pro Gerät mit der PIN an, der Admin-Bereich
// verlangt immer das Admin-Passwort.
function LoginDialog({ onSuccess, adminOnly = false, pinSet = true }) {
  const [withPin, setWithPin] = useState(!adminOnly && pinSet)
  const [secret, setSecret] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const res = await fetch('api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(withPin ? { pin: secret } : { password: secret })
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Login fehlgeschlagen')
        setSecret('')
      } else {
        onSuccess?.({ staff: true, authenticated: !withPin })
      }
    } catch {
      setError('Login fehlgeschlagen')
      setSecret('')
    } finally {
      setLoading(false)
    }
  }

  function toggleMode() {
    setWithPin(p => !p)
    setSecret('')
    setError('')
  }

  return (
    <div className="login-dialog-overlay">
      <div className="login-dialog">
        <h2>Anmeldung erforderlich</h2>
        <p>{withPin ? 'Bitte die PIN eingeben. Das ist auf diesem Gerät nur einmal nötig.' : 'Bitte das Admin-Passwort eingeben.'}</p>

        <form onSubmit={handleSubmit}>
          <div className="login-form-group">
            <label htmlFor="password">{withPin ? 'PIN:' : 'Admin-Passwort:'}</label>
            <input
              key={withPin ? 'pin' : 'password'}
              id="password"
              type="password"
              inputMode={withPin ? 'numeric' : undefined}
              autoComplete={withPin ? 'off' : 'current-password'}
              value={secret}
              onChange={(e) => setSecret(withPin ? e.target.value.replace(/\D/g, '') : e.target.value)}
              autoFocus
              disabled={loading}
              placeholder={withPin ? 'PIN eingeben' : 'Passwort eingeben'}
            />
          </div>

          {error && <div className="login-error">{error}</div>}

          <button type="submit" disabled={loading || !secret}>
            {loading ? 'Anmelden...' : 'Anmelden'}
          </button>
        </form>
        {!adminOnly && pinSet && (
          <button type="button" className="login-switch" onClick={toggleMode}>
            {withPin ? 'Mit Admin-Passwort anmelden' : 'Mit PIN anmelden'}
          </button>
        )}
        <LegalLinks />
      </div>
    </div>
  )
}

// Always-visible touch grid: one tap selects a table (no extra "Tisch wählen" step)
function InlineTableGrid({ tables, value, onSelect, title = 'Tisch wählen', subtitle = 'Tippe auf einen Tisch, um direkt zu bestellen.' }) {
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
function TableHeaderChip({ value, onChange }) {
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

// Ohne showColors neutral, so auch immer in der Selbstbestellung der Gäste
function MenuGrid({ menu, onAddItem, showColors = false }) {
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
            {cat.items.map(it => {
              const color = showColors ? it.color : null
              const colorStyle = color
                ? { width: '100%', background: color, color: pickTextColor(color), borderColor: 'transparent' }
                : { width: '100%' }
              return (
                <button
                  key={it.id}
                  className="item"
                  onClick={() => onAddItem(it)}
                  style={colorStyle}
                >
                  <div>{it.name}</div>
                  <small style={color ? { color: pickTextColor(color), opacity: 0.85 } : undefined}>{priceLabel(it)}</small>
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

function Cart({ items, onRemove, onSubmit, onEditNotes, table }) {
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

export default function App() {
  // Lightweight path routing: /<Tischnummer> opens the guest self-order view.
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/'
  if (/^\/datenschutz\/?$/i.test(pathname)) return <PrivacyPage />
  const guestMatch = pathname.match(/^\/(\d+)\/?$/)
  if (guestMatch) {
    return <GuestOrder tableNumber={guestMatch[1]} />
  }
  return <StaffApp />
}

function StaffApp() {
  const [waiter, setWaiter] = useState(null)
  const [showWaiterModal, setShowWaiterModal] = useState(false)
  const [table, setTable] = useState('')
  const [menu, setMenu] = useState([])
  const [cart, setCart] = useState([])
  const [editingItem, setEditingItem] = useState(null) // {index} or {newItem} for editing notes
  const [optionRequired, setOptionRequired] = useState(false)
  const [view, setView] = useState('order')
  const [tables, setTables] = useState([])
  const [navOpen, setNavOpen] = useState(false)
  // Gilt nur für dieses Gerät; ohne Eintrag sind die Farben an
  const [showColors, setShowColors] = useState(() => localStorage.getItem('itemColors') !== 'off')
  const [adminAuthenticated, setAdminAuthenticated] = useState(false)
  const [staffAuthenticated, setStaffAuthenticated] = useState(null) // null = wird geprüft
  const [pinSet, setPinSet] = useState(true)
  const [adminVersion, setAdminVersion] = useState(0) // lädt den Admin-Bereich neu

  useEffect(() => {
    // Load waiter from localStorage
    const savedWaiter = localStorage.getItem('waiter')
    if (savedWaiter) {
      setWaiter(savedWaiter)
    } else {
      setShowWaiterModal(true)
    }

    fetch('api/auth/status').then(r => r.json()).then(applyLogin).catch(() => setStaffAuthenticated(false))

    const onExpired = () => { setAdminAuthenticated(false); setStaffAuthenticated(false) }
    window.addEventListener('riker-session-expired', onExpired)
    return () => window.removeEventListener('riker-session-expired', onExpired)
  }, [])

  // Bei jedem Wechsel auf „Bestellen“ neu laden, damit Änderungen aus dem Admin-Bereich ankommen
  useEffect(() => {
    if (!staffAuthenticated || view !== 'order') return
    staffFetch('api/tables').then(r => r.ok ? r.json() : Promise.reject()).then(setTables).catch(() => {})
  }, [staffAuthenticated, view])

  // Bei jedem neuen Tisch, damit auch dauerhaft offene Geräte Änderungen mitbekommen
  useEffect(() => {
    if (staffAuthenticated && view === 'order') loadMenu()
  }, [staffAuthenticated, view, table])

  function loadMenu() {
    fetch('api/menu').then(r => r.ok ? r.json() : Promise.reject()).then(setMenu).catch(() => {})
    fetch('api/settings').then(r => r.ok ? r.json() : Promise.reject()).then(d => setOptionRequired(!!d.optionRequired)).catch(() => {})
  }

  function applyLogin(status) {
    setAdminAuthenticated(!!status.authenticated)
    setStaffAuthenticated(!!status.staff)
    if (status.pinSet !== undefined) setPinSet(status.pinSet)
  }

  // Meldet das Gerät ganz ab, auch als Bediener. Danach gilt wieder die PIN.
  async function logout() {
    try {
      const res = await fetch('api/auth/logout', { method: 'POST' })
      if (!res.ok) throw new Error()
    } catch {
      alert('Abmelden fehlgeschlagen. Bitte erneut versuchen.')
      return
    }
    setView('order')
    try {
      applyLogin(await (await fetch('api/auth/status')).json())
    } catch {
      applyLogin({})
    }
  }

  function handleWaiterSet(name) {
    setWaiter(name)
    setShowWaiterModal(false)
  }

  function changeWaiter() {
    setShowWaiterModal(true)
  }

  function changeTable(newTable) {
    if (newTable === table) return;
    if (cart.length > 0) {
      const ok = confirm('Tisch wechseln? Der aktuelle Warenkorb wird geleert.')
      if (!ok) return;
      setCart([])
    }
    setTable(newTable)
  }

  function addItem(menuItem) {
    if (!table) {
      alert('Bitte zuerst einen Tisch wählen.')
      return
    }
    
    // If item has note options, open the modal first before adding to cart
    if (menuItem.variants?.length > 0 || menuItem.noteOptions?.length > 0) {
      const newItem = { id: menuItem.id, name: menuItem.name, price: menuItem.price, qty: 1, notes: '', noteOptions: menuItem.noteOptions, variants: menuItem.variants }
      setEditingItem({ newItem })
      return
    }
    
    setCart(c => {
      const idx = c.findIndex(it => it.id === menuItem.id && (it.notes||'') === '')
      if (idx >= 0) {
        return c.map((it,i) => i===idx ? { ...it, qty: it.qty + 1 } : it)
      }
      return [...c, { id: menuItem.id, name: menuItem.name, price: menuItem.price, qty: 1, notes: '', noteOptions: menuItem.noteOptions || [] }]
    })
  }

  function removeItem(idx) {
    setCart(c => c.filter((_, i) => i !== idx))
  }

  function startEditNotes(idx) {
    setEditingItem({ index: idx })
  }

  function saveNotes({ notes, variant, price }) {
    if (editingItem === null) return
    
    // If editing a new item (not yet in cart), add it now with the notes
    if (editingItem.newItem) {
      const itemWithNotes = { ...editingItem.newItem, notes, variant, price }
      setCart(c => {
        const idx = c.findIndex(it => it.id === itemWithNotes.id && it.variant === itemWithNotes.variant && (it.notes||'') === (itemWithNotes.notes||''))
        if (idx >= 0) {
          return c.map((it,i) => i===idx ? { ...it, qty: it.qty + 1 } : it)
        }
        return [...c, itemWithNotes]
      })
    } else {
      // Editing existing cart item
      setCart(c => c.map((it, i) => i === editingItem.index ? { ...it, notes, variant, price } : it))
    }
    setEditingItem(null)
  }

  function toggleColors(next) {
    setShowColors(next)
    if (next) localStorage.removeItem('itemColors')
    else localStorage.setItem('itemColors', 'off')
  }

  function changeView(v) {
    setView(v)
    setNavOpen(false)
  }

  async function submitOrder() {
    // Group identical items (same id + notes) into single lines
    const grouped = []
    for (const i of cart) {
      const keyIndex = grouped.findIndex(g => g.id === i.id && g.variant === i.variant && (g.notes||'') === (i.notes||''))
      if (keyIndex >= 0) { grouped[keyIndex].qty += i.qty }
      else { grouped.push({ id: i.id, qty: i.qty, notes: i.notes, variant: i.variant }) }
    }
    const body = { tableNumber: table, items: grouped, waiter }
    const res = await staffFetch('api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) { loadMenu(); alert(data.error || 'Bestellung fehlgeschlagen'); return }
    alert('Bestellung gesendet — Nr. ' + data.id + '\nSumme: ' + data.total.toFixed(2) + '€' + (data.paid ? '\n\nAutomatisch als bezahlt markiert. Bitte jetzt kassieren!' : ''))
    setCart([])
    // Nach dem Abschicken Tisch automatisch leeren
    setTable('')
  }

  if (staffAuthenticated === null) return null
  if (!staffAuthenticated) {
    return (
      <LoginDialog pinSet={pinSet} onSuccess={applyLogin} />
    )
  }

  return (
    <div className="app">
      <header>
        <div className="bar container">
          <div className="logo-section">
            <img src={logo} alt="RIKER Bildmarke" className="logo-image" />
            <div className="logo-text">
              <div className="logo-title">RIKER</div>
              <div className="logo-subtitle">
                <span>Registrierkassen-Interface für Karnevalssitzungen</span><br />
                <span>mit Echtzeit-Rückmeldungen</span>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {waiter && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginRight: 16, whiteSpace: 'nowrap' }}>
                <span className="muted waiter-label" style={{ fontSize: 12 }}>Bedienung:</span>
                <strong className="waiter-name">{waiter}</strong>
                <button className="btn btn-ghost btn-sm" onClick={changeWaiter} title="Namen ändern">✏️</button>
              </div>
            )}
            <button
              className="btn btn-ghost btn-sm hamburger"
              aria-label="Menü"
              aria-expanded={navOpen}
              onClick={() => setNavOpen(o => !o)}
            >
              <i className={`fa-solid ${navOpen ? 'fa-xmark' : 'fa-bars'}`} aria-hidden="true" />
            </button>
          </div>
          <nav className={`tabs ${navOpen ? 'open' : ''}`} role="navigation" aria-label="Hauptnavigation">
            <button className={`tab ${view==='order'?'active':''}`} onClick={() => changeView('order')}>Bestellen</button>
            <button className={`tab ${view==='service'?'active':''}`} onClick={() => changeView('service')}>Bezahlen</button>
            <button className={`tab ${view==='kitchen'?'active':''}`} onClick={() => changeView('kitchen')}>Küche</button>
            <button className={`tab ${view==='admin'?'active':''}`} onClick={() => changeView('admin')}>Admin</button>
            <label className="switch-row nav-switch" title="Eigene Farben der Artikel auf diesem Gerät anzeigen">
              <i className="fa-solid fa-palette" aria-hidden="true" />
              <span className="nav-switch-text">Artikelfarben</span>
              <span className="switch">
                <input type="checkbox" aria-label="Artikelfarben" checked={showColors} onChange={e => toggleColors(e.target.checked)} />
                <span className="slider" />
              </span>
            </label>
          </nav>
        </div>
      </header>
      <main className="page container">
        {view === 'order' && (
          <div>
            {table ? (
              <div>
                <TableHeaderChip value={table} onChange={changeTable} />
                <div className="layout">
                  <MenuGrid menu={menu} onAddItem={addItem} showColors={showColors} />
                  <Cart items={cart} onRemove={removeItem} onEditNotes={startEditNotes} onSubmit={submitOrder} table={table} />
                </div>
              </div>
            ) : (
              <InlineTableGrid tables={tables} value={table} onSelect={changeTable} />
            )}
          </div>
        )}

        {view === 'kitchen' && <Kitchen />}
        {view === 'service' && <Service />}
        {view === 'admin' && (adminAuthenticated
          ? <Admin key={adminVersion} onRefreshMenu={loadMenu} onLogout={logout} />
          : <LoginDialog adminOnly onSuccess={applyLogin} />)}
        <LegalLinks />
      </main>

      {showWaiterModal && (
        <WaiterLoginModal onWaiterSet={handleWaiterSet} />
      )}

      {adminAuthenticated && !showWaiterModal && <CategoryKindsSetup onSaved={() => setAdminVersion(v => v + 1)} />}

      {editingItem && (
        <EditNotesModal
          item={editingItem.newItem ? editingItem.newItem : cart[editingItem.index]}
          menu={menu}
          optionRequired={optionRequired}
          onCancel={() => setEditingItem(null)}
          onSave={saveNotes}
        />
      )}
    </div>
  )
}

function EditNotesModal({ item, menu, optionRequired, onCancel, onSave }) {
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

function Kitchen() {
  const [orders, setOrders] = useState([])

  useEffect(() => {
    let cancelled = false
    async function tick() {
      try {
        const os = await (await staffFetch('api/orders?status=open&view=kitchen')).json()
        if (cancelled) return
        setOrders(os)
      } catch {}
    }
    tick()
    const id = setInterval(tick, 3000)
    return () => { cancelled = true; clearInterval(id) }
  }, [])

  async function markDone(id) {
    await staffFetch(`/api/orders/${id}/complete`, { method: 'POST' })
    setOrders(orders.filter(o=>o.id!==id))
  }

  return (
    <div className="panel">
      <h2>Küchen-Tickets</h2>
      {orders.map(o => {
        // Group items by category
        const grouped = {}
        if (o.items && Array.isArray(o.items)) {
          o.items.forEach(it => {
            const catName = it.category || '— Sonstige —'
            if (!grouped[catName]) grouped[catName] = []
            grouped[catName].push(it)
          })
        }
        const categories = Object.entries(grouped)
        return (
          <div key={o.id} className="ticket">
            <div>Bestellung #{o.id} — {o.waiter ? `Bedienung: ${o.waiter} — ` : ''}Tisch {o.table_number} — {o.total.toFixed(2)}€</div>
            {categories.map(([catName, catItems]) => (
              <div key={catName} style={{marginBottom: 12}}>
                <div style={{fontWeight: 600, fontSize: 12, color: '#666', marginBottom: 6}}>{catName}</div>
                <ul>
                  {catItems && catItems.map(it => (
                    <li key={it.id}>
                      <div>
                        {it.qty}× {it.name}
                        {it.notes && <div className="ticket-note">→ {it.notes}</div>}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <button className="btn btn-success" onClick={() => markDone(o.id)}>Erledigt</button>
          </div>
        )
      })}
    </div>
  )
}

function Service() {
  const [tables, setTables] = useState([])
  const [table, setTable] = useState('')
  const [items, setItems] = useState([])
  const [selected, setSelected] = useState(new Set())
  const [paying, setPaying] = useState(false)

  useEffect(() => {
    staffFetch('api/tables').then(r=>r.json()).then(setTables)
  }, [])

  useEffect(() => {
    if (!table) { setItems([]); setSelected(new Set()); return }
    staffFetch(`/api/tables/${encodeURIComponent(table)}/items`).then(r=>r.json()).then(rows => { 
      setItems(rows); 
      setSelected(new Set()) 
    })
  }, [table])

  function toggle(id) {
    setSelected(s => { const c = new Set([...s]); if (c.has(id)) c.delete(id); else c.add(id); return c; })
  }

  const allSelected = items.length > 0 && items.every(it => selected.has(it.id))

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(items.map(it => it.id)))
  }

  const total = items.reduce((sum, it) => selected.has(it.id) ? sum + it.price : sum, 0)

  async function paySelected() {
    const ids = Array.from(selected)
    // Doppeltippen würde bei Teilmengen eine zweite Einheit bezahlen
    if (!table || ids.length === 0 || paying) return
    setPaying(true)
    try {
      const res = await staffFetch(`/api/tables/${encodeURIComponent(table)}/pay-items`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ itemIds: ids }) })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        alert(data.error || 'Bezahlen fehlgeschlagen')
      }
      // reload items
      const rows = await (await staffFetch(`/api/tables/${encodeURIComponent(table)}/items`)).json()
      setItems(rows); setSelected(new Set())
    } catch {
      alert('Bezahlen fehlgeschlagen')
    } finally {
      setPaying(false)
    }
  }

  if (!table) {
    return (
      <InlineTableGrid
        tables={tables}
        value={table}
        onSelect={setTable}
        title="Bezahlen — Tisch wählen"
        subtitle="Tippe auf einen Tisch, um offene Posten zu sehen."
      />
    )
  }

  return (
    <div>
      <TableHeaderChip value={table} onChange={setTable} />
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
          <button className="btn btn-primary" onClick={paySelected} disabled={selected.size===0 || paying}>Bezahlen</button>
        </div>
      </div>
    </div>
  )
}

function GuestOrder({ tableNumber }) {
  const [enabled, setEnabled] = useState(null) // null = loading
  const [menu, setMenu] = useState([])
  const [name, setName] = useState('')
  const [cart, setCart] = useState([])
  const [editingItem, setEditingItem] = useState(null)
  const [optionRequired, setOptionRequired] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(null)

  useEffect(() => {
    load().catch(() => setEnabled(false))
  }, [])

  async function load() {
    const [settings, newMenu] = await Promise.all(['/api/settings', '/api/menu'].map(url => fetch(url).then(r => r.ok ? r.json() : Promise.reject())))
    setMenu(newMenu)
    setOptionRequired(!!settings.optionRequired)
    setEnabled(!!settings.guestOrderingEnabled)
  }

  function addItem(menuItem) {
    if (menuItem.variants?.length > 0 || menuItem.noteOptions?.length > 0) {
      const item = { id: menuItem.id, name: menuItem.name, price: menuItem.price, qty: 1, notes: '', noteOptions: menuItem.noteOptions, variants: menuItem.variants }
      setEditingItem({ newItem: item })
      return
    }
    setCart(c => {
      const idx = c.findIndex(it => it.id === menuItem.id && (it.notes || '') === '')
      if (idx >= 0) return c.map((it, i) => i === idx ? { ...it, qty: it.qty + 1 } : it)
      return [...c, { id: menuItem.id, name: menuItem.name, price: menuItem.price, qty: 1, notes: '', noteOptions: menuItem.noteOptions || [] }]
    })
  }

  function removeItem(idx) { setCart(c => c.filter((_, i) => i !== idx)) }
  function startEditNotes(idx) { setEditingItem({ index: idx }) }

  function saveNotes({ notes, variant, price }) {
    if (editingItem === null) return
    if (editingItem.newItem) {
      const itemWithNotes = { ...editingItem.newItem, notes, variant, price }
      setCart(c => {
        const idx = c.findIndex(it => it.id === itemWithNotes.id && it.variant === itemWithNotes.variant && (it.notes || '') === (itemWithNotes.notes || ''))
        if (idx >= 0) return c.map((it, i) => i === idx ? { ...it, qty: it.qty + 1 } : it)
        return [...c, itemWithNotes]
      })
    } else {
      setCart(c => c.map((it, i) => i === editingItem.index ? { ...it, notes, variant, price } : it))
    }
    setEditingItem(null)
  }

  async function submit() {
    if (!name.trim() || cart.length === 0) return
    setSubmitting(true)
    try {
      const grouped = []
      for (const i of cart) {
        const k = grouped.findIndex(g => g.id === i.id && g.variant === i.variant && (g.notes || '') === (i.notes || ''))
        if (k >= 0) grouped[k].qty += i.qty
        else grouped.push({ id: i.id, qty: i.qty, notes: i.notes, variant: i.variant })
      }
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tableNumber, items: grouped, guest: true, customerName: name.trim() })
      })
      const data = await res.json()
      if (!res.ok) { load().catch(() => {}); alert(data.error || 'Bestellung fehlgeschlagen'); return }
      setDone({ id: data.id, total: data.total })
      setCart([])
    } catch {
      alert('Bestellung fehlgeschlagen')
    } finally {
      setSubmitting(false)
    }
  }

  const total = cart.reduce((s, it) => s + it.price * it.qty, 0)

  return (
    <div className="app guest-app">
      <header>
        <div className="bar container">
          <div className="logo-section">
            <img src={logo} alt="RIKER Bildmarke" className="logo-image" />
            <div className="logo-text">
              <div className="logo-title">RIKER</div>
              <div className="logo-subtitle"><span>Bestellung für Tisch {tableNumber}</span></div>
            </div>
          </div>
        </div>
      </header>
      <main className="page container">
        {enabled === null && <div className="panel"><div className="muted">Lädt…</div></div>}

        {enabled === false && (
          <div className="panel guest-notice">
            <h2>Bestellung derzeit nicht möglich</h2>
            <div className="muted">Die Selbstbestellung ist momentan nicht aktiviert. Bitte wende dich an das Personal.</div>
          </div>
        )}

        {enabled && done && (
          <div className="panel guest-notice">
            <h2>Vielen Dank, {name}! 🎉</h2>
            <div>Deine Bestellung <strong>#{done.id}</strong> für Tisch {tableNumber} wurde aufgenommen.</div>
            <div className="total">Summe: {Number(done.total || 0).toFixed(2)}€</div>
            <button className="btn btn-primary btn-block" style={{ marginTop: 12 }} onClick={() => setDone(null)}>Weitere Bestellung aufgeben</button>
          </div>
        )}

        {enabled && !done && (
          <div>
            <div className="panel">
              <label htmlFor="guest-name">Dein Name</label>
              <input
                id="guest-name"
                type="text"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="z.B. Anna"
                style={{ marginTop: 6 }}
              />
              <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Erscheint auf dem Bon als „GAST {name || '…'}".</div>
            </div>
            <div className="layout">
              <MenuGrid menu={menu} onAddItem={addItem} />
              <div className="panel" style={{ minWidth: 280 }}>
                <h2>Deine Bestellung</h2>
                <ul>
                  {cart.map((it, idx) => (
                    <li key={idx}>
                      <div style={{ flex: 1 }}>
                        {it.qty}× {cartLine(it).name}
                        <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{(it.price * it.qty).toFixed(2)}€</div>
                        {cartLine(it).notes && <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{cartLine(it).notes}</div>}
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button className="btn btn-ghost btn-sm" onClick={() => startEditNotes(idx)} title="Notizen">✏️</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => removeItem(idx)}>✕</button>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="total">Summe: {total.toFixed(2)}€</div>
                <button className="btn btn-primary btn-block" disabled={cart.length === 0 || !name.trim() || submitting} onClick={submit}>
                  {submitting ? 'Wird gesendet…' : 'Bestellung abschicken'}
                </button>
                {!name.trim() && <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>Bitte zuerst deinen Namen eingeben.</div>}
              </div>
            </div>
          </div>
        )}
        <LegalLinks />
      </main>

      {editingItem && (
        <EditNotesModal
          item={editingItem.newItem ? editingItem.newItem : cart[editingItem.index]}
          menu={menu}
          optionRequired={optionRequired}
          onCancel={() => setEditingItem(null)}
          onSave={saveNotes}
        />
      )}
    </div>
  )
}
