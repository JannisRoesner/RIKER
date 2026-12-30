const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const session = require('express-session');
const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');
const multer = require('multer');
const ExcelJS = require('exceljs');
const {
  Document, Packer, Paragraph, TextRun, AlignmentType, HeadingLevel,
  Header, ImageRun, TabStopType, TabStopPosition, LeaderType,
  HorizontalPositionAlign, VerticalPositionAlign, HorizontalPositionRelativeFrom, VerticalPositionRelativeFrom
} = require('docx');
const { buildCompleteReport } = require('./reportPdf');
const { buildSettlementSlip } = require('./settlementSlip');
const { initCategoryKinds, parseKind } = require('./categoryKinds');
const security = require('./security');
const { getLegal, saveLegal } = require('./legal');
const offerLists = require('./offerLists');
const itemChoices = require('./itemChoices');
const staffProfiles = require('./staffProfiles');
const { ORDERED_NAME_SQL } = itemChoices;
const { InputError, MAX_GUEST_QTY, MAX_QTY, cleanName, cleanText, parseItems, splitOptions } = require('./orderInput');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.sqlite');
const PRINTS_DIR = path.join(__dirname, '..', 'prints');

async function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(PRINTS_DIR)) fs.mkdirSync(PRINTS_DIR, { recursive: true });
}

// Die Bestellung ist hier schon gespeichert und SPOCK2 druckt über die API. Ein
// Fehler beim Schreiben der Bon-Datei darf sie nicht als gescheitert melden.
function writePrintFile(filename, text) {
  try {
    fs.writeFileSync(path.join(PRINTS_DIR, filename), text);
  } catch (err) {
    console.error(`Bon-Datei ${filename} konnte nicht geschrieben werden:`, err.message || err);
  }
}

// Nummern aufsteigend (2 vor 10, 12a nach 12). Tische ohne führende Ziffer, z. B.
// „Theke“, stehen je nach Einstellung geschlossen davor oder dahinter.
const tableCollator = new Intl.Collator('de', { numeric: true });

function sortTables(rows, namesPosition) {
  const isName = t => !/^\s*\d/.test(t.number);
  const nameFirst = namesPosition === 'after' ? 1 : -1;
  return rows.sort((a, b) => (isName(a) - isName(b)) * nameFirst || tableCollator.compare(a.number, b.number));
}

const PRICE_LIST_FONT = 'Calibri';

