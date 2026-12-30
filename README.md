# RIKER – Registrierkassen-Interface für Karnevalssitzungen mit Echtzeit-Rückmeldungen

Eine schlanke Web‑Kasse für Sitzungen: Bestellungen aufnehmen, Küche koordinieren, selektiv bezahlen und Tages‑Reports — alles im Browser, optimiert für Touch.

## 🎯 Features

### Bestellen (mobil‑freundlich)
- Direkte Tischauswahl: Tisch-Raster wird sofort angezeigt, ein Tipp wählt den Tisch und öffnet die Bestellansicht (kein zusätzlicher „Tisch wählen"-Schritt). Aktiver Tisch wird als Chip mit „Ändern" angezeigt
- Kellnername optional erfassbar
- Artikel nach Kategorien gruppiert, Menge und Notizen (Sonderwünsche)
- Pro Artikel konfigurierbare Button-Farbe (im Admin) mit automatisch lesbarer Textfarbe
- Thekenmodus unter „Meine Ansicht“: Das Gerät bestellt fest für einen Tisch mit Namen, z. B. „Theke“. Nach dem Abschicken geht es direkt mit der nächsten Bestellung weiter, andere Tische sind beim Bestellen gesperrt. Bezahlen und Küche bleiben unverändert
- Eigene Knopffarben unter „Meine Ansicht“: Bedienungen geben jedem Artikel auf ihrem Gerät eine eigene Farbe, bei einzelnen Knöpfen auch je Sorte (z. B. „Brötchen Käse“ gelb, „Brötchen Lachs“ rosa). Ohne eigene Wahl gilt die Farbe aus dem Admin-Bereich
- Schalter „Farbige Knöpfe“ unter „Meine Ansicht“: Bedienungen können die eigenen Farben auf ihrem Gerät ausschalten, dann sind alle Artikel-Knöpfe neutral. Die Selbstbestellung der Gäste ist immer neutral
- „Meine Ansicht“ im Menü, je Bedienung und Gerät:
  - Reihenfolge der Artikel je Kategorie am Griff ziehen, nach Häufigkeit (Stückzahl in den letzten 300 Bestellungen) oder alphabetisch sortieren, oder die Standard-Reihenfolge übernehmen. Neue Artikel stehen am Ende ihrer Kategorie
  - Artikel mit Auswahl als Auswahlfenster, als einzelne Knöpfe („Brötchen Käse“, „Brötchen Lachs“) oder je Artikel entschieden
- Interaktive Anleitung mit Übungsdaten beim ersten Aufruf, danach alle 30 Tage (Admin → Einstellungen, 0 = nie wieder) und jederzeit unter „Meine Ansicht“
- Name und Ansicht liegen auf dem Server und bleiben auch, wenn der Browser seinen Speicher leert oder sich das Gerät abmeldet. Sie verfallen 400 Tage nach dem letzten Aufruf
- Auswahl pro Artikel (z. B. „Ketchup, Mayo" für Pommes), auf Wunsch als Pflichtauswahl oder mit eigenen Preisen (z. B. Brötchen mit Käse 3,00 €, mit Lachs 4,50 €)
- „Bestellung abschicken“: legt Order an, erzeugt Bon‑Datei und leert Tisch/Warenkorb

### Selbstbestellung durch Gäste (experimentell)
- Gäste öffnen `/<Tischnummer>` (z. B. `/5`) und gelangen zu einer kundenoptimierten Bestellansicht
- Namenseingabe erforderlich; Bestellungen werden auf dem Bon ausdrücklich als „GAST <Name>" ausgewiesen
- Im Admin-Bereich per Schalter an-/abschaltbar; bei deaktivierter Funktion werden Selbstbestellungen serverseitig abgelehnt

### Impressum und Datenschutz
- `/datenschutz` ist ohne Anmeldung erreichbar und beschreibt, welche Daten RIKER verarbeitet
- Links zu Impressum und Datenschutz auf der Anmeldeseite, der Gastseite und am Ende jeder Kassenseite
- Impressum-Link, Verantwortlicher, Hosting und Speicherdauer unter Admin → Einstellungen eintragen. Ohne Eintrag erscheint kein Impressum-Link
- Wer ändert, was RIKER speichert, muss den Text in `client/src/Legal.jsx` anpassen

### Küche
- Übersicht offener Bestellungen mit Auto‑Refresh (3 s)- Artikel nach Kategorien gruppiert für bessere Übersicht- Einzelne Bestellungen als „Erledigt“ markieren

### Service (Bezahlen)
- Alle offenen Positionen eines Tisches — zusammengeführt über alle Bestellungen
- Teilzahlungen: beliebige Einheiten auswählen; serverseitiges korrektes Splitten bei Teilmengen
- „Alles auswählen“, Summe und „Bezahlen“ stehen fest am unteren Bildschirmrand, auch bei langen Listen ohne Scrollen erreichbar

### Admin
- Fünf Bereiche: Übersicht, Produkte, Tische, Abrechnung, Einstellungen
- „Abmelden“ meldet das Gerät ganz ab, danach ist wieder PIN oder Admin-Passwort nötig
- Übersicht mit Live-Kennzahlen (Umsatz bezahlt/gesamt/offen, offene Bestellungen) und Grafiken: Umsatzverlauf (kumuliert), Top-Artikel — Auto-Refresh alle 15 s
- Stammdaten: Kategorien, Produkte (inkl. Auswahl und Button-Farbe), Tische
- Speisen oder Getränke: Bei jeder Kategorie wählt man, was sie ist (z. B. „Spirituosen“ sind Getränke). PDF-Bericht und Abrechnungszettel teilen den Umsatz danach auf, SPOCK2 verteilt damit die Bons. Nach dem Update fragt ein Popup im angemeldeten Admin-Gerät die bestehenden Kategorien ab, nichts wird automatisch zugeordnet. Bis dahin steht ihr Umsatz unter „Nicht zugeordnet“
- Tische: Einzeln oder als Bereich anlegen (z. B. „1-30"). Tische mit Namen (z. B. „Theke“) stehen wahlweise vor oder nach den Nummern
- Automatisch bezahlt (Admin → Tische): neue Bestellungen einzelner Tische (z. B. „Theke“) oder alle Bestellungen gelten sofort als bezahlt. Küche und SPOCK2 bekommen sie trotzdem. Selbstbestellungen von Gästen sind nur bei „Alle Bestellungen“ dabei
- Auswahl mit eigenen Preisen: Trägt man beim Produkt für einen Eintrag einen eigenen Preis ein, wählt man beim Bestellen genau einen. Einträge ohne eigenen Preis kosten den Produktpreis. Ohne eigene Preise sind auch mehrere möglich. Die Auswahl steht immer im Namen („Brötchen Lachs“, „Pommes Ketchup, Mayo“): im Warenkorb, auf Bon und SPOCK2, in Küche und Bezahlen. Nur frei eingetippte Notizen stehen darunter. Berichte zählen eine Auswahl nur mit eigenem Preis getrennt
- Pflichtauswahl (Admin → Produkte): Ist der Schalter an, lässt sich ein Artikel mit Auswahl erst speichern, wenn eine gewählt ist. Gilt für Kasse und Selbstbestellung, auch serverseitig. Notizen bleiben freiwillig. Standard: aus
- Reihenfolge (Admin → Produkte): Standard-Reihenfolge der Artikel für alle Bedienungen und die Selbstbestellung, ohne Eintrag alphabetisch. Eine eigene Reihenfolge unter „Meine Ansicht“ geht vor
- Angebotslisten (Admin → Produkte): z. B. „Prunksitzung“ und „Kinderfasching“ einmal zusammenstellen und per Knopf umschalten. Die aktive Liste bestimmt, was Kasse und Selbstbestellung anbieten. „Alle Produkte“ ist Standard. Neue Produkte stehen in jeder Liste, bis sie abgewählt werden. Bestellungen, Bezahlen, Berichte und SPOCK2 bleiben unberührt
- Produkte: Excel-Export/Import für schnelle Bulk-Bearbeitung. Eigene Preise stehen in der Spalte „Optionen“, z. B. `Käse, Lachs=4.50`. Die freiwillige Spalte „Bereich“ setzt den Bereich der Kategorie
- Preisliste als Word-Dokument (.docx) „Speisen und Getränke" mit Bildmarke als Hintergrund herunterladen
- Selbstbestellung durch Gäste (experimentell) per Schalter aktivieren/deaktivieren
- Reports (Tagesumsatz bezahlt, Bestellungen, verkaufte Artikel) zusätzlich in separatem Fenster
- „Kasse auf Null setzen“: löscht Bestellungen und lokale Bon‑Dateien (irreversibel)
- Passwortschutz: Admin-Bereich erfordert Anmeldung per `ADMIN_PASSWORD`

### Drucken
- Text‑Bons unter `prints/` mit Schema `order-<id>-<timestamp>.txt`
- Support für Client-Software die einen Bon-Druck realisiert

### Echtzeit
- Polling für Küchenansicht (3 s); keine externen Realtime‑Dienste notwendig

## 🗄️ Datenhaltung
- Persistenz über SQLite: `data/db.sqlite` (wird bei Start/Seed erstellt)
- DB‑Schema: `server/schema.sql` (Migrationen minimal gehalten)
- Bon‑Ablage: `prints/` (Dateien werden neu angelegt, nicht überschrieben)
- Docker: Named Volumes `riker-data` und `riker-prints` (persistent, portabel)

## 🚀 Installation & Betrieb

### Docker (empfohlen)

Mit Compose (nutzt Named Volumes für persistente Daten):
```powershell
docker compose up -d --build
```

Anwendung öffnen: http://localhost:3000

Admin-Passwort setzen (empfohlen, mindestens 12 Zeichen):
```powershell
$env:ADMIN_PASSWORD="dein-sicheres-passwort"
docker compose up -d --build
```
Dauerhaft geht das über eine Datei `.env` neben `docker-compose.yml` mit der Zeile `ADMIN_PASSWORD=dein-sicheres-passwort`.

- Ohne `ADMIN_PASSWORD` erzeugt RIKER beim ersten Start ein Passwort und schreibt es einmal ins Log: `docker logs riker`. „admin“ wird nicht mehr akzeptiert.
- Ein im Admin-Bereich geändertes Passwort bleibt auch nach Neustarts gültig.
- Passwort vergessen: `ADMIN_PASSWORD` auf einen neuen Wert setzen und den Container neu erstellen (`docker compose up -d`).

Optionale Initialdaten (Beispielmenü/Tische):
```powershell
# im laufenden Container
docker exec -it -u node riker node scripts/init_db.js
```

**Backup & Restore (Named Volumes):**
```powershell
# Backup erstellen
docker run --rm -v riker-data:/data -v ${PWD}:/backup alpine tar czf /backup/riker-data-backup.tar.gz -C /data .
docker run --rm -v riker-prints:/prints -v ${PWD}:/backup alpine tar czf /backup/riker-prints-backup.tar.gz -C /prints .

# Restore
docker run --rm -v riker-data:/data -v ${PWD}:/backup alpine tar xzf /backup/riker-data-backup.tar.gz -C /data
docker run --rm -v riker-prints:/prints -v ${PWD}:/backup alpine tar xzf /backup/riker-prints-backup.tar.gz -C /prints
```

### Sicherheit im Betrieb

Ohne Anmeldung sind nur die Speisekarte, die Feature-Schalter, Impressum-Link und Datenschutzseite und (falls aktiviert) Selbstbestellungen von Gästen erreichbar. Alles andere braucht einen dieser Zugänge:

| Zugang | Darf | Einrichten |
| --- | --- | --- |
| Admin-Passwort | alles | `ADMIN_PASSWORD` oder Admin-Bereich |
| PIN (8 bis 12 Ziffern) | Bestellen, Bezahlen, Küche, SPOCK2 | Admin → Einstellungen |

- Bediener geben die PIN einmal pro Gerät ein, die Anmeldung gilt 90 Tage.
- In SPOCK2 (ab 0.1.17) steht die PIN unter Einstellungen → APIs. Die Anmeldung läuft dann automatisch.
- Solange keine PIN gesetzt ist, funktioniert nur das Admin-Passwort und SPOCK2 bekommt keine Bestellungen.
- Nach einer PIN-Änderung brauchen alle Geräte und SPOCK2 die neue PIN.
- Gegen Durchprobieren: höchstens 10 Versuche in 5 Minuten pro Adresse (bei IPv6 pro /64-Netz), getrennt für PIN und Admin-Passwort, und 200 falsche PINs pro Stunde insgesamt. Danach geht bis zum Ablauf nur noch das Admin-Passwort. Bereits angemeldete Geräte arbeiten weiter.

| Variable | Standard | Zweck |
| --- | --- | --- |
| `ADMIN_PASSWORD` | leer | Admin-Passwort (siehe oben) |
| `RIKER_BIND` | `0.0.0.0` | Adresse, auf der Docker Port 3000 öffnet. `127.0.0.1`, wenn ein Proxy auf demselben Rechner läuft (nur Compose) |
| `TRUST_PROXY` | leer | Hinter einem HTTPS-Proxy: Anzahl der Proxys, meist `1`. Nur dann setzen, wenn RIKER ausschließlich über den Proxy erreichbar ist |
| `SESSION_SECRET` | automatisch | Wird sonst einmalig erzeugt und in der Datenbank gespeichert |
| `CORS_ORIGIN` | leer | Fremde Web-Oberflächen erlauben, durch Komma getrennt. SPOCK2 braucht das nicht |

Per HTTP gehen Passwort und Bestellungen unverschlüsselt durchs Netz. Für HTTPS einen Reverse Proxy wie Caddy davorsetzen und `TRUST_PROXY=1` setzen, dann wird das Sitzungs-Cookie nur noch verschlüsselt übertragen. RIKER leitet HTTP nie selbst auf HTTPS um.

### Lokale Entwicklung (ohne Docker)

Server starten:
```powershell
cd server
npm install
$env:ADMIN_PASSWORD="dein-sicheres-passwort"
npm run start
# http://localhost:3000
```

Client (Vite Dev‑Server):
```powershell
cd client
npm install
npm run dev
# http://localhost:5173
```

Hinweis: Im Container liefert Express das gebaute Frontend aus `server/public` aus. Im lokalen Dev nutzt der Client die API unter http://localhost:3000.

## 📱 Verwendung
1) Tisch direkt im angezeigten Raster antippen (kein separater „Tisch wählen"-Schritt). Über „Ändern" zurück zum Raster; bei gefülltem Warenkorb erscheint beim Wechsel eine Bestätigung.
2) Optional: Kellnername eingeben (wird auf Bon gedruckt).
3) Artikel auswählen, Menge/Notizen setzen, in den Warenkorb legen.
   - Für Artikel mit einer Auswahl (z. B. „Ketchup, Mayo" bei Pommes) kann diese per Klick getroffen werden.
4) Bestellung abschicken → Bon‑Datei wird erzeugt, Küche sieht den Auftrag.
5) In „Küche" Bestellungen bearbeiten/abschließen.
6) In „Service" offene Einheiten auswählen und bezahlen (Teilzahlung möglich).
7) In „Admin" Stammdaten pflegen, Produkte per Excel importieren/exportieren und Tages‑Reports öffnen.

