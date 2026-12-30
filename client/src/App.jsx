import React, { useEffect, useRef, useState } from 'react'
import logo from './bildmarke.png'
import Admin, { CategoryKindsSetup } from './Admin'
import { LegalLinks, PrivacyPage } from './Legal'
import { Cart, EditNotesModal, InlineTableGrid, MenuGrid, PayPanel, TableHeaderChip, orderLines, useCart } from './OrderParts'
import Preferences from './Preferences'
import Tour from './Tour'
import { isSplit, sortMenu, useProfile } from './profile'
import { cartLine, staffFetch } from './shared'

function WaiterLoginModal({ onWaiterSet }) {
  const [name, setName] = useState('')

  function handleSubmit(e) {
    e.preventDefault()
    if (name.trim()) {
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
  const [renaming, setRenaming] = useState(false)
  const [table, setTable] = useState('')
  const [menu, setMenu] = useState([])
  const { cart, clear: clearCart, addItem, removeItem, editItem, editing, cancelEdit, saveEdit } = useCart()
  const [settings, setSettings] = useState(null) // null = noch nicht geladen
  const [tourOpen, setTourOpen] = useState(false)
  const [view, setView] = useState('order')
  const [tables, setTables] = useState([])
  const [navOpen, setNavOpen] = useState(false)
  const [adminAuthenticated, setAdminAuthenticated] = useState(false)
  const [staffAuthenticated, setStaffAuthenticated] = useState(null) // null = wird geprüft
  const [pinSet, setPinSet] = useState(true)
  const [adminVersion, setAdminVersion] = useState(0) // lädt den Admin-Bereich neu
  const { profile, updateProfile, profileReady } = useProfile(!!staffAuthenticated)
  const { waiter, fixedTable } = profile
  const orderTable = fixedTable || table
  // Im Admin-Bereich umbenannt oder gelöscht
  const fixedTableMissing = !!fixedTable && tables.length > 0 && !tables.some(t => t.number === fixedTable)
  const optionRequired = !!settings?.optionRequired
  const showWaiterModal = renaming || (profileReady && !waiter)
  const tourChecked = useRef(false)

  useEffect(() => {
    fetch('api/auth/status').then(r => r.json()).then(applyLogin).catch(() => setStaffAuthenticated(false))

    const onExpired = () => { setAdminAuthenticated(false); setStaffAuthenticated(false) }
    window.addEventListener('riker-session-expired', onExpired)
    return () => window.removeEventListener('riker-session-expired', onExpired)
  }, [])

  // Bei jedem Wechsel auf „Bestellen“ neu laden, damit Änderungen aus dem Admin-Bereich ankommen
  useEffect(() => {
    if (!staffAuthenticated || (view !== 'order' && view !== 'prefs')) return
    staffFetch('api/tables').then(r => r.ok ? r.json() : Promise.reject()).then(setTables).catch(() => {})
  }, [staffAuthenticated, view])

  // Bei jedem neuen Tisch, damit auch dauerhaft offene Geräte Änderungen mitbekommen
  useEffect(() => {
    if (staffAuthenticated && (view === 'order' || view === 'prefs')) loadMenu()
  }, [staffAuthenticated, view, table])

  // Anleitung beim ersten Aufruf und danach alle X Tage (Admin → Einstellungen).
  // Nur einmal je Aufruf der Seite, damit sie nie mitten im Kassieren erscheint.
  useEffect(() => {
    if (tourChecked.current || !staffAuthenticated || !profileReady || !waiter || !settings) return
    tourChecked.current = true
    const { tourSeenAt } = profile
    const days = settings.tourRepeatDays
    if (!tourSeenAt || (days > 0 && Date.now() - tourSeenAt > days * 24 * 60 * 60 * 1000)) setTourOpen(true)
  }, [staffAuthenticated, profileReady, waiter, settings])

  function loadMenu() {
    fetch('api/menu').then(r => r.ok ? r.json() : Promise.reject()).then(setMenu).catch(() => {})
    fetch('api/settings').then(r => r.ok ? r.json() : Promise.reject()).then(setSettings).catch(() => {})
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
    updateProfile({ waiter: name })
    setRenaming(false)
  }

  function openTour() {
    setNavOpen(false)
    setTourOpen(true)
  }

  function closeTour() {
    updateProfile({ tourSeenAt: Date.now() })
    setTourOpen(false)
    setView('order')
  }

  // Der Warenkorb gehört zum bisherigen Tisch und darf nicht am neuen landen
  function confirmTableChange() {
    if (cart.length > 0) {
      const ok = confirm('Tisch wechseln? Der aktuelle Warenkorb wird geleert.')
      if (!ok) return false;
      clearCart()
    }
    return true
  }

  function changeTable(newTable) {
    if (newTable !== table && confirmTableChange()) setTable(newTable)
  }

  function changeFixedTable(number) {
    if (number === fixedTable || !confirmTableChange()) return
    setTable('')
    updateProfile({ fixedTable: number })
  }

  function changeView(v) {
    setView(v)
    setNavOpen(false)
  }

  async function submitOrder() {
    const body = { tableNumber: orderTable, items: orderLines(cart), waiter }
    const res = await staffFetch('api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) { loadMenu(); alert(data.error || 'Bestellung fehlgeschlagen'); return }
    alert('Bestellung gesendet — Nr. ' + data.id + '\nSumme: ' + data.total.toFixed(2) + '€' + (data.paid ? '\n\nAutomatisch als bezahlt markiert. Bitte jetzt kassieren!' : ''))
    clearCart()
    // Nach dem Abschicken Tisch automatisch leeren
    setTable('')
    // Im Thekenmodus wechselt der Tisch nie, das Menü soll trotzdem aktuell bleiben
    if (fixedTable) loadMenu()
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
                <button className="btn btn-ghost btn-sm" onClick={() => setRenaming(true)} title="Namen ändern">✏️</button>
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
            <button className={`tab ${view==='prefs'?'active':''}`} onClick={() => changeView('prefs')} title="Meine Ansicht" aria-label="Meine Ansicht">
              <i className="fa-solid fa-sliders" aria-hidden="true" /> <span className="nav-text">Meine Ansicht</span>
            </button>
          </nav>
        </div>
      </header>
      <main className="page container">
        {view === 'order' && (
          <div>
            {fixedTableMissing ? (
              <div className="panel">
                <h2>„{fixedTable}“ gibt es nicht mehr</h2>
                <p className="muted">Der Thekenmodus ist an, aber der Tisch wurde umbenannt oder gelöscht.</p>
                <button className="btn btn-primary" onClick={() => changeView('prefs')}>Thekenmodus anpassen</button>
              </div>
            ) : orderTable ? (
              <div>
                {fixedTable ? (
                  <div className="table-chip">
                    <div className="table-chip-info">
                      <span className="muted">Thekenmodus</span>
                      <strong className="table-chip-num">{fixedTable}</strong>
                    </div>
                    <span className="muted counter-note">Alle Bestellungen gehen hierhin</span>
                  </div>
                ) : <TableHeaderChip value={table} onChange={changeTable} />}
                <div className="layout">
                  <MenuGrid
                    menu={sortMenu(menu, profile.itemOrder)}
                    onAddItem={addItem}
                    showColors={profile.itemColors}
                    buttonColors={profile.buttonColors}
                    isSplit={it => isSplit(profile, it)}
                    optionRequired={optionRequired}
                  />
                  <Cart items={cart} onRemove={removeItem} onEditNotes={editItem} onSubmit={submitOrder} table={orderTable} />
                </div>
              </div>
            ) : (
              <InlineTableGrid tables={tables} value={table} onSelect={changeTable} />
            )}
          </div>
        )}

        {view === 'kitchen' && <Kitchen />}
        {view === 'service' && <Service />}
        {view === 'prefs' && <Preferences tables={tables} onFixedTable={changeFixedTable} menu={menu} optionRequired={optionRequired} profile={profile} onChange={updateProfile} onStartTour={openTour} />}
        {view === 'admin' && (adminAuthenticated
          ? <Admin key={adminVersion} onRefreshMenu={loadMenu} onLogout={logout} />
          : <LoginDialog adminOnly onSuccess={applyLogin} />)}
        <LegalLinks />
      </main>

      {showWaiterModal && (
        <WaiterLoginModal onWaiterSet={handleWaiterSet} />
      )}

      {adminAuthenticated && !showWaiterModal && !tourOpen && <CategoryKindsSetup onSaved={() => setAdminVersion(v => v + 1)} />}

      {editing && <EditNotesModal item={editing} menu={menu} optionRequired={optionRequired} onCancel={cancelEdit} onSave={saveEdit} />}

      {tourOpen && !showWaiterModal && <Tour menu={menu} optionRequired={optionRequired} profile={profile} onChange={updateProfile} onClose={closeTour} />}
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
  const [paying, setPaying] = useState(false)

  useEffect(() => {
    staffFetch('api/tables').then(r=>r.json()).then(setTables)
  }, [])

  useEffect(() => {
    if (!table) { setItems([]); return }
    staffFetch(`/api/tables/${encodeURIComponent(table)}/items`).then(r=>r.json()).then(setItems)
  }, [table])

  async function pay(ids) {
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
      setItems(rows)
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
      <PayPanel items={items} onPay={pay} paying={paying} />
    </div>
  )
}

function GuestOrder({ tableNumber }) {
  const [enabled, setEnabled] = useState(null) // null = loading
  const [menu, setMenu] = useState([])
  const [name, setName] = useState('')
  const { cart, clear: clearCart, addItem, removeItem, editItem, editing, cancelEdit, saveEdit } = useCart()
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

  async function submit() {
    if (!name.trim() || cart.length === 0) return
    setSubmitting(true)
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tableNumber, items: orderLines(cart), guest: true, customerName: name.trim() })
      })
      const data = await res.json()
      if (!res.ok) { load().catch(() => {}); alert(data.error || 'Bestellung fehlgeschlagen'); return }
      setDone({ id: data.id, total: data.total })
      clearCart()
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
                        <button className="btn btn-ghost btn-sm" onClick={() => editItem(idx)} title="Notizen">✏️</button>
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

      {editing && <EditNotesModal item={editing} menu={menu} optionRequired={optionRequired} onCancel={cancelEdit} onSave={saveEdit} />}
    </div>
  )
}
