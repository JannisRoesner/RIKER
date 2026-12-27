const crypto = require('crypto');
const { promisify } = require('util');
const session = require('express-session');

const scrypt = promisify(crypto.scrypt);
const HASH_PREFIX = 'scrypt$';
const SESSION_MAX_AGE_MS = 1000 * 60 * 60 * 24 * 7;
const MIN_PASSWORD_LENGTH = 12;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, 32);
  return `${HASH_PREFIX}${salt.toString('base64')}$${key.toString('base64')}`;
}

function isHash(value) {
  return typeof value === 'string' && value.startsWith(HASH_PREFIX);
}

async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || !isHash(stored)) return false;
  const [, salt, key] = stored.split('$');
  const expected = Buffer.from(key, 'base64');
  const actual = await scrypt(password, Buffer.from(salt, 'base64'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

async function getSetting(db, key) {
  const row = await db.get('SELECT value FROM app_settings WHERE key = ?', key);
  return row ? row.value : null;
}

async function setSetting(db, key, value) {
  await db.run(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value]
  );
}

// Legt beim Start das Admin-Passwort fest. In der Datenbank steht nur der Hash.
//   - Ein neuer oder geänderter ADMIN_PASSWORD-Wert gilt ab dem nächsten Start.
//   - Ein im Admin-Bereich geändertes Passwort bleibt gültig, solange sich
//     ADMIN_PASSWORD nicht ändert.
//   - "admin" gilt nie. Ohne brauchbares Passwort wird eines erzeugt und einmal
//     ins Log geschrieben, damit Kasse und SPOCK2 trotzdem starten.
async function initAdminPassword(db, envValue) {
  let envPassword = envValue || '';
  if (envPassword === 'admin') {
    console.warn('WARNUNG: ADMIN_PASSWORD "admin" ist nicht erlaubt und wird ignoriert.');
    envPassword = '';
  }
  if (envPassword && envPassword.length < MIN_PASSWORD_LENGTH) {
    console.warn(`WARNUNG: ADMIN_PASSWORD ist kürzer als ${MIN_PASSWORD_LENGTH} Zeichen.`);
  }

  let stored = await getSetting(db, 'admin_password');
  if (stored === 'admin') stored = null;
  const legacyPlaintext = !!stored && !isHash(stored);
  if (legacyPlaintext) {
    // Ältere Version: Klartext übernehmen, aber nur noch als Hash speichern
    const same = stored === envPassword;
    stored = await hashPassword(stored);
    await setSetting(db, 'admin_password', stored);
    if (envPassword) {
      await setSetting(db, 'admin_password_env', await hashPassword(envPassword));
      if (!same) {
        console.warn('WARNUNG: Es gilt weiter das im Admin-Bereich gesetzte Passwort. Zum Zurücksetzen ADMIN_PASSWORD auf einen neuen Wert ändern.');
      }
    }
    return;
  }

  if (envPassword) {
    const lastEnv = await getSetting(db, 'admin_password_env');
    if (stored && await verifyPassword(envPassword, lastEnv)) return;
    const hash = await hashPassword(envPassword);
    await setSetting(db, 'admin_password', hash);
    await setSetting(db, 'admin_password_env', hash);
    await db.run('DELETE FROM sessions');
    return;
  }

  if (!stored) {
    const generated = crypto.randomBytes(12).toString('base64url');
    await setSetting(db, 'admin_password', await hashPassword(generated));
    await db.run('DELETE FROM sessions');
    console.warn('WARNUNG: Kein sicheres ADMIN_PASSWORD gesetzt. Es wurde ein Admin-Passwort erzeugt:');
    console.warn(`    ${generated}`);
    console.warn('Es wird nur dieses eine Mal angezeigt. Zum Ändern ADMIN_PASSWORD setzen oder den Admin-Bereich nutzen.');
  }
}

async function resolveSessionSecret(db, envValue) {
  if (envValue) return envValue;
  let secret = await getSetting(db, 'session_secret');
  if (!secret) {
    secret = crypto.randomBytes(32).toString('hex');
    await setSetting(db, 'session_secret', secret);
  }
  return secret;
}

// Sitzungen in SQLite: überstehen einen Neustart und wachsen nicht im RAM
class SqliteSessionStore extends session.Store {
  constructor(db) {
    super();
    this.db = db;
    this.cleanup();
    setInterval(() => this.cleanup(), 1000 * 60 * 60).unref();
  }

  static expiry(sess) {
    const expires = sess && sess.cookie && sess.cookie.expires;
    return expires ? new Date(expires).getTime() : Date.now() + SESSION_MAX_AGE_MS;
  }

  cleanup() {
    this.db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now())
      .catch(err => console.warn('session cleanup failed:', err.message || err));
  }

  get(sid, cb) {
    this.db.get('SELECT data FROM sessions WHERE sid = ? AND expires_at >= ?', [sid, Date.now()])
      .then(row => (row ? JSON.parse(row.data) : null))
      .then(data => cb(null, data), cb);
  }

  set(sid, sess, cb = () => {}) {
    this.db.run(
      `INSERT INTO sessions (sid, data, expires_at) VALUES (?, ?, ?)
       ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at`,
      [sid, JSON.stringify(sess), SqliteSessionStore.expiry(sess)]
    ).then(() => cb(null), cb);
  }

  touch(sid, sess, cb = () => {}) {
    this.db.run('UPDATE sessions SET expires_at = ? WHERE sid = ?', [SqliteSessionStore.expiry(sess), sid])
      .then(() => cb(null), cb);
  }

  destroy(sid, cb = () => {}) {
    this.db.run('DELETE FROM sessions WHERE sid = ?', sid).then(() => cb(null), cb);
  }

  destroyOthers(sid) {
    return this.db.run('DELETE FROM sessions WHERE sid <> ?', sid);
  }
}