## 🏗️ Architektur

### Backend (Node.js/Express + SQLite)
- Express 4, `sqlite3`/`sqlite`
- Statisches Ausliefern des gebauten Frontends
- Endpunkte für Menü, Orders, Tabellen‑Aggregation, Admin und Reports

### Frontend (React + Vite)
- React 18, Vite Build
- Mobile‑first UI, einfache Styles

### API‑Endpunkte (Auswahl)

#### Menü & Bestellungen
- GET `/api/menu` — Kategorien mit Items (inkl. `noteOptions`, `variants` und `color` pro Artikel). `variants: [{ name, price }]` ist leer, solange keine Auswahl einen eigenen Preis hat, nur Produkte der aktiven Angebotsliste
- POST `/api/orders` — `{ tableNumber, waiter, items:[{id, qty, notes, variant}] }`, Antwort `{ id, total, paid }` (`paid`: automatisch als bezahlt markiert)
  - `qty` ganzzahlig, höchstens 100 Positionen und 999 Stück pro Bestellung (Gäste: 50 Stück), Tisch und Artikel müssen existieren, sonst 400 mit `{ error }`
  - Artikel, die nicht in der aktiven Angebotsliste stehen, ergeben 400
  - Bei eingeschalteter Pflichtauswahl muss `notes` bei Artikeln mit Optionen mindestens eine davon enthalten (mit Komma getrennt), sonst 400
  - Bei Artikeln mit `variants` ist `variant` mit einem der Namen Pflicht, sonst 400. Bestellungen liefern den Namen dann fertig als „Brötchen Lachs“
  - Selbstbestellung: zusätzlich `{ guest: true, customerName }` — nur erlaubt, wenn Selbstbestellung aktiviert ist; Bon weist „GAST <Name>" aus
