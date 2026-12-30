import React, { useEffect, useRef, useState } from 'react'
import { Cart, EditNotesModal, InlineTableGrid, MenuGrid, PayPanel, useCart } from './OrderParts'
import { ChoicePref, ColorPref, SortPref } from './Preferences'
import { isSplit } from './profile'

// Übungsdaten: Die Anleitung schickt nichts an den Server, nur die eigenen
// Einstellungen am Ende gelten wirklich.
const COLA = { id: 1, name: 'Cola', price: 2.5, color: '#b91c1c' }
const ROLL = { id: 4, name: 'Brötchen', price: 3, color: '#f59e0b', variants: [{ name: 'Käse', price: 3 }, { name: 'Lachs', price: 4.5 }] }
const DEMO_MENU = [
  { id: 1, name: 'Getränke', items: [COLA, { id: 2, name: 'Weißherbst', price: 4.5, color: '#f9a8d4' }] },
  { id: 2, name: 'Speisen', items: [ROLL, { id: 5, name: 'Brezel', price: 2 }] }
]
const DEMO_TABLES = ['1', '2', '3', '4', '5', '6', '7', 'Theke'].map((number, id) => ({ id, number }))
const DEMO_BILL = [
  { id: 'a', order_id: 12, name: 'Cola', price: 2.5 },
  { id: 'b', order_id: 12, name: 'Brötchen Lachs', price: 4.5 },
  { id: 'c', order_id: 14, name: 'Weißherbst', price: 4.5 }
]

const STEPS = [
  { title: 'Kurze Anleitung', Step: Intro },
  { title: 'Tisch wählen', practice: true, Step: TableStep },
  { title: 'Bestellen', practice: true, Step: OrderStep },
  { title: 'Bezahlen', practice: true, Step: PayStep },
  { title: 'Artikel mit Auswahl', Step: ChoiceStep },
  { title: 'Farbige Knöpfe', Step: ColorStep },
  { title: 'Reihenfolge der Artikel', Step: SortStep },
  { title: 'Alles bereit', Step: Done }
]

export default function Tour({ menu, optionRequired, profile, onChange, onClose }) {
  const [index, setIndex] = useState(0)
  const [table, setTable] = useState('5')
  // Übungsschritte heben „Weiter“ erst hervor, wenn die Übung geschafft ist
  const [done, setDone] = useState(false)
  const bodyRef = useRef(null)
  const { title, practice, Step } = STEPS[index]
  const last = index === STEPS.length - 1

  function go(to) {
    setIndex(to)
    setDone(false)
  }

  useEffect(() => { bodyRef.current.scrollTop = 0 }, [index])

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="Anleitung">
      <div className="tour-head">
        <div className="tour-progress" aria-hidden="true">
          {STEPS.map((s, i) => <span key={s.title} className={i <= index ? 'active' : ''} />)}
        </div>
        <div className="tour-title">
          <h2>{title}</h2>
          {practice && <span className="badge experimental">Übung</span>}
          {!last && <button className="btn btn-ghost btn-sm" onClick={onClose}>Überspringen</button>}
        </div>
      </div>
      <div className="tour-body" ref={bodyRef}>
        <Step key={index} menu={menu} optionRequired={optionRequired} profile={profile} onChange={onChange} table={table}
          onTable={number => { setTable(number); go(index + 1) }} onDone={() => setDone(true)} />
      </div>
      <div className="tour-nav">
        {index > 0 && <button className="btn btn-ghost" onClick={() => go(index - 1)}>Zurück</button>}
        <button className={`btn ${practice && !done ? 'btn-secondary' : 'btn-primary'}`} onClick={() => last ? onClose() : go(index + 1)}>
          {last ? 'Loslegen' : index === 0 ? 'Anleitung starten' : 'Weiter'}
        </button>
      </div>
    </div>
  )
}

// Bleibt beim Scrollen oben stehen
function Hint({ children }) {
  return <p className="tour-hint" role="status">{children}</p>
}

function Intro({ profile }) {
  return (
    <div className="tour-text">
      <p>Hallo {profile.waiter}! Hier übst du kurz das Bestellen und Bezahlen und stellst die Knöpfe so ein, wie du sie magst.</p>
      <p>Bei den Übungen wird nichts wirklich bestellt oder bezahlt.</p>
    </div>
  )
}

function TableStep({ onTable }) {
  return (
    <>
      <Hint>Jede Bestellung beginnt mit dem Tisch. Tippe auf einen Tisch.</Hint>
      <InlineTableGrid tables={DEMO_TABLES} onSelect={onTable} subtitle="" />
    </>
  )
}