// Bremst das Durchprobieren von Passwörtern, pro Adresse
function createAttemptLimiter({ max = 10, windowMs = 5 * 60 * 1000 } = {}) {
  const attempts = new Map();
  return {
    // Zählt den Versuch sofort, damit parallele Anfragen nicht vorbeikommen
    take(key) {
      const now = Date.now();
      if (attempts.size > 1000) {
        for (const [k, v] of attempts) if (v.resetAt <= now) attempts.delete(k);
      }
      let entry = attempts.get(key);
      if (!entry || entry.resetAt <= now) {
        entry = { count: 0, resetAt: now + windowMs };
        attempts.set(key, entry);
      }
      entry.count++;
      return entry.count <= max ? 0 : Math.ceil((entry.resetAt - now) / 1000);
    },
    reset(key) { attempts.delete(key); }
  };
}

// Kein upgrade-insecure-requests und kein HSTS: RIKER läuft auch per HTTP im LAN
function securityHeaders(req, res, next) {
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'"
  ].join('; '));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
}

// Optionaler Zugangsschutz für alles (HTTP Basic Auth), wenn RIKER über das
// Internet erreichbar ist. SPOCK2 braucht dafür nur die Zugangsdaten in der
// RIKER-URL: https://kasse:<passwort>@riker.example.de
// Der Benutzername ist beliebig.
function requireAccessPassword(accessPassword) {
  const digest = value => crypto.createHash('sha256').update(value).digest();
  const expected = digest(accessPassword);
  return (req, res, next) => {
    const [scheme, encoded] = (req.headers.authorization || '').split(' ');
    if (/^basic$/i.test(scheme) && encoded) {
      const credentials = Buffer.from(encoded, 'base64').toString('utf8');
      const password = credentials.slice(credentials.indexOf(':') + 1);
      if (crypto.timingSafeEqual(digest(password), expected)) return next();
    }
    // Der Healthcheck im Container liest nur die Speisekarte
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
    if (local && req.method === 'GET' && req.path === '/api/menu') return next();
    res.setHeader('WWW-Authenticate', 'Basic realm="RIKER", charset="UTF-8"');
    res.status(401).json({ error: 'Zugangspasswort erforderlich' });
  };
}

// Schreibzugriffe, die eine fremde Website im Browser auslöst. Andere Clients
// wie SPOCK2 senden diesen Header nicht und sind nicht betroffen.
function blockCrossSiteWrites(req, res, next) {
  const read = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  if (!read && req.headers['sec-fetch-site'] === 'cross-site') {
    return res.status(403).json({ error: 'Anfrage von fremder Website abgelehnt' });
  }
  next();
}

// TRUST_PROXY: Anzahl der Proxys ("1") oder Adressen/Netze ("172.18.0.0/16")
function parseTrustProxy(value) {
  if (!value) return false;
  return /^\d+$/.test(value) ? Number(value) : value;
}

module.exports = {
  MIN_PASSWORD_LENGTH,
  SESSION_MAX_AGE_MS,
  SqliteSessionStore,
  blockCrossSiteWrites,
  createAttemptLimiter,
  hashPassword,
  initAdminPassword,
  parseTrustProxy,
  requireAccessPassword,
  resolveSessionSecret,
  securityHeaders,
  setSetting,
  verifyPassword
};