- GET `/api/orders?status=open|paid|complete` — Bestellungen filtern nach Status. `category` ist je Position `Speisen` oder `Getränke`, damit SPOCK2 danach verteilt (ohne Zuordnung der Kategoriename). Mit `view=kitchen` immer der Kategoriename
- POST `/api/orders/:id/pay` — Bestellung als bezahlt markieren
- POST `/api/orders/:id/complete` — Bestellung als erledigt markieren. Mit Body `{ station }` nur für diese Station (siehe unten)
- GET `/api/settlements?status=open|complete` — Abrechnungszettel für Spock2 (analog zu offenen Bestellungen)
- POST `/api/settlements/:id/complete` — Zettel als gedruckt/erledigt markieren

#### Mehrere SPOCK2-Stationen (z. B. Küche + Theke)
Jede Station meldet sich mit einer Kennung (`station`, 1–32 Zeichen `A–Z a–z 0–9 _ -`).
- GET `/api/orders?station=<s>&unprinted=1&after_id=<n>` — alle Bestellungen mit `id > n`, deren Druck die Station noch nicht bestätigt hat, **unabhängig vom Status**. So holt eine Station nach einem Ausfall auch Bestellungen nach, die inzwischen bezahlt oder erledigt sind.
- GET `/api/station-info` — `{ stationApi: 1, ordersEpoch, maxOrderId }`. `ordersEpoch` ändert sich beim Admin-Reset, damit Stationen erkennen, dass die IDs wieder bei 1 beginnen
- POST `/api/orders/:id/printed` — `{ station }` bestätigt den Druck für diese Station. Mit `skipped: true` hatte die Bestellung nichts für diese Station: Sie verlässt den Feed und blockiert das Schließen nicht
- GET `/api/orders?status=open&station=<s>` — offene Bestellungen, die diese Station noch nicht erledigt hat
- POST `/api/orders/:id/complete` mit `{ station }` — erledigt die Bestellung nur für diese Station. Die Bestellung wird `complete`, sobald jede beteiligte Station fertig ist (siehe unten). Ohne Body bleibt das alte Verhalten (sofort global erledigt).

