PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT -- Bereich in der Abrechnung: Speisen oder Getränke
);

CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER REFERENCES categories(id),
  name TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0,
  available INTEGER DEFAULT 1,
  note_options TEXT,
  option_prices TEXT, -- eigene Preise der Auswahl als JSON, z. B. {"Lachs":4.5}
  color TEXT
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  table_number TEXT,
  waiter TEXT,
  total REAL DEFAULT 0,
  status TEXT DEFAULT 'open',
  created_at TEXT,
  is_guest INTEGER DEFAULT 0,
  customer_name TEXT
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER REFERENCES orders(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES items(id),
  qty INTEGER DEFAULT 1,
  notes TEXT,
  paid INTEGER DEFAULT 0,
  unit_price REAL,
  variant TEXT -- gewählte Auswahl mit eigenem Preis, Teil des Namens
);

CREATE TABLE IF NOT EXISTS tables (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT NOT NULL UNIQUE,
  auto_paid INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS settlement_slips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  status TEXT NOT NULL DEFAULT 'open',
  text TEXT NOT NULL,
  filename TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

-- Druck-/Erledigt-Status pro SPOCK2-Station (z. B. kitchen, counter)
CREATE TABLE IF NOT EXISTS order_stations (
  order_id INTEGER NOT NULL,
  station TEXT NOT NULL,
  printed_at TEXT,
  completed_at TEXT,
  PRIMARY KEY (order_id, station)
);

-- Zuletzt gesehene SPOCK2-Stationen (Nachhol-Feed); aktive Stationen müssen
-- eine Bestellung drucken oder überspringen, bevor sie schließt
CREATE TABLE IF NOT EXISTS stations (
  station TEXT PRIMARY KEY,
  last_seen_at TEXT NOT NULL,
  feed_after_id INTEGER DEFAULT 0
);

-- Admin-Sitzungen (express-session)
CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Angebotslisten (z. B. Prunksitzung, Kinderfasching). Gespeichert ist, was in
-- einer Liste fehlt: So steht ein neues Produkt überall, bis es jemand abwählt.
CREATE TABLE IF NOT EXISTS offer_lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS offer_list_hidden (
  list_id INTEGER NOT NULL REFERENCES offer_lists(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  PRIMARY KEY (list_id, item_id)
);

-- Name und Ansicht der Bedienungen, je Gerät (Cookie riker_profile)
CREATE TABLE IF NOT EXISTS staff_profiles (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  used_at INTEGER NOT NULL
);