function OrderStep({ profile, table, onDone }) {
  const { cart, addItem, removeItem, editItem, editing, cancelEdit, saveEdit } = useCart()
  const [sent, setSent] = useState(false)
  const cartRef = useRef(null)
  const has = item => cart.some(line => line.id === item.id)
  const next = !has(COLA) ? COLA : !has(ROLL) ? ROLL : null
  const ready = next === null

  // Auf dem Handy steht die Bestellung unter den Artikeln
  useEffect(() => {
    if (ready) cartRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [ready])

  if (sent) {
    return (
      <div className="tour-text">
        <p><i className="fa-solid fa-circle-check tour-ok" aria-hidden="true" /> Geschafft! Eine echte Bestellung geht jetzt an Küche und Theke, und du bist wieder bei den Tischen.</p>
      </div>
    )
  }

  return (
    <>
      <Hint>
        {next === COLA && 'Tippe auf „Cola“. Jeder Tipp legt ein Stück in die Bestellung.'}
        {next === ROLL && 'Beim Brötchen gibt es eine Auswahl. Tippe darauf, wähle Käse oder Lachs und speichere.'}
        {ready && 'Prüfe die Bestellung: ✏️ für eine Notiz, ✕ zum Entfernen. Dann abschicken.'}
      </Hint>
      <div className="layout">
        <MenuGrid menu={DEMO_MENU} onAddItem={addItem} showColors={profile.itemColors} pulseId={next?.id} />
        <div ref={cartRef} className={ready ? 'pulse-submit' : ''}>
          <Cart items={cart} table={table} onRemove={removeItem} onEditNotes={editItem} onSubmit={() => { setSent(true); onDone() }} />
        </div>
      </div>
      {editing && <EditNotesModal item={editing} menu={DEMO_MENU} optionRequired={false} onCancel={cancelEdit} onSave={saveEdit} />}
    </>
  )
}

function PayStep({ table, onDone }) {
  const [items, setItems] = useState(DEMO_BILL)

  function pay(ids) {
    setItems(rest => rest.filter(it => !ids.includes(it.id)))
    onDone()
  }

  return (
    <>
      <Hint>
        {items.length === DEMO_BILL.length && `Tisch ${table} zahlt. Tippe an, was der Gast übernimmt, oder auf „Alles auswählen“. Dann „Bezahlen“.`}
        {items.length < DEMO_BILL.length && items.length > 0 && 'Bezahlt! Der Rest bleibt offen, so kann jeder Gast einzeln zahlen.'}
        {items.length === 0 && 'Bezahlt! Der Tisch ist abgerechnet.'}
      </Hint>
      <p className="muted">In der Kasse findest du das im Menü unter „Bezahlen“.</p>
      <PayPanel items={items} onPay={pay} />
    </>
  )
}

function ColorStep({ menu, optionRequired, profile, onChange }) {
  return (
    <>
      <Hint>
        {!profile.itemColors && 'Schalte die Farben ein, wenn du Artikel daran schneller erkennst.'}
        {profile.itemColors && 'Gib jedem Knopf die Farbe, die du dir merkst. Bei einzelnen Knöpfen geht das auch je Sorte.'}
      </Hint>
      <div className="panel"><ColorPref menu={menu} optionRequired={optionRequired} profile={profile} onChange={onChange} startOpen /></div>
    </>
  )
}

function ChoiceStep({ menu, profile, onChange }) {
  // Beim Entscheiden je Artikel zeigen die Schalter der echten Artikel, was gilt
  return (
    <>
      <Hint>Manche Artikel gibt es in mehreren Sorten. Wie möchtest du sie antippen?</Hint>
      {profile.choiceMode !== 'custom' && <Preview menu={[{ id: 1, name: 'So sieht es aus', items: [ROLL] }]} profile={profile} />}
      <div className="panel"><ChoicePref menu={menu} profile={profile} onChange={onChange} /></div>
    </>
  )
}

function SortStep({ menu, profile, onChange }) {
  return (
    <>
      <Hint>Hier legst du fest, was oben steht. Du kannst das auch später machen.</Hint>
      <div className="panel"><SortPref menu={menu} profile={profile} onChange={onChange} /></div>
    </>
  )
}

function Preview({ menu, profile }) {
  return (
    <div className="tour-preview" inert>
      <MenuGrid menu={menu} onAddItem={() => {}} showColors={profile.itemColors} isSplit={it => isSplit(profile, it)} />
    </div>
  )
}

function Done() {
  return (
    <div className="tour-text">
      <p>Dein Name und deine Einstellungen sind auf diesem Gerät gespeichert.</p>
      <p>Stehst du fest an der Theke? Schalte unter „Meine Ansicht“ den Thekenmodus ein, dann musst du keinen Tisch mehr wählen.</p>
      <p>Ändern kannst du alles im Menü unter „Meine Ansicht“. Dort startest du auch diese Anleitung noch einmal.</p>
    </div>
  )
}