- POST `/api/orders/:id/complete` mit `{ station, auto: true }` — „Auto-Erledigt nach Druck“: Für diese Bestellung zählt bei allen Stationen schon der Druck (oder das Überspringen) als erledigt.

Ohne `auto` schließt eine Bestellung, wenn jede Station, die sie gedruckt hat, sie auch erledigt hat. Mit `auto` ist zusätzlich jede **aktive** Station beteiligt, die die Bestellung in ihrem Feed sieht (Bestell-ID über ihrem `after_id`). Aktiv ist eine Station, die den Nachhol-Feed in den letzten 120 s abgerufen hat. Die Bestellung schließt dann, sobald jede beteiligte Station gedruckt oder übersprungen hat. Eine ausgefallene Station blockiert das Schließen höchstens kurz.

Der Status liegt in den Tabellen `order_stations` und `stations` und wird beim Admin-Reset mit gelöscht.

#### Tisch-Service (Bezahlen)
- GET `/api/tables` — verfügbare Tische, fertig sortiert
- GET `/api/settings` — öffentliche Feature-Flags, z. B. `{ guestOrderingEnabled, optionRequired, tourRepeatDays }`
- GET/PUT `/api/profile` — Name und Ansicht der Bedienung auf diesem Gerät (Cookie `riker_profile`), `null` ohne gespeicherte Angaben. PUT erwartet immer alle Felder: `{ waiter, itemColors, buttonColors: { "<itemId>" | "<itemId>:<Auswahl>": "#rrggbb" | "" }, fixedTable, choiceMode: "dialog" | "single" | "custom", singleItems, itemOrder, tourSeenAt, savedAt }`
- GET `/api/item-popularity` — `[{ id, qty }]`, verkaufte Stück je Artikel in den letzten 300 Bestellungen
- GET `/api/legal` — Impressum-Link und Angaben der Datenschutzseite, öffentlich: `{ imprintUrl, controller, hosting, retention }`
- GET `/api/tables/:number/items` — offene Einheiten eines Tisches (qty expandiert)
- POST `/api/tables/:number/pay-items` — `{ itemIds:["<order_item_id>-<index>", ...] }`

