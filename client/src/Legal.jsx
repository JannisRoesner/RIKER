import React, { useEffect, useState } from 'react'
import logo from './bildmarke.png'

function useLegal() {
  const [legal, setLegal] = useState(null)
  useEffect(() => {
    fetch('/api/legal').then(r => (r.ok ? r.json() : Promise.reject())).then(setLegal).catch(() => setLegal({}))
  }, [])
  return legal
}

// Öffnet in einem neuen Tab, damit Warenkorb und Eingaben erhalten bleiben
export function LegalLinks() {
  const legal = useLegal()
  return (
    <nav className="legal-links" aria-label="Rechtliches">
      {legal?.imprintUrl && <a href={legal.imprintUrl} target="_blank" rel="noopener noreferrer">Impressum</a>}
      <a href="/datenschutz" target="_blank" rel="noopener">Datenschutz</a>
    </nav>
  )
}

// Beschreibt, was RIKER speichert. Bei Änderungen an Bestelldaten, Cookies,
// Bremsen oder Bons muss dieser Text mitgeändert werden.
export function PrivacyPage() {
  const legal = useLegal()
  useEffect(() => { document.title = 'Datenschutz – RIKER' }, [])

  return (
    <div className="app">
      <header>
        <div className="bar container">
          <div className="logo-section">
            <img src={logo} alt="RIKER Bildmarke" className="logo-image" />
            <div className="logo-text"><div className="logo-title">RIKER</div></div>
          </div>
        </div>
      </header>
      <main className="page container">
        <article className="panel legal-page">
          <h1>Datenschutzerklärung</h1>
          <p>Diese Erklärung gilt für das Kassensystem RIKER unter dieser Adresse. Sie beschreibt, welche personenbezogenen Daten RIKER verarbeitet, wenn du als Gast bestellst oder als Bedienung damit arbeitest.</p>

          <h2>Verantwortlich</h2>
          {legal && (legal.controller
            ? <p className="legal-text">{legal.controller}</p>
            : <p>Verantwortlich ist der Veranstalter, der diese Kasse betreibt. Bitte wende dich an das Personal vor Ort.</p>)}
          {legal?.imprintUrl && <p><a href={legal.imprintUrl} target="_blank" rel="noopener noreferrer">Zum Impressum</a></p>}

          <h2>Aufruf der Seite</h2>
          <p>Beim Aufruf überträgt dein Browser technisch notwendige Daten an den Server, zum Beispiel deine IP-Adresse. RIKER selbst schreibt keine Zugriffsprotokolle.</p>
          <p>Bei Anmeldeversuchen und Gast-Bestellungen merkt sich RIKER die IP-Adresse für wenige Minuten im Arbeitsspeicher (bei IPv6 nur den vorderen Teil), um massenhafte Anfragen und das Durchprobieren von Passwörtern zu bremsen. Rechtsgrundlage ist unser berechtigtes Interesse an einem sicheren Betrieb (Art. 6 Abs. 1 Buchst. f DSGVO).</p>
          {legal?.hosting && (
            <>
              <h3>Hosting und Server-Protokolle</h3>
              <p className="legal-text">{legal.hosting}</p>
            </>
          )}

          <h2>Bestellungen von Gästen</h2>
          <p>Wenn du selbst über RIKER bestellst, speichern wir:</p>
          <ul>
            <li>den Namen, den du eingibst</li>
            <li>die Tischnummer</li>
            <li>die bestellten Artikel mit Menge, Preis und deinen Notizen</li>
            <li>den Zeitpunkt der Bestellung und ob sie erledigt und bezahlt ist</li>
          </ul>
          <p>Wir brauchen diese Angaben, um deine Bestellung zuzubereiten, an den Tisch zu bringen und abzurechnen. Der Name steht auch auf dem Bon. Es muss nicht dein voller Name sein, ein Vorname oder Spitzname genügt. Ohne Namen kannst du nicht selbst über RIKER bestellen, aber jederzeit beim Personal. Bitte schreibe keine sensiblen Angaben, etwa zu deiner Gesundheit, in die Notizen und sprich dafür das Personal an.</p>
          <p>Rechtsgrundlage ist die Erfüllung deiner Bestellung (Art. 6 Abs. 1 Buchst. b DSGVO).</p>

          <h2>Bedienungen</h2>
          <p>Bedienungen geben einen Namen ein. Er wird im Browser des Geräts und auf dem Server gespeichert und mit jeder Bestellung an RIKER übertragen, damit Küche und Kasse Rückfragen zuordnen können. Er steht auf dem Bon und in den Auswertungen der Kasse. Rechtsgrundlage ist unser berechtigtes Interesse an einem geordneten Ablauf (Art. 6 Abs. 1 Buchst. f DSGVO).</p>

          <h2>Cookies und Speicher im Browser</h2>
          <p>Wer nur als Gast bestellt, bekommt von RIKER kein Cookie. Gespeichert wird nur, was für die Kasse technisch nötig ist oder was Bedienungen selbst einstellen:</p>
          <ul>
            <li><strong>connect.sid</strong> (Cookie): hält die Anmeldung von Bedienungen und Administratoren. Es entsteht erst beim Anmelden und gilt 90 Tage bei Anmeldung mit PIN und 7 Tage bei Anmeldung mit Admin-Passwort.</li>
            <li><strong>riker_profile</strong> (Cookie): eine zufällige Kennung, mit der RIKER den Namen und die Einstellungen der Bedienung auf diesem Gerät wiederfindet. Es entsteht erst nach dem Anmelden und gilt 400 Tage ab dem letzten Aufruf. Danach löscht RIKER auch die Angaben auf dem Server.</li>
            <li><strong>riker-profile</strong> (lokaler Speicher): derselbe Name und dieselben Einstellungen, also Thekenmodus, Artikelfarben und eigene Knopffarben, Knöpfe für Artikel mit Auswahl, Reihenfolge der Artikel und wann die Anleitung zuletzt gezeigt wurde. Er bleibt auf dem Gerät, bis der Browser-Speicher gelöscht wird.</li>
          </ul>
          <p>Eine Einwilligung ist dafür nicht nötig (§ 25 Abs. 2 Nr. 2 TDDDG). RIKER verwendet kein Tracking, keine Werbung und keine Inhalte von fremden Servern.</p>

          <h2>Wer die Daten bekommt</h2>
          <p>Bestellungen sehen die Bedienungen, die Küche und die Administratoren der Kasse. Zum Drucken der Bons ruft das Druckprogramm des Veranstalters sie ab. RIKER gibt sie nicht an andere Dienste weiter. Technische Dienstleister, die den Server betreiben, können im Rahmen ihres Auftrags Zugriff haben.</p>

          <h2>Wie lange wir speichern</h2>
          {legal?.retention
            ? <p className="legal-text">{legal.retention}</p>
            : <p>Bestellungen bleiben gespeichert, bis der Veranstalter die Kasse nach der Abrechnung zurücksetzt. Dabei werden alle Bestellungen und Bon-Dateien in RIKER gelöscht. Gedruckte Bons und heruntergeladene Berichte sind davon nicht erfasst.</p>}
          <p>Soweit für Abrechnungsunterlagen gesetzliche Aufbewahrungspflichten gelten, bewahren wir sie für deren Dauer auf (Art. 6 Abs. 1 Buchst. c DSGVO).</p>

          <h2>Deine Rechte</h2>
          <p>Du kannst Auskunft über deine Daten verlangen (Art. 15 DSGVO), sie berichtigen (Art. 16) oder löschen lassen (Art. 17), ihre Verarbeitung einschränken lassen (Art. 18) und sie in einem gängigen Format erhalten (Art. 20). Wende dich dafür an die oben genannte Stelle. Hilfreich sind Tischnummer, Name und ungefähre Uhrzeit der Bestellung, damit wir sie finden.</p>
          <p><strong>Widerspruchsrecht:</strong> Soweit wir Daten auf Grundlage unseres berechtigten Interesses verarbeiten, kannst du dem aus Gründen, die sich aus deiner besonderen Situation ergeben, jederzeit widersprechen (Art. 21 DSGVO).</p>
          <p>Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren (Art. 77 DSGVO), zum Beispiel an deinem Wohnort oder am Sitz des Veranstalters.</p>
          <p>Eine automatisierte Entscheidungsfindung oder ein Profiling findet nicht statt.</p>
        </article>
      </main>
    </div>
  )
}