function generatedStamp(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function pngSize(buf) {
  if (!buf || buf.length < 24) return null;
  if (buf[0] !== 0x89 || buf.toString('ascii', 1, 4) !== 'PNG') return null;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (!width || !height) return null;
  return { width, height };
}

function fitImage(natural, maxWidth, maxHeight) {
  const w = (natural && natural.width) || 1;
  const h = (natural && natural.height) || 1;
  const scale = Math.min(maxWidth / w, maxHeight / h);
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

function loadBildmarke() {
  const p = findBildmarkePath();
  return p ? fs.readFileSync(p) : null;
}

function parseNaiveDate(s) {
  if (!s) return NaN;
  return Date.parse(String(s).replace(' ', 'T'));
}

function findBildmarkePath() {
  const candidates = [
    path.join(__dirname, 'public', 'bildmarke.png'),
    path.join(__dirname, '..', 'client', 'public', 'bildmarke.png'),
    path.join(__dirname, '..', 'client', 'src', 'bildmarke.png')
  ];
  for (const p of candidates) {
    try { if (fs.existsSync(p)) return p; } catch {}
  }
  return null;
}

// Read an ExcelJS cell as plain text (handles rich text and formula results)
function cellText(cell) {
  const v = cell ? cell.value : null;
  if (v == null) return '';
  if (typeof v === 'object') {
    if (typeof v.text === 'string') return v.text;
    if (Array.isArray(v.richText)) return v.richText.map(t => t.text).join('');
    if (v.result != null) return String(v.result);
    if (v instanceof Date) return v.toISOString();
    return '';
  }
  return String(v);
}

// Minimal CSV line parser supporting quoted fields and escaped quotes
function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === ';') {
      out.push(cur); cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

async function start() {
  await ensureDirs();

  const db = await open({ filename: DB_FILE, driver: sqlite3.Database });
  await db.configure('busyTimeout', 5000);

  // Ensure schema exists (if init script wasn't run)
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await db.exec(schema);

  // Migration: ensure order_items has 'paid' column
  try {
    const cols = await db.all("PRAGMA table_info('order_items')");
    if (!cols.find(c => c.name === 'paid')) {
      await db.run('ALTER TABLE order_items ADD COLUMN paid INTEGER DEFAULT 0');
      console.log('Migration: added paid column to order_items');
    }
  } catch (err) {
    console.warn('Migration check failed:', err.message || err);
  }

  // Migration: ensure items has 'note_options' column
  try {
    const cols = await db.all("PRAGMA table_info('items')");
    if (!cols.find(c => c.name === 'note_options')) {
      await db.run('ALTER TABLE items ADD COLUMN note_options TEXT');
      console.log('Migration: added note_options column to items');
    }
    if (!cols.find(c => c.name === 'option_prices')) {
      await db.run('ALTER TABLE items ADD COLUMN option_prices TEXT');
      console.log('Migration: added option_prices column to items');
    }
  } catch (err) {
    console.warn('Migration check failed:', err.message || err);
  }

  // Migration: ensure orders has 'waiter' column
  try {
    const cols = await db.all("PRAGMA table_info('orders')");
    if (!cols.find(c => c.name === 'waiter')) {
      await db.run('ALTER TABLE orders ADD COLUMN waiter TEXT');
      console.log('Migration: added waiter column to orders');
    }
  } catch (err) {
    console.warn('Migration check failed:', err.message || err);
  }

  // Migration: ensure items has 'color' column
  try {
    const cols = await db.all("PRAGMA table_info('items')");
    if (!cols.find(c => c.name === 'color')) {
      await db.run('ALTER TABLE items ADD COLUMN color TEXT');
      console.log('Migration: added color column to items');
    }
  } catch (err) {
    console.warn('Migration check failed:', err.message || err);
  }

  // Migration: ensure orders has guest columns
  try {
    const cols = await db.all("PRAGMA table_info('orders')");
    if (!cols.find(c => c.name === 'is_guest')) {
      await db.run('ALTER TABLE orders ADD COLUMN is_guest INTEGER DEFAULT 0');
      console.log('Migration: added is_guest column to orders');
    }
    if (!cols.find(c => c.name === 'customer_name')) {
      await db.run('ALTER TABLE orders ADD COLUMN customer_name TEXT');
      console.log('Migration: added customer_name column to orders');
    }
  } catch (err) {
    console.warn('Migration check failed:', err.message || err);
  }

  // Migration: stations.feed_after_id
  try {
    const cols = await db.all("PRAGMA table_info('stations')");
    if (!cols.find(c => c.name === 'feed_after_id')) {
      await db.run('ALTER TABLE stations ADD COLUMN feed_after_id INTEGER DEFAULT 0');
      console.log('Migration: added feed_after_id column to stations');
    }
  } catch (err) {
    console.warn('Migration check failed:', err.message || err);
  }

  // Migration: orders.auto_complete (SPOCK2 "Auto-Erledigt nach Druck")
  try {
    const cols = await db.all("PRAGMA table_info('orders')");
    if (!cols.find(c => c.name === 'auto_complete')) {
      await db.run('ALTER TABLE orders ADD COLUMN auto_complete INTEGER DEFAULT 0');
      console.log('Migration: added auto_complete column to orders');
    }
  } catch (err) {
    console.warn('Migration check failed:', err.message || err);
  }

  // Migration: Bereich der Kategorien (Speisen oder Getränke)
  await initCategoryKinds(db);

  // Migration: Tische, deren Bestellungen sofort als bezahlt gelten (z. B. Theke)
  const tableCols = await db.all("PRAGMA table_info('tables')");
  if (!tableCols.find(c => c.name === 'auto_paid')) {
    await db.run('ALTER TABLE tables ADD COLUMN auto_paid INTEGER DEFAULT 0');
    console.log('Migration: added auto_paid column to tables');
  }

  // Migration: Preis zum Zeitpunkt der Bestellung. Alte Positionen (NULL) rechnen
  // weiter mit dem aktuellen Artikelpreis.
  const orderItemCols = await db.all("PRAGMA table_info('order_items')");
  if (!orderItemCols.find(c => c.name === 'unit_price')) {
    await db.run('ALTER TABLE order_items ADD COLUMN unit_price REAL');
    console.log('Migration: added unit_price column to order_items');
  }
  if (!orderItemCols.find(c => c.name === 'variant')) {
    await db.run('ALTER TABLE order_items ADD COLUMN variant TEXT');
    console.log('Migration: added variant column to order_items');
  }

  // Eigene Verbindung für Transaktionen: Auf der gemeinsamen Verbindung würden
  // gleichzeitige Anfragen in eine fremde Transaktion geraten.
  const txDb = await open({ filename: DB_FILE, driver: sqlite3.Database });
  await txDb.configure('busyTimeout', 5000);
  await txDb.exec('PRAGMA foreign_keys = ON');
  let txQueue = Promise.resolve();
  function withTransaction(fn) {
    const result = txQueue.then(async () => {
      await txDb.exec('BEGIN IMMEDIATE');
      try {
        const value = await fn(txDb);
        await txDb.exec('COMMIT');
        return value;
      } catch (err) {
        await txDb.exec('ROLLBACK').catch(() => {});
        throw err;
      }
    });
    txQueue = result.catch(() => {});
    return result;
  }

  // Ensure orders epoch exists (changes on admin reset, read by SPOCK2)
  try {
    const epoch = await db.get('SELECT value FROM app_settings WHERE key = ?', 'orders_epoch');
    if (!epoch) {
      await db.run('INSERT INTO app_settings (key, value) VALUES (?, ?)', 'orders_epoch', crypto.randomBytes(8).toString('hex'));
    }
  } catch (err) {
    console.warn('orders_epoch init failed:', err.message || err);
  }

  // Ensure guest ordering setting exists (default off)
  try {
    const existing = await db.get('SELECT value FROM app_settings WHERE key = ?', 'guest_ordering_enabled');
    if (!existing) {
      await db.run('INSERT INTO app_settings (key, value) VALUES (?, ?)', ['guest_ordering_enabled', '0']);
    }
  } catch (err) {
    console.warn('Guest setting init failed:', err.message || err);
  }

  await offerLists.initOfferLists(db);
  await staffProfiles.initStaffProfiles(db);

  await security.initAdminPassword(db, process.env.ADMIN_PASSWORD);
  const sessionStore = new security.SqliteSessionStore(db);
  const pinIpLimiter = security.createAttemptLimiter();
  // Getrennt von der PIN: Wer die PIN kennt, könnte sonst mit jeder Anmeldung
  // die Bremse für das Admin-Passwort zurücksetzen.
  const adminLimiter = security.createAttemptLimiter();
  // Zusätzliche Grenze über alle Adressen: Eine PIN ist kurz, und verteilte
  // Angriffe umgehen die Bremse pro Adresse. Das Admin-Passwort geht weiter.
  const pinLimiter = security.createAttemptLimiter({ max: 200, windowMs: 60 * 60 * 1000 });
  const guestOrderLimiter = security.createAttemptLimiter({ max: 30 });

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', security.parseTrustProxy(process.env.TRUST_PROXY));
  app.use(security.securityHeaders);
  app.use(security.blockCrossSiteWrites);
  // Die Oberfläche kommt vom selben Server und braucht kein CORS
  if (process.env.CORS_ORIGIN) {
    app.use(cors({ origin: process.env.CORS_ORIGIN.split(',').map(o => o.trim()).filter(Boolean) }));
  }
  app.use(express.json());
  app.use(session({
    store: sessionStore,
    secret: await security.resolveSessionSecret(db, process.env.SESSION_SECRET),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      // "auto": Secure nur bei HTTPS, damit die Anmeldung per HTTP im LAN geht
      secure: 'auto',
      maxAge: security.SESSION_MAX_AGE_MS
    }
  }));

  // Configure multer for file uploads (max 10MB)
  const upload = multer({ 
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }
  });

  // Serve built frontend
  const publicDir = path.join(__dirname, 'public');
  if (fs.existsSync(publicDir)) app.use(express.static(publicDir));

  // API
  // Prüft Passwort oder PIN. Antwortet bei Überlast selbst und liefert dann null.
  async function checkSecret(res, secret, settingKey) {
    try {
      return await security.queueLogin(async () => {
        const stored = await security.getSetting(db, settingKey);
        if (!await security.verifyPassword(secret, stored)) return false;
        // Während der Prüfung geändert: Der alte Wert gilt nicht mehr
        return stored === await security.getSetting(db, settingKey);
      });
    } catch (err) {
      if (!(err instanceof security.BusyError)) throw err;
      res.setHeader('Retry-After', '5');
      res.status(503).json({ error: 'Gerade zu viele Anmeldungen. Bitte gleich erneut versuchen.' });
      return null;
    }
  }

  // Bediener und SPOCK2 (PIN) oder Admin (Passwort)
  function isStaff(req) {
    return !!(req.session && (req.session.staff || req.session.authenticated));
  }

  function requireStaff(req, res, next) {
    if (isStaff(req)) return next();
    res.status(401).json({ error: 'Nicht angemeldet' });
  }

  function rejectTooManyAttempts(req, res, limiter, key = security.clientKey(req.ip)) {
    const retryAfter = limiter.take(key);
    if (!retryAfter) return false;
    res.setHeader('Retry-After', String(retryAfter));
    res.status(429).json({ error: `Zu viele Versuche. Bitte in ${Math.ceil(retryAfter / 60)} Min. erneut versuchen.` });
    return true;
  }

  // { pin }: Bediener und SPOCK2. { password }: Admin, darf alles.
  app.post('/api/auth/login', async (req, res) => {
    const { password, pin } = req.body || {};
    const withPin = pin !== undefined;
    const secret = withPin ? pin : password;
    if (!secret || typeof secret !== 'string') {
      return res.status(400).json({ error: withPin ? 'PIN erforderlich' : 'Passwort erforderlich' });
    }
    const limiter = withPin ? pinIpLimiter : adminLimiter;
    if (rejectTooManyAttempts(req, res, limiter)) return;
    if (withPin && rejectTooManyAttempts(req, res, pinLimiter, 'pin')) return;
    const valid = await checkSecret(res, secret, withPin ? 'staff_pin' : 'admin_password');
    if (valid === null) return;
    if (!valid) {
      return res.status(401).json({ error: withPin ? 'Falsche PIN' : 'Falsches Passwort' });
    }
    limiter.reset(security.clientKey(req.ip));
    if (withPin) pinLimiter.refund('pin');
    req.session.regenerate((regenerateErr) => {
      if (regenerateErr) return res.status(500).json({ error: 'Session-Fehler' });
      req.session.staff = true;
      req.session.authenticated = !withPin;
      if (withPin) req.session.cookie.maxAge = security.PIN_SESSION_MAX_AGE_MS;
      req.session.save((err) => {
        if (err) return res.status(500).json({ error: 'Session-Fehler' });
        res.json({ success: true });
      });
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    req.session.destroy((err) => {
      if (err) return res.status(500).json({ error: 'Logout fehlgeschlagen' });
      res.json({ success: true });
    });
  });

  app.get('/api/auth/status', async (req, res) => {
    res.json({
      authenticated: !!req.session.authenticated,
      staff: isStaff(req),
      pinSet: !!await security.getSetting(db, 'staff_pin')
    });
  });

  app.post('/api/auth/change-password', async (req, res) => {
    if (!req.session || !req.session.authenticated) {
      return res.status(401).json({ error: 'Nicht angemeldet' });
    }

    const { currentPassword, newPassword } = req.body || {};

    if (!currentPassword || !newPassword || typeof newPassword !== 'string' || newPassword.length < security.MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `Ungültige Passwort-Daten (mindestens ${security.MIN_PASSWORD_LENGTH} Zeichen erforderlich)` });
    }

    if (rejectTooManyAttempts(req, res, adminLimiter)) return;
    const valid = await checkSecret(res, currentPassword, 'admin_password');
    if (valid === null) return;
    if (!valid) {
      return res.status(401).json({ error: 'Aktuelles Passwort ist falsch' });
    }
    adminLimiter.reset(security.clientKey(req.ip));

    await security.setSetting(db, 'admin_password', await security.hashPassword(newPassword));
    // Alle anderen Geräte müssen sich neu anmelden
    await sessionStore.destroyOthers(req.sessionID);

    res.json({ success: true });
  });

  // Standard-Reihenfolge der Artikel für alle, leer = alphabetisch
  async function itemOrder() {
    return JSON.parse(await security.getSetting(db, 'item_order') || '[]');
  }

  app.get('/api/menu', async (req, res) => {
    const list = await offerLists.activeOfferList(db);
    const items = await db.all(`SELECT i.id, i.name, i.price, i.available, i.note_options, i.option_prices, i.color, c.id as category_id, c.name as category
      FROM items i JOIN categories c ON i.category_id = c.id
      WHERE ${offerLists.OFFERED_SQL}
      ORDER BY c.name COLLATE NOCASE ASC, i.name COLLATE NOCASE ASC`, list ? list.id : null);
    // group by category
    const cats = {};
    items.forEach(it => {
      if (!cats[it.category_id]) cats[it.category_id] = { id: it.category_id, name: it.category, items: [] };
      const noteOptions = splitOptions(it.note_options);
      cats[it.category_id].items.push({ id: it.id, name: it.name, price: it.price, available: !!it.available, noteOptions, variants: itemChoices.itemVariants(it), color: it.color || null });
    });
    // Artikel ohne festen Platz, z. B. neue, bleiben alphabetisch am Ende
    const place = new Map((await itemOrder()).map((id, i) => [id, i]));
    const placeOf = it => place.get(it.id) ?? Number.MAX_SAFE_INTEGER;
    for (const cat of Object.values(cats)) cat.items.sort((a, b) => placeOf(a) - placeOf(b));
    res.json(Object.values(cats));
  });

  app.post('/api/orders', async (req, res) => {
    try {
      const { tableNumber: rawTableNumber, items: rawItems, waiter, guest, customerName } = req.body || {};
      // Ohne Anmeldung sind nur Gast-Bestellungen möglich
      if (!guest && !isStaff(req)) return res.status(401).json({ error: 'Nicht angemeldet' });
      if (!rawTableNumber || !Array.isArray(rawItems) || rawItems.length === 0) return res.status(400).json({ error: 'tableNumber and items required' });
      const tableNumber = cleanText(rawTableNumber);
      const items = parseItems(rawItems, isStaff(req) ? MAX_QTY : MAX_GUEST_QTY);

      // Guest self-ordering: only allowed when feature is enabled
      let isGuest = 0;
      let resolvedCustomerName = null;
      let resolvedWaiter = cleanName(waiter) || null;
      if (guest) {
        const setting = await db.get('SELECT value FROM app_settings WHERE key = ?', 'guest_ordering_enabled');
        if (!setting || setting.value !== '1') {
          return res.status(403).json({ error: 'Selbstbestellung ist deaktiviert' });
        }
        if (!isStaff(req) && guestOrderLimiter.take(security.clientKey(req.ip))) {
          return res.status(429).json({ error: 'Zu viele Bestellungen. Bitte wende dich an das Personal.' });
        }
        const name = cleanName(customerName);
        if (!name) return res.status(400).json({ error: 'Name erforderlich' });
        isGuest = 1;
        resolvedCustomerName = name;
        resolvedWaiter = `GAST ${name}`;
      }

      const { orderId, total, paid } = await withTransaction(async (tx) => {
        const table = await tx.get('SELECT id, auto_paid FROM tables WHERE number = ?', tableNumber);
        if (!table) throw new InputError(`Tisch ${tableNumber} gibt es nicht`);

        // Automatisch bezahlt sind nur die Positionen. Die Bestellung bleibt "open",
        // sonst würde sie in der Küche und bei SPOCK2 fehlen. Bei Gästen kassiert
        // niemand direkt, für sie gilt daher nur die Einstellung für alle.
        const autoPaid = await security.getSetting(tx, 'auto_paid_all') === '1' || (!isGuest && table.auto_paid === 1);

        const optionRequired = await security.getSetting(tx, 'option_required') === '1';

        const offerList = await offerLists.activeOfferList(tx);

        // calculate total from items referencing menu price
        let sum = 0;
        for (const it of items) {
          const row = await tx.get(`SELECT name, price, note_options, option_prices, ${offerLists.OFFERED_SQL} AS offered FROM items i WHERE id = ?`, [offerList ? offerList.id : null, it.id]);
          if (!row) throw new InputError('Ein Artikel ist nicht mehr verfügbar. Bitte die Seite neu laden.');
          // Kasse oder Gast hatte die Karte noch von vor dem Umschalten offen
          if (!row.offered) throw new InputError(`„${row.name}“ wird gerade nicht angeboten. Bitte aus der Bestellung entfernen.`);
          Object.assign(it, itemChoices.resolveChoice(row, it.variant, it.notes, optionRequired));
          sum += it.price * it.qty;
        }

        const result = await tx.run('INSERT INTO orders (table_number, waiter, total, status, created_at, is_guest, customer_name) VALUES (?,?,?,?,datetime(\'now\'),?,?)', [tableNumber, resolvedWaiter, sum, 'open', isGuest, resolvedCustomerName]);
        for (const it of items) {
          await tx.run('INSERT INTO order_items (order_id, item_id, qty, notes, variant, unit_price, paid) VALUES (?,?,?,?,?,?,?)', [result.lastID, it.id, it.qty, it.notes, it.variant, it.price, autoPaid ? 1 : 0]);
        }
        return { orderId: result.lastID, total: sum, paid: autoPaid };
      });

      // print bon
      const ts = Date.now();
      const filename = `order-${orderId}-${ts}.txt`;
      const lines = [];
      lines.push(`Bestellung #${orderId}`);
      if (isGuest) {
        lines.push('*** GASTBESTELLUNG ***');
        lines.push(`GAST: ${resolvedCustomerName}`);
      } else if (resolvedWaiter) {
        lines.push(`Bedienung: ${resolvedWaiter}`);
      }
      lines.push(`Tisch: ${tableNumber}`);
      lines.push('---');
      for (const it of items) {
        lines.push(`${it.qty} x ${it.line.name} (${it.price} je) ${it.line.notes ? '- ' + it.line.notes : ''}`);
      }
      lines.push('---');
      lines.push(`Summe: ${total.toFixed(2)}€`);

      writePrintFile(filename, lines.join('\n'));

      res.json({ id: orderId, total, paid });
    } catch (err) {
      if (err instanceof InputError) return res.status(400).json({ error: err.message });
      console.error(err);
      res.status(500).json({ error: 'internal' });
    }
  });

  // Stations-Kennung eines SPOCK2-Clients (z. B. "kitchen", "counter")
  const STATION_RE = /^[A-Za-z0-9_-]{1,32}$/;
  function parseStation(value) {
    if (value === undefined || value === null || value === '') return { station: null };
    const station = String(value).trim();
    if (!STATION_RE.test(station)) return { error: 'invalid station' };
    return { station };
  }

  // Eine Station gilt als aktiv, solange sie den Nachhol-Feed abruft. Aktive
  // Stationen müssen eine Bestellung erst drucken oder überspringen, bevor die
  // Bestellung schließt. Wer länger weg ist, blockiert nichts.
  const STATION_ACTIVE_SECONDS = 120;

  // feed_after_id: Untergrenze, mit der die Station ihren Feed abruft. Nur
  // Bestellungen darüber bekommt sie zu sehen; nur auf die kann sie warten.
  async function touchStation(station, afterId) {
    await db.run(
      `INSERT INTO stations (station, last_seen_at, feed_after_id) VALUES (?, datetime('now'), ?)
       ON CONFLICT(station) DO UPDATE SET last_seen_at = excluded.last_seen_at,
                                          feed_after_id = excluded.feed_after_id`,
      [station, afterId]
    );
  }

  // Endstatus einer erledigten Bestellung: "paid", wenn alle Positionen schon
  // bezahlt sind (automatisch bezahlt), sonst "complete".
  const FINISHED_STATUS = `CASE WHEN EXISTS (
    SELECT 1 FROM order_items oi WHERE oi.order_id = orders.id AND COALESCE(oi.paid, 0) = 0
  ) THEN 'complete' ELSE 'paid' END`;

  // Schließt eine offene Bestellung, sobald jede beteiligte Station fertig ist.
  // Manuell (ohne auto): beteiligt ist jede Station mit Eintrag; fertig heißt
  // erledigt, wer gedruckt hat, muss also auch erledigen.
  // Auto-Erledigt (auto_complete): Zusätzlich beteiligt ist jede aktive
  // Station, die die Bestellung im Feed sieht (id > feed_after_id). Fertig
  // heißt dann schon gedruckt bzw. übersprungen (printed_at) oder erledigt.
  async function maybeCompleteOrder(orderId) {
    const order = await db.get('SELECT id, status, auto_complete FROM orders WHERE id = ?', orderId);
    if (!order) return null;
    if (order.status !== 'open') return order.status;
    const rows = await db.all('SELECT station, printed_at, completed_at FROM order_stations WHERE order_id = ?', orderId);
    if (rows.length === 0) return order.status;
    const byStation = new Map(rows.map(r => [r.station, r]));
    const auto = order.auto_complete === 1;
    if (auto) {
      const active = await db.all(
        `SELECT station FROM stations
         WHERE last_seen_at >= datetime('now', ?) AND COALESCE(feed_after_id, 0) < ?`,
        [`-${STATION_ACTIVE_SECONDS} seconds`, order.id]
      );
      for (const a of active) if (!byStation.has(a.station)) byStation.set(a.station, null);
    }
    for (const row of byStation.values()) {
      const done = !!row && (!!row.completed_at || (auto && !!row.printed_at));
      if (!done) return order.status;
    }
    await db.run(`UPDATE orders SET status = ${FINISHED_STATUS} WHERE id = ? AND status = 'open'`, orderId);
    return 'complete';
  }

  // Bestellungen nachprüfen, die nur noch auf eine inzwischen inaktive Station
  // warten. Höchstens alle 30 s.
  let lastStationSweep = 0;
  async function sweepStationOrders() {
    const now = Date.now();
    if (now - lastStationSweep < 30000) return;
    lastStationSweep = now;
    const open = await db.all(
      `SELECT DISTINCT o.id FROM orders o JOIN order_stations s ON s.order_id = o.id
       WHERE o.status = 'open' AND o.auto_complete = 1`
    );
    for (const o of open) await maybeCompleteOrder(o.id);
  }

  // GET /api/orders
  //   ?status=open                       — wie bisher
  //   ?status=open&station=kitchen       — offene Bestellungen, die diese Station
  //                                        noch nicht erledigt hat
  //   ?station=kitchen&unprinted=1&after_id=N
  //                                      — Bestellungen mit id > N (jeder Status),
  //                                        deren Druck diese Station noch nicht
  //                                        bestätigt hat. Damit holt ein Client
  //                                        nach einem Ausfall auch Bestellungen
  //                                        nach, die inzwischen bezahlt/erledigt sind.
  app.get('/api/orders', requireStaff, async (req, res) => {
    const { status } = req.query;
    const parsed = parseStation(req.query.station);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const station = parsed.station;
    const unprinted = ['1', 'true', 'yes'].includes(String(req.query.unprinted || '').toLowerCase());
    let rows;
    if (station && unprinted) {
      const afterId = Number.parseInt(req.query.after_id ?? '0', 10);
      if (!Number.isInteger(afterId) || afterId < 0) return res.status(400).json({ error: 'invalid after_id' });
      try {
        await touchStation(station, afterId);
        await sweepStationOrders();
      } catch (err) {
        console.warn('station sweep failed:', err.message || err);
      }
      const where = ['o.id > ?', `NOT EXISTS (SELECT 1 FROM order_stations s WHERE s.order_id = o.id AND s.station = ? AND s.printed_at IS NOT NULL)`];
      const params = [afterId, station];
      if (status) { where.push('o.status = ?'); params.push(status); }
      rows = await db.all(`SELECT o.* FROM orders o WHERE ${where.join(' AND ')} ORDER BY o.id ASC`, params);
    } else if (station) {
      const where = [`NOT EXISTS (SELECT 1 FROM order_stations s WHERE s.order_id = o.id AND s.station = ? AND s.completed_at IS NOT NULL)`];
      const params = [station];
      if (status) { where.unshift('o.status = ?'); params.unshift(status); }
      rows = await db.all(`SELECT o.* FROM orders o WHERE ${where.join(' AND ')} ORDER BY o.created_at DESC`, params);
    } else if (status) rows = await db.all('SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC', status);
    else rows = await db.all('SELECT * FROM orders ORDER BY created_at DESC');
    // SPOCK2 verteilt die Bons nach category und kennt dort nur Speisen und Getränke.
    // Die eigene Küchenansicht fragt mit view=kitchen nach den echten Kategorien.
    const categorySql = req.query.view === 'kitchen' ? 'c.name' : 'COALESCE(c.kind, c.name)';
    // attach items with category info
    for (const o of rows) {
      const items = await db.all(`SELECT oi.*, i.name, i.note_options, COALESCE(oi.unit_price, i.price) as price, i.category_id, ${categorySql} as category FROM order_items oi JOIN items i ON oi.item_id = i.id LEFT JOIN categories c ON i.category_id = c.id WHERE oi.order_id = ? ORDER BY c.name COLLATE NOCASE ASC, i.name COLLATE NOCASE ASC`, o.id);
      o.items = items.map(({ note_options, ...it }) => ({ ...it, ...itemChoices.orderedLine(it.name, it.variant, it.notes, note_options) }));
    }
    res.json(rows);
  });

  async function tableNamesPosition() {
    return await security.getSetting(db, 'table_names_position') === 'after' ? 'after' : 'before';
  }

  async function listTables() {
    return sortTables(await db.all('SELECT * FROM tables'), await tableNamesPosition());
  }

  // Table selection (Bestellen + Bezahlen)
  app.get('/api/tables', requireStaff, async (req, res) => {
    try {
      res.json(await listTables());
    } catch (err) {
      res.status(500).json({ error: 'db error' });
    }
  });

  // Name und Ansicht der Bedienung auf diesem Gerät
  app.get('/api/profile', requireStaff, async (req, res) => {
    try {
      res.json(await staffProfiles.readProfile(db, req, res));
    } catch (err) {
      console.error('GET /api/profile', err);
      res.status(500).json({ error: 'db error' });
    }
  });

  app.put('/api/profile', requireStaff, async (req, res) => {
    try {
      res.json(await staffProfiles.saveProfile(db, req, res));
    } catch (err) {
      if (err instanceof InputError) return res.status(400).json({ error: err.message });
      console.error('PUT /api/profile', err);
      res.status(500).json({ error: 'db error' });
    }
  });

  // Verkaufte Stück je Artikel in den letzten Bestellungen, für „Nach Häufigkeit sortieren“
  const POPULARITY_ORDERS = 300;
  app.get('/api/item-popularity', requireStaff, async (req, res) => {
    try {
      res.json(await db.all(`SELECT item_id AS id, SUM(qty) AS qty FROM order_items
        WHERE order_id IN (SELECT id FROM orders ORDER BY id DESC LIMIT ${POPULARITY_ORDERS}) GROUP BY item_id`));
    } catch (err) {
      console.error('GET /api/item-popularity', err);
      res.status(500).json({ error: 'db error' });
    }
  });

  // Nach so vielen Tagen erscheint die Anleitung erneut, 0 = nur beim ersten Mal
  const MAX_TOUR_DAYS = 365;
  async function tourRepeatDays() {
    return Number(await security.getSetting(db, 'tour_repeat_days') ?? 30);
  }

  // Public settings (feature flags visible to clients)
  app.get('/api/settings', async (req, res) => {
    try {
      res.json({
        guestOrderingEnabled: await security.getSetting(db, 'guest_ordering_enabled') === '1',
        optionRequired: await security.getSetting(db, 'option_required') === '1',
        tourRepeatDays: await tourRepeatDays()
      });
    } catch (err) {
      res.status(500).json({ error: 'db error' });
    }
  });

  // Impressum-Link und Angaben der Datenschutzseite, ohne Anmeldung lesbar
  app.get('/api/legal', async (req, res) => {
    try {
      res.json(await getLegal(db));
    } catch (err) {
      console.error('GET /api/legal', err);
      res.status(500).json({ error: 'db error' });
    }
  });

  function requireAdminAuth(req, res, next) {
    if (!req.session || !req.session.authenticated) {
      return res.status(401).json({ error: 'Nicht angemeldet' });
    }
    next();
  }

  app.use('/api/admin', requireAdminAuth);

  // PIN setzen oder ändern. Danach müssen alle anderen Geräte und SPOCK2 die
  // neue PIN eingeben.
  app.post('/api/admin/pin', async (req, res) => {
    const { pin } = req.body || {};
    const problem = security.pinProblem(pin);
    if (problem) return res.status(400).json({ error: problem });
    await security.setSetting(db, 'staff_pin', await security.hashPassword(pin));
    await sessionStore.destroyOthers(req.sessionID);
    res.json({ success: true });
  });

  // Admin endpoints: categories, items, tables
  app.get('/api/admin/categories', async (req, res) => {
    const rows = await db.all('SELECT * FROM categories ORDER BY name COLLATE NOCASE ASC');
    res.json(rows);
  });

  // Ohne kind, z. B. aus einem noch offenen alten Admin-Bereich, fragt RIKER später danach
  app.post('/api/admin/categories', async (req, res) => {
    const { name, kind } = req.body;
    if (!name) return res.status(400).json({ error: 'name required' });
    await answer(res, async () => {
      const newKind = kind === undefined ? null : parseKind(kind);
      const result = await db.run('INSERT INTO categories (name, kind) VALUES (?, ?)', [name, newKind]);
      return { id: result.lastID, name, kind: newKind };
    });
  });

  app.put('/api/admin/categories/:id', async (req, res) => {
    const id = req.params.id; const { name, kind } = req.body;
    if (name !== undefined && !name) return res.status(400).json({ error: 'name required' });
    await answer(res, async () => {
      const newKind = kind === undefined ? null : parseKind(kind);
      await db.run('UPDATE categories SET name = COALESCE(?, name), kind = COALESCE(?, kind) WHERE id = ?', [name ?? null, newKind, id]);
      return { ok: true };
    });
  });

  app.delete('/api/admin/categories/:id', async (req, res) => {
    const id = req.params.id;
    await db.run('DELETE FROM categories WHERE id = ?', id);
    res.json({ ok: true });
  });

  // Schickt das Ergebnis von fn, Eingabefehler als 400
  async function answer(res, fn) {
    try {
      res.json(await fn());
    } catch (err) {
      if (err instanceof InputError) return res.status(400).json({ error: err.message });
      console.error(err);
      res.status(500).json({ error: 'db error' });
    }
  }

  // Angebotslisten. Jede Änderung antwortet mit dem neuen Stand aller Listen.
  function changeOfferLists(res, change) {
    return answer(res, () => withTransaction(async (tx) => {
      await change(tx);
      return offerLists.readOfferLists(tx);
    }));
  }

  app.get('/api/admin/offer-lists', (req, res) => answer(res, () => offerLists.readOfferLists(db)));
  app.post('/api/admin/offer-lists', (req, res) => changeOfferLists(res, tx => offerLists.createOfferList(tx, req.body || {})));
  app.post('/api/admin/offer-lists/active', (req, res) => changeOfferLists(res, tx => offerLists.activateOfferList(tx, (req.body || {}).id)));
  app.put('/api/admin/offer-lists/:id', (req, res) => changeOfferLists(res, tx => offerLists.updateOfferList(tx, req.params.id, req.body || {})));
  app.delete('/api/admin/offer-lists/:id', (req, res) => changeOfferLists(res, tx => offerLists.deleteOfferList(tx, req.params.id)));

  app.get('/api/admin/items', async (req, res) => {
    const rows = await db.all(`
      SELECT i.*, c.name as category
      FROM items i LEFT JOIN categories c ON i.category_id = c.id
      ORDER BY (c.name IS NULL) ASC, c.name COLLATE NOCASE ASC, i.name COLLATE NOCASE ASC, i.id ASC
    `);
    res.json(rows.map(row => ({ ...row, option_prices: Object.fromEntries(itemChoices.readPrices(row)), variants: itemChoices.itemVariants(row) })));
  });

  app.post('/api/admin/items', async (req, res) => {
    const { category_id, name, price, available, note_options, option_prices, color, hiddenInLists } = req.body;
    if (!name) return res.status(400).json({ error: 'name required' });
    await answer(res, () => withTransaction(async (tx) => {
      const result = await tx.run('INSERT INTO items (category_id, name, price, available, note_options, option_prices, color) VALUES (?,?,?,?,?,?,?)', [category_id||null, name, price||0, available?1:0, note_options||null, itemChoices.pricesToDb(note_options, option_prices || {}), color||null]);
      await offerLists.setItemHidden(tx, result.lastID, hiddenInLists);
      return { id: result.lastID };
    }));
  });

  app.put('/api/admin/items/:id', async (req, res) => {
    const id = req.params.id; const { category_id, name, price, available, note_options, option_prices, color, hiddenInLists } = req.body;
    await answer(res, () => withTransaction(async (tx) => {
      // Ohne option_prices, z. B. aus einem noch offenen alten Admin-Bereich, bleiben die eigenen Preise
      if (option_prices !== undefined) await tx.run('UPDATE items SET option_prices = ? WHERE id = ?', [itemChoices.pricesToDb(note_options, option_prices), id]);
      await tx.run('UPDATE items SET category_id = ?, name = ?, price = ?, available = ?, note_options = ?, color = ? WHERE id = ?', [category_id||null, name, price||0, available?1:0, note_options||null, color||null, id]);
      await offerLists.setItemHidden(tx, id, hiddenInLists);
      return { ok: true };
    }));
  });

  app.delete('/api/admin/items/:id', async (req, res) => {
    const id = req.params.id;
    try {
      const ref = await db.get('SELECT COUNT(*) as cnt FROM order_items WHERE item_id = ?', id);
      if (ref && ref.cnt > 0) {
        return res.status(409).json({ error: 'Item kann nicht gelöscht werden, da Bestellungen darauf verweisen', references: ref.cnt });
      }

      await db.run('DELETE FROM items WHERE id = ?', id);
      res.json({ ok: true });
    } catch (err) {
      console.error('delete item error', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  app.get('/api/admin/tables', async (req, res) => {
    try {
      res.json(await listTables());
    } catch (err) {
      res.status(500).json({ error: 'db error' });
    }
  });

  app.post('/api/admin/tables', async (req, res) => {
    const { number, range } = req.body;
    
    // Handle range input (e.g., "1-30" or "1 - 30")
    if (range) {
      const match = String(range).trim().match(/^(\d+)\s*-\s*(\d+)$/);
      if (!match) return res.status(400).json({ error: 'invalid range format, use "1-30"' });
      
      const start = parseInt(match[1], 10);
      const end = parseInt(match[2], 10);
      
      if (start > end) return res.status(400).json({ error: 'start must be <= end' });
      if (end - start >= 1000) return res.status(400).json({ error: 'max. 1000 tables at once' });
      
      const results = [];
      for (let i = start; i <= end; i++) {
        // Vorhandene Tische überspringen, sonst bricht der Bereich mittendrin ab
        const result = await db.run('INSERT OR IGNORE INTO tables (number) VALUES (?)', String(i));
        if (result.changes) results.push({ id: result.lastID, number: String(i) });
      }
      return res.json(results);
    }
    
    // Handle single table
    if (!number) return res.status(400).json({ error: 'number or range required' });
    const result = await db.run('INSERT INTO tables (number) VALUES (?)', number);
    res.json({ id: result.lastID, number });
  });

  app.put('/api/admin/tables/:id', async (req, res) => {
    const id = req.params.id; const { number, autoPaid } = req.body || {};
    if (autoPaid !== undefined && typeof autoPaid !== 'boolean') return res.status(400).json({ error: 'autoPaid muss true oder false sein' });
    if (number === undefined && autoPaid === undefined) return res.status(400).json({ error: 'number or autoPaid required' });
    if (number !== undefined) await db.run('UPDATE tables SET number = ? WHERE id = ?', [number, id]);
    if (autoPaid !== undefined) await db.run('UPDATE tables SET auto_paid = ? WHERE id = ?', [autoPaid ? 1 : 0, id]);
    res.json({ ok: true });
  });

  app.delete('/api/admin/tables/:id', async (req, res) => {
    const id = req.params.id;
    await db.run('DELETE FROM tables WHERE id = ?', id);
    res.json({ ok: true });
  });

  app.post('/api/orders/:id/pay', requireStaff, async (req, res) => {
    const id = req.params.id;
    await db.run('UPDATE orders SET status = ? WHERE id = ?', 'paid', id);
    res.json({ ok: true });
  });

  // Fähigkeiten + Epoche für SPOCK2. Die Epoche ändert sich beim Admin-Reset,
  // damit Stationen erkennen, dass Order-IDs wieder bei 1 beginnen.
  app.get('/api/station-info', requireStaff, async (req, res) => {
    try {
      const epoch = await db.get('SELECT value FROM app_settings WHERE key = ?', 'orders_epoch');
      const max = await db.get('SELECT MAX(id) AS maxId FROM orders');
      res.json({ stationApi: 1, ordersEpoch: epoch ? epoch.value : null, maxOrderId: max && max.maxId ? max.maxId : 0 });
    } catch (err) {
      console.error('GET /api/station-info', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  // Druckbestätigung einer Station: { station: "kitchen" }.
  // { station, skipped: true }: Bestellung hat nichts für diese Station. Sie
  // verlässt den Feed und gilt für die Station sofort als erledigt, damit sie
  // das Schließen der Bestellung nicht blockiert.
  app.post('/api/orders/:id/printed', requireStaff, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'invalid id' });
    const parsed = parseStation(req.body && req.body.station);
    if (parsed.error || !parsed.station) return res.status(400).json({ error: parsed.error || 'station required' });
    const skipped = !!(req.body && req.body.skipped === true);
    try {
      const order = await db.get('SELECT id FROM orders WHERE id = ?', id);
      if (!order) return res.status(404).json({ error: 'not found' });
      if (skipped) {
        await db.run(
          `INSERT INTO order_stations (order_id, station, printed_at, completed_at) VALUES (?, ?, datetime('now'), datetime('now'))
           ON CONFLICT(order_id, station) DO UPDATE SET printed_at = COALESCE(printed_at, excluded.printed_at),
                                                       completed_at = COALESCE(completed_at, excluded.completed_at)`,
          [id, parsed.station]
        );
      } else {
        await db.run(
          `INSERT INTO order_stations (order_id, station, printed_at) VALUES (?, ?, datetime('now'))
           ON CONFLICT(order_id, station) DO UPDATE SET printed_at = COALESCE(printed_at, excluded.printed_at)`,
          [id, parsed.station]
        );
      }
      const status = await maybeCompleteOrder(id);
      res.json({ ok: true, skipped, status });
    } catch (err) {
      console.error('POST /api/orders/:id/printed', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  // Ohne Body: Bestellung global erledigen (wie bisher, z. B. Küchenansicht im Browser).
  // Mit { station }: nur für diese Station erledigen. Die Bestellung wird erst
  // "complete", wenn jede beteiligte Station fertig ist (siehe maybeCompleteOrder).
  // Mit { station, auto: true } ("Auto-Erledigt nach Druck"): Für diese
  // Bestellung zählt bei allen Stationen schon der Druck als erledigt.
  app.post('/api/orders/:id/complete', requireStaff, async (req, res) => {
    const id = req.params.id;
    const parsed = parseStation(req.body && req.body.station);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    if (!parsed.station) {
      await db.run(`UPDATE orders SET status = ${FINISHED_STATUS} WHERE id = ?`, id);
      return res.json({ ok: true, status: 'complete' });
    }
    try {
      const order = await db.get('SELECT id, status FROM orders WHERE id = ?', id);
      if (!order) return res.status(404).json({ error: 'not found' });
      await db.run(
        `INSERT INTO order_stations (order_id, station, completed_at) VALUES (?, ?, datetime('now'))
         ON CONFLICT(order_id, station) DO UPDATE SET completed_at = COALESCE(completed_at, excluded.completed_at)`,
        [order.id, parsed.station]
      );
      if (req.body && req.body.auto === true) {
        await db.run('UPDATE orders SET auto_complete = 1 WHERE id = ?', order.id);
      }
      const status = await maybeCompleteOrder(order.id);
      res.json({ ok: true, status, station: parsed.station });
    } catch (err) {
      console.error('POST /api/orders/:id/complete', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  function mapSettlementRow(row) {
    return {
      id: row.id,
      kind: 'settlement',
      status: row.status,
      text: row.text,
      created_at: row.created_at
    };
  }

  // Poll for Spock2 — same pattern as GET /api/orders?status=open
  app.get('/api/settlements', requireStaff, async (req, res) => {
    try {
      const { status } = req.query;
      const rows = status
        ? await db.all(
          'SELECT id, status, text, created_at FROM settlement_slips WHERE status = ? ORDER BY id ASC',
          status
        )
        : await db.all(
          'SELECT id, status, text, created_at FROM settlement_slips ORDER BY id DESC'
        );
      res.json(rows.map(mapSettlementRow));
    } catch (err) {
      console.error('GET /api/settlements', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  app.post('/api/settlements/:id/complete', requireStaff, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'invalid id' });
    }
    try {
      const row = await db.get('SELECT id FROM settlement_slips WHERE id = ?', id);
      if (!row) return res.status(404).json({ error: 'not found' });
      await db.run(
        `UPDATE settlement_slips SET status = ?, completed_at = datetime('now') WHERE id = ?`,
        ['complete', id]
      );
      res.json({ ok: true });
    } catch (err) {
      console.error('POST /api/settlements/:id/complete', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  // Pay selected order_items for an order (body: { itemIds: [1,2,3] })
  app.post('/api/orders/:id/pay-items', requireStaff, async (req, res) => {
    const orderId = req.params.id;
    const { itemIds } = req.body;
    if (!Array.isArray(itemIds) || itemIds.length === 0) return res.status(400).json({ error: 'itemIds required' });
    const placeholders = itemIds.map(() => '?').join(',');
    try {
      await db.run(`UPDATE order_items SET paid = 1 WHERE order_id = ? AND id IN (${placeholders})`, [orderId, ...itemIds]);

      // if all items are now paid, mark order as paid
      const unpaid = await db.get('SELECT COUNT(*) as cnt FROM order_items WHERE order_id = ? AND (paid IS NULL OR paid = 0)', orderId);
      if (unpaid && unpaid.cnt === 0) {
        await db.run('UPDATE orders SET status = ? WHERE id = ?', 'paid', orderId);
      }

      res.json({ ok: true });
    } catch (err) {
      console.error('pay-items error', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  // Combined view of unpaid items for a table across all orders
  // Returns each item individually (qty expanded to separate rows) for fine-grained payment selection
  app.get('/api/tables/:number/items', requireStaff, async (req, res) => {
    const tableNumber = req.params.number;
    try {
      const rows = await db.all(
        `SELECT oi.id as id, oi.order_id, oi.qty, oi.notes, oi.variant, COALESCE(oi.paid,0) as paid,
                i.name, i.note_options, COALESCE(oi.unit_price, i.price) as price,
                o.table_number
         FROM order_items oi
         JOIN items i ON oi.item_id = i.id
         JOIN orders o ON oi.order_id = o.id
         WHERE o.table_number = ? AND COALESCE(oi.paid,0) = 0
         ORDER BY o.created_at ASC, oi.id ASC`,
        tableNumber
      );
      
      // Expand rows so each qty unit becomes a separate entry for individual selection
      const expanded = [];
      rows.forEach(row => {
        const line = itemChoices.orderedLine(row.name, row.variant, row.notes, row.note_options);
        for (let i = 0; i < Math.min(row.qty, MAX_QTY); i++) {
          expanded.push({
            id: `${row.id}-${i}`,  // unique ID per unit
            order_item_id: row.id,  // original order_item id for backend reference
            order_id: row.order_id,
            name: line.name,
            price: row.price,
            notes: line.notes,
            table_number: row.table_number
          });
        }
      });
      
      res.json(expanded);
    } catch (err) {
      console.error('table items error', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  // Pay selected items across all orders of a table
  // Expects itemIds array with format ["123-0", "123-1", ...] where 123 is order_item_id
  app.post('/api/tables/:number/pay-items', requireStaff, async (req, res) => {
    const tableNumber = req.params.number;
    const { itemIds } = req.body;
    if (!Array.isArray(itemIds) || itemIds.length === 0) return res.status(400).json({ error: 'itemIds required' });
    
    try {
      // Parse expanded IDs back to order_item_ids and count how many of each
      const counts = {};
      new Set(itemIds.map(String)).forEach(id => {
        const match = id.match(/^(\d+)-\d+$/);
        if (match) {
          const oiId = parseInt(match[1], 10);
          counts[oiId] = (counts[oiId] || 0) + 1;
        }
      });
      
      const orderItemIds = Object.keys(counts).map(k => parseInt(k, 10));
      if (orderItemIds.length === 0) return res.status(400).json({ error: 'no valid item ids' });
      
      const processed = await withTransaction(async (tx) => {
        // Validate these still unpaid order_items belong to the table
        const placeholders = orderItemIds.map(() => '?').join(',');
        const valid = await tx.all(
          `SELECT oi.id, oi.order_id, oi.item_id, oi.qty, oi.notes, oi.variant, oi.unit_price FROM order_items oi
           JOIN orders o ON oi.order_id = o.id
           WHERE o.table_number = ? AND COALESCE(oi.paid,0) = 0 AND oi.id IN (${placeholders})`,
          [tableNumber, ...orderItemIds]
        );
      
        if (valid.length === 0) return 0;
      
        // Handle partial payments by splitting order_items
        const affectedOrderIds = new Set();
        for (const row of valid) {
          const selectedCount = counts[row.id] || 0;
          if (selectedCount >= row.qty) {
            // All units selected: mark fully paid
            await tx.run('UPDATE order_items SET paid = 1 WHERE id = ?', row.id);
            affectedOrderIds.add(row.order_id);
          } else if (selectedCount > 0 && selectedCount < row.qty) {
            // Partial payment: split the row
            // 1. Create new paid row with selectedCount
            await tx.run(
              'INSERT INTO order_items (order_id, item_id, qty, notes, variant, unit_price, paid) VALUES (?, ?, ?, ?, ?, ?, 1)',
              [row.order_id, row.item_id, selectedCount, row.notes, row.variant, row.unit_price]
            );
            // 2. Update original row to remaining unpaid qty
            const remaining = row.qty - selectedCount;
            await tx.run('UPDATE order_items SET qty = ? WHERE id = ?', [remaining, row.id]);
            affectedOrderIds.add(row.order_id);
          }
        }
      
        // Mark orders as paid if no unpaid items remain
        for (const oid of affectedOrderIds) {
          const unpaid = await tx.get('SELECT COUNT(*) as cnt FROM order_items WHERE order_id = ? AND COALESCE(paid,0) = 0', oid);
          if (unpaid && unpaid.cnt === 0) {
            await tx.run('UPDATE orders SET status = ? WHERE id = ?', 'paid', oid);
          }
        }
        return valid.length;
      });
      if (processed === 0) return res.status(409).json({ error: 'Die Posten sind bereits bezahlt oder gehören nicht zu diesem Tisch' });

      res.json({ ok: true, processed });
    } catch (err) {
      console.error('table pay-items error', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  // --- Admin reports ---
  // Summary revenue for a date (paid items only)
  app.get('/api/admin/reports/summary', async (req, res) => {
    try {
      const date = (req.query.date || '').trim();
      let query, params;
      if (date) {
        query = `SELECT COALESCE(SUM(oi.qty * COALESCE(oi.unit_price, i.price)), 0) as revenuePaid
         FROM order_items oi
         JOIN orders o ON oi.order_id = o.id
         JOIN items i ON oi.item_id = i.id
         WHERE COALESCE(oi.paid,0) = 1 AND DATE(o.created_at) = DATE(?)`;
        params = [date];
      } else {
        query = `SELECT COALESCE(SUM(oi.qty * COALESCE(oi.unit_price, i.price)), 0) as revenuePaid
         FROM order_items oi
         JOIN orders o ON oi.order_id = o.id
         JOIN items i ON oi.item_id = i.id
         WHERE COALESCE(oi.paid,0) = 1`;
        params = [];
      }
      const row = await db.get(query, ...params);
      res.json({ date: date || null, revenuePaid: row?.revenuePaid || 0 });
    } catch (err) {
      console.error('report summary error', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  // Summary revenue including unpaid items (all items total)
  app.get('/api/admin/reports/summary-all', async (req, res) => {
    try {
      const date = (req.query.date || '').trim();
      let query, params;
      if (date) {
        query = `SELECT COALESCE(SUM(oi.qty * COALESCE(oi.unit_price, i.price)), 0) as revenueAll
         FROM order_items oi
         JOIN orders o ON oi.order_id = o.id
         JOIN items i ON oi.item_id = i.id
         WHERE DATE(o.created_at) = DATE(?)`;
        params = [date];
      } else {
        query = `SELECT COALESCE(SUM(oi.qty * COALESCE(oi.unit_price, i.price)), 0) as revenueAll
         FROM order_items oi
         JOIN orders o ON oi.order_id = o.id
         JOIN items i ON oi.item_id = i.id`;
        params = [];
      }
      const row = await db.get(query, ...params);
      res.json({ date: date || null, revenueAll: row?.revenueAll || 0 });
    } catch (err) {
      console.error('report summary-all error', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  // Orders for a date (or all if no date)
  app.get('/api/admin/reports/orders', async (req, res) => {
    try {
      const date = (req.query.date || '').trim();
      let query, params;
      if (date) {
        query = `SELECT * FROM orders WHERE DATE(created_at) = DATE(?) ORDER BY created_at DESC`;
        params = [date];
      } else {
        query = `SELECT * FROM orders ORDER BY created_at DESC`;
        params = [];
      }
      const rows = await db.all(query, ...params);
      res.json(rows);
    } catch (err) {
      console.error('report orders error', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  // Per-item sales for a date (or all if no date): total sold qty and paid revenue
  app.get('/api/admin/reports/items', async (req, res) => {
    try {
      const date = (req.query.date || '').trim();
      let query, params;
      if (date) {
        query = `SELECT i.id as item_id, ${ORDERED_NAME_SQL} as name,
                COALESCE(SUM(oi.qty),0) as soldQty,
                COALESCE(SUM(CASE WHEN COALESCE(oi.paid,0)=1 THEN oi.qty ELSE 0 END),0) as paidQty,
                COALESCE(SUM(CASE WHEN COALESCE(oi.paid,0)=1 THEN (oi.qty * COALESCE(oi.unit_price, i.price)) ELSE 0 END),0) as revenuePaid
         FROM order_items oi
         JOIN orders o ON oi.order_id = o.id
         JOIN items i ON i.id = oi.item_id
         WHERE DATE(o.created_at) = DATE(?)
         GROUP BY i.id, i.name, oi.variant
         ORDER BY soldQty DESC`;
        params = [date];
      } else {
        query = `SELECT i.id as item_id, ${ORDERED_NAME_SQL} as name,
                COALESCE(SUM(oi.qty),0) as soldQty,
                COALESCE(SUM(CASE WHEN COALESCE(oi.paid,0)=1 THEN oi.qty ELSE 0 END),0) as paidQty,
                COALESCE(SUM(CASE WHEN COALESCE(oi.paid,0)=1 THEN (oi.qty * COALESCE(oi.unit_price, i.price)) ELSE 0 END),0) as revenuePaid
         FROM order_items oi
         JOIN orders o ON oi.order_id = o.id
         JOIN items i ON i.id = oi.item_id
         GROUP BY i.id, i.name, oi.variant
         ORDER BY soldQty DESC`;
        params = [];
      }
      const rows = await db.all(query, ...params);
      res.json(rows);
    } catch (err) {
      console.error('report items error', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  // Revenue time series (paid items grouped by time bucket of order creation)
  app.get('/api/admin/reports/timeseries', async (req, res) => {
    try {
      // Bucket size in minutes (default 30)
      const bucket = Math.max(1, Math.min(1440, parseInt(req.query.bucket, 10) || 30));
      const rows = await db.all(
        `SELECT o.created_at, COALESCE(oi.paid,0) as paid, (oi.qty * COALESCE(oi.unit_price, i.price)) as amount
         FROM order_items oi
         JOIN orders o ON oi.order_id = o.id
         JOIN items i ON oi.item_id = i.id
         WHERE o.created_at IS NOT NULL
         ORDER BY o.created_at ASC`
      );
      // Group in JS into buckets to build cumulative + per-bucket revenue
      const map = new Map();
      const bucketMs = bucket * 60 * 1000;
      for (const r of rows) {
        const t = parseNaiveDate(r.created_at);
        if (isNaN(t)) continue;
        const slot = Math.floor(t / bucketMs) * bucketMs;
        if (!map.has(slot)) map.set(slot, { t: slot, paid: 0, all: 0 });
        const entry = map.get(slot);
        entry.all += r.amount;
        if (r.paid === 1) entry.paid += r.amount;
      }
      const series = Array.from(map.values()).sort((a, b) => a.t - b.t);
      let cumPaid = 0, cumAll = 0;
      const out = series.map(s => {
        cumPaid += s.paid; cumAll += s.all;
        const d = new Date(s.t);
        const label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        return { time: label, paid: Number(s.paid.toFixed(2)), all: Number(s.all.toFixed(2)), cumPaid: Number(cumPaid.toFixed(2)), cumAll: Number(cumAll.toFixed(2)) };
      });
      res.json(out);
    } catch (err) {
      console.error('report timeseries error', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  // Admin: read/update app settings (feature flags)
  async function adminSettings() {
    return {
      guestOrderingEnabled: await security.getSetting(db, 'guest_ordering_enabled') === '1',
      tableNamesPosition: await tableNamesPosition(),
      autoPaidAll: await security.getSetting(db, 'auto_paid_all') === '1',
      optionRequired: await security.getSetting(db, 'option_required') === '1',
      tourRepeatDays: await tourRepeatDays(),
      itemOrder: await itemOrder()
    };
  }

  app.get('/api/admin/settings', async (req, res) => {
    try {
      res.json(await adminSettings());
    } catch (err) {
      res.status(500).json({ error: 'db error' });
    }
  });

  app.post('/api/admin/settings', async (req, res) => {
    try {
      const { guestOrderingEnabled, tableNamesPosition: namesPosition, autoPaidAll, optionRequired, tourRepeatDays: tourDays, itemOrder: newItemOrder } = req.body || {};
      const parsedItemOrder = newItemOrder === undefined ? null : staffProfiles.parseIds(newItemOrder);
      if (namesPosition !== undefined && namesPosition !== 'before' && namesPosition !== 'after') {
        return res.status(400).json({ error: 'tableNamesPosition muss before oder after sein' });
      }
      if (autoPaidAll !== undefined && typeof autoPaidAll !== 'boolean') {
        return res.status(400).json({ error: 'autoPaidAll muss true oder false sein' });
      }
      if (optionRequired !== undefined && typeof optionRequired !== 'boolean') {
        return res.status(400).json({ error: 'optionRequired muss true oder false sein' });
      }
      if (tourDays !== undefined && !(Number.isInteger(tourDays) && tourDays >= 0 && tourDays <= MAX_TOUR_DAYS)) {
        return res.status(400).json({ error: `Bitte eine ganze Zahl von 0 bis ${MAX_TOUR_DAYS} eingeben.` });
      }
      if (typeof guestOrderingEnabled === 'boolean') {
        await db.run(
          'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
          ['guest_ordering_enabled', guestOrderingEnabled ? '1' : '0']
        );
      }
      if (autoPaidAll !== undefined) await security.setSetting(db, 'auto_paid_all', autoPaidAll ? '1' : '0');
      if (optionRequired !== undefined) await security.setSetting(db, 'option_required', optionRequired ? '1' : '0');
      if (tourDays !== undefined) await security.setSetting(db, 'tour_repeat_days', String(tourDays));
      if (parsedItemOrder) await security.setSetting(db, 'item_order', JSON.stringify(parsedItemOrder));
      if (namesPosition) await security.setSetting(db, 'table_names_position', namesPosition);
      res.json(await adminSettings());
    } catch (err) {
      if (err instanceof InputError) return res.status(400).json({ error: err.message });
      res.status(500).json({ error: 'db error' });
    }
  });

  app.post('/api/admin/legal', async (req, res) => {
    try {
      await saveLegal(db, req.body || {});
      res.json(await getLegal(db));
    } catch (err) {
      if (err instanceof InputError) return res.status(400).json({ error: err.message });
      console.error('POST /api/admin/legal', err);
      res.status(500).json({ error: 'db error' });
    }
  });

  // Admin: Reset all orders (dangerous)
  app.post('/api/admin/reset', async (req, res) => {
    try {
      // Delete all orders (order_items are ON DELETE CASCADE)
      await db.run('DELETE FROM orders');
      await db.run('DELETE FROM order_stations');
      await db.run('DELETE FROM stations');
      // Neue Epoche: SPOCK2-Stationen leeren daraufhin ihr Druck-Ledger
      await db.run(
        `INSERT INTO app_settings (key, value) VALUES ('orders_epoch', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        crypto.randomBytes(8).toString('hex')
      );
      await db.run('DELETE FROM settlement_slips');
      // Try to reset autoincrement counters (optional)
      try { await db.run("DELETE FROM sqlite_sequence WHERE name IN ('orders','order_items','settlement_slips')"); } catch {}
      // Remove printed tickets
      try {
        if (fs.existsSync(PRINTS_DIR)) {
          const files = fs.readdirSync(PRINTS_DIR);
          for (const f of files) {
            if (f.startsWith('order-') && (f.endsWith('.txt') || f.endsWith('.pdf'))) {
              try { fs.unlinkSync(path.join(PRINTS_DIR, f)); } catch {}
            }
          }
        }
      } catch {}
      res.json({ ok: true });
    } catch (err) {
      console.error('admin reset error', err);
      res.status(500).json({ error: 'internal' });
    }
  });

  async function exportProducts(req, res, forceMode) {
    try {
      const mode = forceMode || (req.query.mode === 'current' ? 'current' : 'template');

      // Rows as [name, category, price, options, kind]
      let dataRows;
      if (mode === 'current') {
        const items = await db.all(`
          SELECT i.*, c.name as category, c.kind
          FROM items i LEFT JOIN categories c ON i.category_id = c.id
          ORDER BY c.name COLLATE NOCASE ASC, i.name COLLATE NOCASE ASC
        `);
        dataRows = items.map(item => [item.name, item.category || '', item.price, itemChoices.choicesToText(item), item.kind || '']);
      } else {
        dataRows = [
          ['A-Sauer', 'Getränke', 3.00, ''],
          ['A-Süß', 'Getränke', 3.00, ''],
          ['Aperol', 'Getränke', 7.50, ''],
          ['Apfelschorle', 'Getränke', 2.50, ''],
          ['Cola', 'Getränke', 2.50, ''],
          ['Rotwein (Flasche)', 'Getränke', 15.00, ''],
          ['Rotwein (glas)', 'Getränke', 4.50, ''],
          ['Brezelchen', 'Speisen', 3.00, ''],
          ['Brötchen', 'Speisen', 3.00, 'Mett, Salami, Käse, Lachs=4.50'],
          ['Fleischwurst', 'Speisen', 4.00, 'Ketchup,Senf'],
          ['Pommes', 'Speisen', 3.00, 'Ketchup,Mayo'],
          ['Rindsowurst', 'Speisen', 4.00, 'Ketchup,Senf']
        ];
        for (let i = 0; i < 5; i++) dataRows.push(['', '', '', '']);
        // In der Vorlage heißen die Kategorien wie ihr Bereich
        for (const row of dataRows) row.push(row[1]);
      }

      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Produkte', { views: [{ state: 'frozen', ySplit: 1 }] });
      ws.columns = [
        { header: 'Produktname', key: 'name', width: 30 },
        { header: 'Kategorie', key: 'category', width: 15 },
        { header: 'Preis', key: 'price', width: 10 },
        { header: 'Optionen', key: 'options', width: 40 },
        { header: 'Bereich', key: 'kind', width: 15 }
      ];

      // Header row styling (bold white on dark blue, centered, bordered)
      const headerRow = ws.getRow(1);
      headerRow.eachCell(cell => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF000000' } },
          bottom: { style: 'thin', color: { argb: 'FF000000' } },
          left: { style: 'thin', color: { argb: 'FF000000' } },
          right: { style: 'thin', color: { argb: 'FF000000' } }
        };
      });

      dataRows.forEach(r => {
        const row = ws.addRow({ name: r[0], category: r[1], price: r[2], options: r[3], kind: r[4] });
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          cell.alignment = { horizontal: colNumber === 1 ? 'left' : 'center', vertical: 'middle', wrapText: true };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFCCCCCC' } },
            bottom: { style: 'thin', color: { argb: 'FFCCCCCC' } },
            left: { style: 'thin', color: { argb: 'FFCCCCCC' } },
            right: { style: 'thin', color: { argb: 'FFCCCCCC' } }
          };
          if (colNumber === 3) cell.numFmt = '0.00';
        });
      });

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      const filename = mode === 'current' ? 'produkte-export.xlsx' : 'produkte-template.xlsx';
      res.setHeader('Content-Disposition', `attachment; filename=${filename}`);

      const buffer = await wb.xlsx.writeBuffer();
      res.send(Buffer.from(buffer));
    } catch (err) {
      console.error('Export error:', err);
      res.status(500).json({ error: err.message || 'Export failed' });
    }
  }

  // Admin: Export products as Excel (mode=template|current)
  // Wrap so Express does not pass `next` as the third arg (which previously forced template mode)
  app.get('/api/admin/export-products', (req, res) => exportProducts(req, res));

  // Admin: Complete PDF report (overview + orders + sold items)
  app.get('/api/admin/export-report', async (req, res) => {
    try {
      const [paidRow, allRow, orders, items, tsRows, products] = await Promise.all([
        db.get(`SELECT COALESCE(SUM(oi.qty * COALESCE(oi.unit_price, i.price)), 0) as revenuePaid
                FROM order_items oi JOIN orders o ON oi.order_id = o.id JOIN items i ON oi.item_id = i.id
                WHERE COALESCE(oi.paid,0) = 1`),
        db.get(`SELECT COALESCE(SUM(oi.qty * COALESCE(oi.unit_price, i.price)), 0) as revenueAll
                FROM order_items oi JOIN orders o ON oi.order_id = o.id JOIN items i ON oi.item_id = i.id`),
        db.all(`SELECT * FROM orders ORDER BY created_at DESC`),
        db.all(`SELECT i.id as item_id, ${ORDERED_NAME_SQL} as name, c.name as category, c.kind,
                COALESCE(SUM(oi.qty),0) as soldQty,
                COALESCE(SUM(CASE WHEN COALESCE(oi.paid,0)=1 THEN oi.qty ELSE 0 END),0) as paidQty,
                COALESCE(SUM(oi.qty * COALESCE(oi.unit_price, i.price)),0) as revenueAll,
                COALESCE(SUM(CASE WHEN COALESCE(oi.paid,0)=1 THEN (oi.qty * COALESCE(oi.unit_price, i.price)) ELSE 0 END),0) as revenuePaid
         FROM order_items oi
         JOIN orders o ON oi.order_id = o.id
         JOIN items i ON i.id = oi.item_id
         LEFT JOIN categories c ON i.category_id = c.id
         GROUP BY i.id, i.name, oi.variant, c.name, c.kind
         ORDER BY soldQty DESC`),
        db.all(
          `SELECT o.created_at, COALESCE(oi.paid,0) as paid, (oi.qty * COALESCE(oi.unit_price, i.price)) as amount
           FROM order_items oi
           JOIN orders o ON oi.order_id = o.id
           JOIN items i ON oi.item_id = i.id
           WHERE o.created_at IS NOT NULL
           ORDER BY o.created_at ASC`
        ),
        db.all(`SELECT i.name, i.price, i.available, i.note_options, i.option_prices, c.name as category
                FROM items i LEFT JOIN categories c ON i.category_id = c.id
                ORDER BY (c.name IS NULL) ASC, c.name COLLATE NOCASE ASC, i.name COLLATE NOCASE ASC`)
      ]);

      const bucketMs = 30 * 60 * 1000;
      const map = new Map();
      for (const r of tsRows) {
        const t = parseNaiveDate(r.created_at);
        if (isNaN(t)) continue;
        const slot = Math.floor(t / bucketMs) * bucketMs;
        if (!map.has(slot)) map.set(slot, { t: slot, paid: 0, all: 0 });
        const entry = map.get(slot);
        entry.all += r.amount;
        if (r.paid === 1) entry.paid += r.amount;
      }
      const seriesSorted = Array.from(map.values()).sort((a, b) => a.t - b.t);
      let cumPaid = 0, cumAll = 0;
      const series = seriesSorted.map(s => {
        cumPaid += s.paid; cumAll += s.all;
        const d = new Date(s.t);
        const label = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        return { t: s.t, time: label, cumPaid: Number(cumPaid.toFixed(2)), cumAll: Number(cumAll.toFixed(2)) };
      });

      const buffer = await buildCompleteReport({
        summaryPaid: paidRow?.revenuePaid || 0,
        summaryAll: allRow?.revenueAll || 0,
        orders,
        items,
        products: products.map(p => ({ ...p, variants: itemChoices.itemVariants(p) })),
        series,
        generatedAt: new Date(),
        logoPath: findBildmarkePath()
      });

      const stamp = generatedStamp();
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename=riker-komplettbericht-${stamp}.pdf`);
      res.send(buffer);
    } catch (err) {
      console.error('Complete report export error:', err);
      res.status(500).json({ error: err.message || 'Export failed' });
    }
  });

  // Admin: Thermal settlement slip for Spock2 (same numbers as the PDF, compact receipt)
  app.post('/api/admin/prepare-settlement', async (req, res) => {
    try {
      const [paidRow, allRow, orders, items] = await Promise.all([
        db.get(`SELECT COALESCE(SUM(oi.qty * COALESCE(oi.unit_price, i.price)), 0) as revenuePaid
                FROM order_items oi JOIN orders o ON oi.order_id = o.id JOIN items i ON oi.item_id = i.id
                WHERE COALESCE(oi.paid,0) = 1`),
        db.get(`SELECT COALESCE(SUM(oi.qty * COALESCE(oi.unit_price, i.price)), 0) as revenueAll
                FROM order_items oi JOIN orders o ON oi.order_id = o.id JOIN items i ON oi.item_id = i.id`),
        db.all(`SELECT id, status FROM orders`),
        db.all(`SELECT ${ORDERED_NAME_SQL} as name, c.name as category, c.kind,
                COALESCE(SUM(oi.qty),0) as soldQty,
                COALESCE(SUM(oi.qty * COALESCE(oi.unit_price, i.price)),0) as revenueAll,
                COALESCE(SUM(CASE WHEN COALESCE(oi.paid,0)=1 THEN (oi.qty * COALESCE(oi.unit_price, i.price)) ELSE 0 END),0) as revenuePaid
         FROM order_items oi
         JOIN orders o ON oi.order_id = o.id
         JOIN items i ON i.id = oi.item_id
         LEFT JOIN categories c ON i.category_id = c.id
         GROUP BY i.id, i.name, oi.variant, c.name, c.kind
         ORDER BY soldQty DESC`)
      ]);

      const generatedAt = new Date();
      const text = buildSettlementSlip({
        summaryPaid: paidRow?.revenuePaid || 0,
        summaryAll: allRow?.revenueAll || 0,
        orders,
        items,
        generatedAt
      });
      const filename = `order-abrechnung-${Date.now()}.txt`;
      writePrintFile(filename, text);
      const inserted = await db.run(
        `INSERT INTO settlement_slips (status, text, filename, created_at)
         VALUES (?, ?, ?, datetime('now'))`,
        ['open', text, filename]
      );
      res.json({
        ok: true,
        id: inserted.lastID,
        status: 'open',
        filename,
        bytes: Buffer.byteLength(text)
      });
    } catch (err) {
      console.error('Prepare settlement error:', err);
      res.status(500).json({ error: err.message || 'Abrechnung fehlgeschlagen' });
    }
  });

  // Admin: Export price list as Word (.docx) — title "Speisen und Getränke" with Bildmarke watermark
  app.get('/api/admin/export-pricelist', async (req, res) => {
    try {
      // Ohne ?list= stehen alle Produkte darauf, auch wenn eine Liste aktiv ist
      const list = req.query.list ? await offerLists.requireList(db, req.query.list) : null;
      const items = await db.all(`
        SELECT i.name, i.price, i.note_options, i.option_prices, c.name as category
        FROM items i LEFT JOIN categories c ON i.category_id = c.id
        WHERE COALESCE(i.available, 1) = 1 AND ${offerLists.OFFERED_SQL}
        ORDER BY (c.name IS NULL) ASC, c.name COLLATE NOCASE ASC, i.name COLLATE NOCASE ASC
      `, list ? list.id : null);

      // Group items by category
      const groups = new Map();
      for (const it of items) {
        const cat = it.category || 'Sonstiges';
        if (!groups.has(cat)) groups.set(cat, []);
        const variants = itemChoices.itemVariants(it);
        // Mit eigenen Preisen eine Zeile je Auswahl, z. B. „Brötchen Lachs“
        if (variants.length) groups.get(cat).push(...variants.map(v => ({ name: `${it.name} ${v.name}`, price: v.price })));
        else groups.get(cat).push(it);
      }

      const logoBuffer = loadBildmarke();

      // Build a centered, behind-text watermark that keeps the logo's native aspect ratio
      let header;
      if (logoBuffer) {
        const natural = pngSize(logoBuffer) || { width: 420, height: 420 };
        const transformation = fitImage(natural, 520, 520);
        header = new Header({
          children: [
            new Paragraph({
              children: [
                new ImageRun({
                  type: 'png',
                  data: logoBuffer,
                  transformation,
                  floating: {
                    horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, align: HorizontalPositionAlign.CENTER },
                    verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, align: VerticalPositionAlign.CENTER },
                    behindDocument: true,
                    allowOverlap: true
                  }
                })
              ]
            })
          ]
        });
      }

      const children = [];
      children.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 400 },
        children: [new TextRun({ text: 'Speisen und Getränke', bold: true, size: 56, font: PRICE_LIST_FONT })]
      }));

      for (const [cat, list] of groups) {
        children.push(new Paragraph({
          spacing: { before: 280, after: 120 },
          heading: HeadingLevel.HEADING_1,
          children: [new TextRun({ text: cat, bold: true, size: 32, font: PRICE_LIST_FONT })]
        }));
        for (const it of list) {
          const price = (Number(it.price) || 0).toFixed(2).replace('.', ',') + ' €';
          children.push(new Paragraph({
            tabStops: [{ type: TabStopType.RIGHT, position: TabStopPosition.MAX, leader: LeaderType.DOT }],
            spacing: { after: 80 },
            children: [
              new TextRun({ text: it.name, size: 24, font: PRICE_LIST_FONT }),
              new TextRun({ text: `\t${price}`, size: 24, bold: true, font: PRICE_LIST_FONT })
            ]
          }));
        }
      }

      const doc = new Document({
        styles: {
          default: {
            document: {
              run: { font: PRICE_LIST_FONT, size: 24 }
            },
            heading1: {
              run: { font: PRICE_LIST_FONT, bold: true, size: 32 }
            }
          }
        },
        sections: [{
          headers: header ? { default: header } : undefined,
          children
        }]
      });

      const buffer = await Packer.toBuffer(doc);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      res.setHeader('Content-Disposition', 'attachment; filename=speisen-und-getraenke.docx');
      res.send(buffer);
    } catch (err) {
      if (err instanceof InputError) return res.status(400).json({ error: err.message });
      console.error('Pricelist export error:', err);
      res.status(500).json({ error: err.message || 'Export failed' });
    }
  });

  // Backward-compatible endpoint for template export
  app.get('/api/admin/export-template', async (req, res) => {
    await exportProducts(req, res, 'template');
  });

  // Admin: Import products from Excel (.xlsx) or CSV
  app.post('/api/admin/import-products', upload.single('file'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

      // Build a list of { values: {header->text}, line } records from xlsx or csv
      const records = [];
      const fileName = (req.file.originalname || '').toLowerCase();

      if (fileName.endsWith('.csv')) {
        const text = req.file.buffer.toString('utf8').replace(/^\uFEFF/, '');
        const lines = text.split(/\r?\n/);
        if (lines.length === 0 || lines[0].trim() === '') {
          return res.status(400).json({ error: 'No data found in spreadsheet' });
        }
        const headers = parseCsvLine(lines[0]).map(h => h.trim());
        for (let i = 1; i < lines.length; i++) {
          if (lines[i].trim() === '') continue;
          const cells = parseCsvLine(lines[i]);
          const obj = {};
          headers.forEach((h, idx) => { obj[h] = cells[idx] != null ? cells[idx] : ''; });
          records.push({ values: obj, line: i + 1 });
        }
      } else {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(req.file.buffer);
        const worksheet = workbook.worksheets[0];
        if (!worksheet) return res.status(400).json({ error: 'No data found in spreadsheet' });
        const headers = [];
        worksheet.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => { headers[col] = cellText(cell).trim(); });
        for (let r = 2; r <= worksheet.rowCount; r++) {
          const row = worksheet.getRow(r);
          const obj = {};
          for (let col = 1; col < headers.length; col++) {
            const key = headers[col];
            if (!key) continue;
            obj[key] = cellText(row.getCell(col));
          }
          records.push({ values: obj, line: r });
        }
      }

      if (records.length === 0) {
        return res.status(400).json({ error: 'No data found in spreadsheet' });
      }

      // Validate and prepare data
      const results = { success: 0, errors: [], withoutKind: [] };
      const kindInFile = new Map(); // categoryId -> Bereich aus einer früheren Zeile

      for (const rec of records) {
        const row = rec.values;
        const lineNum = rec.line;

        // Extract and trim values
        const name = String(row['Produktname'] || row['Name'] || '').trim();
        const categoryName = String(row['Kategorie'] || row['Category'] || '').trim();
        const priceStr = String(row['Preis'] || row['Price'] || '0').trim().replace(',', '.');

        // Validation
        if (!name) {
          results.errors.push({ line: lineNum, error: 'Produktname fehlt' });
          continue;
        }

        const price = parseFloat(priceStr);
        if (isNaN(price)) {
          results.errors.push({ line: lineNum, error: `Ungültiger Preis: "${priceStr}"` });
          continue;
        }

        try {
          const { noteOptions, optionPrices } = itemChoices.textToChoices(String(row['Optionen'] || row['Options'] || ''));

          // Bereich der Kategorie, freiwillig
          const kindText = String(row['Bereich'] || '').trim();
          const kind = kindText ? parseKind(kindText) : null;

          // Get or create category
          let categoryId = null;
          if (categoryName) {
            let category = await db.get('SELECT id FROM categories WHERE name = ?', categoryName);
            if (!category) {
              const result = await db.run('INSERT INTO categories (name, kind) VALUES (?, ?)', [categoryName, kind]);
              categoryId = result.lastID;
            } else {
              categoryId = category.id;
            }
            if (kind) {
              const earlier = kindInFile.get(categoryId);
              if (earlier && earlier !== kind) throw new InputError(`Kategorie „${categoryName}“ steht weiter oben unter „${earlier}“, hier unter „${kind}“.`);
              kindInFile.set(categoryId, kind);
              await db.run('UPDATE categories SET kind = ? WHERE id = ?', [kind, categoryId]);
            }
          }
          
          // Check if product already exists
          const existing = await db.get(
            'SELECT id FROM items WHERE name = ? AND category_id = ?',
            [name, categoryId]
          );
          
          if (existing) {
            // Update existing product
            await db.run(
              'UPDATE items SET price = ?, note_options = ?, option_prices = ? WHERE id = ?',
              [price, noteOptions, optionPrices, existing.id]
            );
          } else {
            // Insert new product
            await db.run(
              'INSERT INTO items (name, category_id, price, available, note_options, option_prices) VALUES (?, ?, ?, 1, ?, ?)',
              [name, categoryId, price, noteOptions, optionPrices]
            );
          }
          
          results.success++;
        } catch (err) {
          results.errors.push({ line: lineNum, error: err.message });
        }
      }
      
      results.withoutKind = (await db.all('SELECT name FROM categories WHERE kind IS NULL ORDER BY name COLLATE NOCASE ASC')).map(c => c.name);
      res.json(results);
    } catch (err) {
      console.error('Import error:', err);
      res.status(500).json({ error: err.message || 'Import failed' });
    }
  });

  // fallback to index.html for client-side routing (Express 5: use middleware instead of '*')
  app.use((req, res) => {
    if (fs.existsSync(path.join(publicDir, 'index.html'))) res.sendFile(path.join(publicDir, 'index.html'));
    else res.status(404).send('Not found');
  });

  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Server running on port ${port}`));
}

start().catch(err => {
  console.error('Failed to start', err);
  process.exit(1);
});