#### Authentifizierung
Sitzungs-Cookie nach dem Login, auch für SPOCK2. Ohne Anmeldung antworten geschützte Endpunkte mit 401.
- POST `/api/auth/login` — `{ pin }` für Bediener und SPOCK2 oder `{ password }` für Admins
- POST `/api/auth/logout` — Sitzung beenden
- GET `/api/auth/status` — `{ authenticated, staff, pinSet }` (`authenticated` = Admin)
- POST `/api/auth/change-password` — `{ currentPassword, newPassword }` Passwort ändern (mindestens 12 Zeichen, meldet andere Geräte ab)
- Nach 10 Fehlversuchen in 5 Minuten antwortet der Login für diese Adresse mit 429, bei sehr vielen gleichzeitigen Anmeldungen mit 503

#### Admin PIN
- POST `/api/admin/pin` — `{ pin }` setzt die PIN und meldet alle anderen Geräte ab

#### Admin Stammdaten
- GET/POST/PUT/DELETE `/api/admin/categories` — Kategorien verwalten: `{ name, kind }`, `kind` ist `Speisen` oder `Getränke`, ohne Angabe beim Anlegen `null`
- GET/POST/PUT/DELETE `/api/admin/items` — Produkte verwalten (inkl. `note_options`, eigene Preise als `option_prices: { "Lachs": 4.5 }`, optional `hiddenInLists: [listId]`)
- GET/POST/PUT/DELETE `/api/admin/offer-lists` — Angebotslisten verwalten, Antwort immer `{ activeId, lists: [{ id, name, hiddenItemIds }] }`
  - PUT `/api/admin/offer-lists/:id` mit `{ name }` und/oder `{ hiddenItemIds }`
  - POST `/api/admin/offer-lists/active` — `{ id }` schaltet um, `null` heißt alle Produkte