const EMPTY = { imprintUrl: '', controller: '', hosting: '', retention: '' }

export function LegalPanel({ staffFetch }) {
  const [form, setForm] = useState(null)
  const [saved, setSaved] = useState(EMPTY)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetch('/api/legal').then(r => (r.ok ? r.json() : Promise.reject()))
      .then(d => { setForm(d); setSaved(d) })
      .catch(() => setMessage('Angaben konnten nicht geladen werden. Bitte die Seite neu laden.'))
  }, [])

  async function save(e) {
    e.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      const res = await staffFetch('/api/admin/legal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      const data = await res.json()
      if (res.ok) { setForm(data); setSaved(data) }
      setMessage(res.ok ? 'Gespeichert.' : data.error || 'Speichern fehlgeschlagen')
    } catch {
      setMessage('Speichern fehlgeschlagen')
    } finally {
      setBusy(false)
    }
  }

  const field = (name) => ({
    id: `legal-${name}`,
    value: form[name],
    onChange: e => setForm(f => ({ ...f, [name]: e.target.value }))
  })
  const missing = [!saved.imprintUrl && 'Impressum-Link', !saved.controller && 'Verantwortlicher'].filter(Boolean)

  return (
    <div className="panel">
      <h3>Impressum und Datenschutz</h3>
      <p className="muted" style={{ marginTop: 0 }}>
        {form && missing.length > 0 && <strong>Fehlt noch: {missing.join(' und ')}. </strong>}
        Die Links stehen auf der Anmeldeseite, der Gastseite und am Ende jeder Kassenseite. <a href="/datenschutz" target="_blank" rel="noopener">Datenschutzseite ansehen</a>
      </p>
      {form && (
        <form className="legal-form" onSubmit={save}>
          <label htmlFor="legal-imprintUrl">Link zum Impressum</label>
          <input type="text" inputMode="url" placeholder="https://www.example.de/impressum" maxLength={500} {...field('imprintUrl')} />
          <label htmlFor="legal-controller">Verantwortlicher (Name, Anschrift, E-Mail)</label>
          <textarea rows={4} maxLength={1000} placeholder={'Musterverein e. V.\nMusterstraße 1, 12345 Musterstadt\nvorstand@example.de'} {...field('controller')} />
          <label htmlFor="legal-hosting">Hosting und Server-Protokolle (optional)</label>
          <textarea rows={3} maxLength={1000} placeholder="Wer betreibt den Server, und wie lange speichert der Webserver IP-Adressen?" {...field('hosting')} />
          <label htmlFor="legal-retention">Speicherdauer der Bestellungen (optional)</label>
          <textarea rows={3} maxLength={1000} placeholder="Leer: Bestellungen bleiben gespeichert, bis die Kasse zurückgesetzt wird." {...field('retention')} />
          <button type="submit" className="btn btn-primary" disabled={busy}>Speichern</button>
        </form>
      )}
      {message && <p className="muted" role="status">{message}</p>}
    </div>
  )
}