- GET/POST/PUT/DELETE `/api/admin/tables` — Tische verwalten
  - POST mit `range: "1-30"` legt mehrere Tische auf einmal an
  - PUT `/api/admin/tables/:id` mit `{ number }` und/oder `{ autoPaid: boolean }`

#### Admin Export/Import
- GET `/api/admin/export-products?mode=template|current` — Excel als Vorlage oder mit aktuellen Produkten herunterladen
- GET `/api/admin/export-template` — Legacy-Endpunkt für Vorlagen-Download
- GET `/api/admin/export-pricelist?list=<id>` — Preisliste „Speisen und Getränke" als Word (.docx) mit Bildmarke als Hintergrund, ohne `list` mit allen Produkten
- GET `/api/admin/export-report` — Komplettbericht als PDF (Deckblatt, Inhaltsverzeichnis, Übersicht, Speisen/Getränke, Bestellungen, verkaufte Artikel, Produktkatalog)
- POST `/api/admin/prepare-settlement` — Abrechnungszettel erzeugen (`settlement_slips`, Status `open`) und zusätzlich nach `prints/order-abrechnung-<ts>.txt` schreiben
- POST `/api/admin/import-products` — Excel hochladen (multipart/form-data, field: `file`)

#### Admin Reports & Einstellungen
- GET `/api/admin/reports/summary?date=YYYY-MM-DD` — Tagesumsatz (nur bezahlte Items)
- GET `/api/admin/reports/summary-all?date=YYYY-MM-DD` — Gesamt-Umsatz (inkl. unbezahlt)
- GET `/api/admin/reports/orders?date=YYYY-MM-DD` — Bestellungen für einen Tag
- GET `/api/admin/reports/items?date=YYYY-MM-DD` — Verkaufte Artikel (gesamt + bezahlt)
- GET `/api/admin/reports/timeseries?bucket=<min>` — Umsatzverlauf (Zeitreihe, kumuliert) für die Dashboard-Grafiken
- GET/POST `/api/admin/settings` — Feature-Flags lesen/setzen, z. B. `{ guestOrderingEnabled: boolean, tableNamesPosition: "before" | "after", autoPaidAll: boolean, optionRequired: boolean, tourRepeatDays: 0–365, itemOrder: [itemId] }`
- POST `/api/admin/legal` — Angaben für Impressum und Datenschutz speichern (nur mitgeschickte Felder, Felder wie `/api/legal`)
- POST `/api/admin/reset` — Kasse auf Null (löscht alle Bestellungen + Bons)

## 🎨 Design
- Modernes, dunkles Layout mit dezenten Farbverläufen (statt steriler Flächen)
- Admin-Dashboard mit Kennzahl-Karten und Grafiken (recharts)
- Touch‑optimierte Controls; pro Artikel einstellbare Button-Farben
- Fokus auf schnelle, robuste Eingaben vor Ort

## 📝 Changelog (Kurz)
- 2025‑11: Docker Compose hinzugefügt; Tischwechsel‑Hinweis bereinigt (statt statisch → kontextuelle Bestätigung)
- 2026‑02: Kellnernamen auf Bons; Notizoptionen für Artikel; Kategorien-Gruppierung in Menü/Küche; Excel-Import/Export für Produkte; Tisch-Bereichsanlage (z. B. „1-30")
- 2026‑12: Absicherung für den Produktivbetrieb (Admin-Passwort als Hash, Login-Bremse, geprüfte Bestellungen, Container ohne root); Berichte rechnen mit dem Preis zum Bestellzeitpunkt
- 2026‑12: Admin-Bereich neu aufgeteilt, mit Abmelden und einem Dialog zum Bearbeiten von Produkten
- 2026‑12: Tische mit Namen wahlweise vor oder nach den Nummern einsortieren; Bestellungen einzelner Tische oder alle automatisch als bezahlt markieren
- 2026‑12: Datenschutzseite unter `/datenschutz` und Impressum-Link, im Admin-Bereich eintragbar
- 2026‑12: Artikelfarben pro Gerät unter „Meine Ansicht“ abschaltbar
- 2026‑12: Kategorien sind Speisen oder Getränke, für Abrechnung und Bon-Verteilung in SPOCK2; lange Optionslisten im PDF-Bericht überlappen nicht mehr
- 2026‑12: „Alles auswählen“ beim Bezahlen, in einer Leiste am unteren Bildschirmrand
- 2026‑12: Angebotslisten für verschiedene Veranstaltungen, im Admin-Bereich umschaltbar
- 2026‑12: „Meine Ansicht“ für Bedienungen (Reihenfolge, Thekenmodus, eigene Knopffarben, einzelne Knöpfe je Auswahl) und interaktive Anleitung; Name und Ansicht liegen je Gerät auf dem Server
- 2026‑06: Admin-Dashboard mit Grafiken; pro-Artikel Button-Farben; direkte Tischauswahl; .docx-Preisliste „Speisen und Getränke" mit Bildmarke; experimentelle Gäste-Bestellung über `/<Tischnummer>`


