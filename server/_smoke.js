// Reusable regression smoke test for RIKER. Run against a live server:
//   $env:PORT=3999; $env:ADMIN_PASSWORD="smoke-test-passwort"; node index.js   (in one terminal)
//   $env:ADMIN_PASSWORD="smoke-test-passwort"; node _smoke.js 3999              (in another)
// Exits non-zero if any check fails. Cleans up the test order it creates.
// Sets the PIN to a test value, so never run it against a live register.
const sqlite3 = require('sqlite3');
const { open } = require('sqlite');
const path = require('path');

const PORT = process.argv[2] || process.env.SMOKE_PORT || '3999';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'smoke-test-passwort';
const SMOKE_PIN = '80491735';
const base = `http://localhost:${PORT}`;
const DB_FILE = path.join(__dirname, '..', 'data', 'db.sqlite');

let failures = 0;
function check(name, cond, extra) {
  const ok = !!cond;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!ok) failures++;
  return ok;
}

async function main() {
  // Alle Prüfungen laufen angemeldet; anon() ist ein Zugriff ohne Anmeldung
  const anon = globalThis.fetch;
  let sessionCookie = '';
  const fetch = (url, options = {}) => anon(url, { ...options, headers: { Cookie: sessionCookie, ...options.headers } });

  // --- Auth ---
  let r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: ADMIN_PASSWORD }) });
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  check('POST /api/auth/login 200 + cookie', r.status === 200 && !!cookie);
  sessionCookie = cookie;
  const auth = { Cookie: cookie, 'Content-Type': 'application/json' };

  // --- Public endpoints ---
  const menu = await (await fetch(base + '/api/menu')).json();
  check('GET /api/menu is array', Array.isArray(menu), `categories=${menu.length}`);
  const tables = await (await fetch(base + '/api/tables')).json();
  check('GET /api/tables is array', Array.isArray(tables), `tables=${tables.length}`);
  const pub = await (await fetch(base + '/api/settings')).json();
  check('GET /api/settings has guestOrderingEnabled', typeof pub.guestOrderingEnabled === 'boolean');

  // Admin gate without cookie -> 401
  r = await anon(base + '/api/admin/items');
  check('admin gate rejects anonymous (401)', r.status === 401, `status=${r.status}`);

  // --- Access control ---
  for (const [method, url] of [
    ['GET', '/api/orders'], ['GET', '/api/profile'], ['PUT', '/api/profile'], ['GET', '/api/item-popularity'], ['GET', '/api/tables'], ['GET', '/api/tables/1/items'], ['GET', '/api/settlements'],
    ['GET', '/api/station-info'], ['POST', '/api/orders'], ['POST', '/api/orders/1/pay'], ['POST', '/api/orders/1/pay-items'],
    ['POST', '/api/orders/1/printed'], ['POST', '/api/orders/1/complete'], ['POST', '/api/settlements/1/complete'],
    ['POST', '/api/tables/1/pay-items'], ['POST', '/api/admin/pin'], ['POST', '/api/admin/legal']
  ]) {
    r = await anon(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : '{}' });
    check(`${method} ${url} rejects anonymous (401)`, r.status === 401, `status=${r.status}`);
  }
  const json = { 'Content-Type': 'application/json' };
  const pinLogin = (pin) => anon(base + '/api/auth/login', { method: 'POST', headers: json, body: JSON.stringify({ pin }) });
  for (const pin of ['1234', '123456', '000000', '271828', '12345678', 'abcdefgh']) {
    r = await fetch(base + '/api/admin/pin', { method: 'POST', headers: json, body: JSON.stringify({ pin }) });
    check(`weak PIN ${pin} rejected (400)`, r.status === 400, `status=${r.status}`);
  }
  r = await fetch(base + '/api/admin/pin', { method: 'POST', headers: json, body: JSON.stringify({ pin: SMOKE_PIN }) });
  check('POST /api/admin/pin', r.status === 200, `status=${r.status}`);
  check('wrong PIN rejected (401)', (await pinLogin('99911122')).status === 401);
  r = await pinLogin(SMOKE_PIN);
  const pinCookie = { Cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  check('PIN login', r.status === 200);
  check('PIN grants orders', (await anon(base + '/api/orders?status=open', { headers: pinCookie })).status === 200);
  check('PIN does not grant admin (401)', (await anon(base + '/api/admin/items', { headers: pinCookie })).status === 401);

  // --- Name und Ansicht der Bedienung ---
  const profile = { waiter: 'Smoke\nMax', itemColors: false, buttonColors: { 3: '#facc15', '3:Käse': '', '3:': '#0000FF' }, fixedTable: 'Theke', choiceMode: 'custom', singleItems: [3, 3], itemOrder: [2, 1], tourSeenAt: 5, savedAt: 6 };
  const profileApi = (method, extraCookie, body) => anon(base + '/api/profile', { method, headers: { ...json, Cookie: `${pinCookie.Cookie}; ${extraCookie}` }, body: body && JSON.stringify(body) });
  check('new device has no profile', await (await profileApi('GET', '')).json() === null);
  for (const bad of [{ itemColors: 'ja' }, { buttonColors: { 3: 'red' } }, { buttonColors: { x: '#ffffff' } }, { buttonColors: ['#ffffff'] }, { fixedTable: ['Theke'] }, { choiceMode: 'x' }, { itemOrder: ['1'] }, { singleItems: Array.from({ length: 2001 }, (_, i) => i) }, { tourSeenAt: -1 }]) {
    check(`invalid profile rejected (400) ${Object.keys(bad)}`, (await profileApi('PUT', '', { ...profile, ...bad })).status === 400);
  }
  r = await profileApi('PUT', '', profile);
  const profileCookie = (r.headers.get('set-cookie') || '').split(';')[0];
  check('profile saved with long-lived cookie', r.status === 200 && /^riker_profile=.{22}$/.test(profileCookie) && /Max-Age=34560000/.test(r.headers.get('set-cookie')) && /HttpOnly/i.test(r.headers.get('set-cookie')));
  const expectedProfile = JSON.stringify({ ...profile, waiter: 'Smoke Max', singleItems: [3] });
  check('profile comes back', await (await profileApi('GET', profileCookie)).text() === expectedProfile);
  await profileApi('PUT', profileCookie, { ...profile, waiter: 'Smoke Eva' });
  check('profile update keeps the device', (await (await profileApi('GET', profileCookie)).json()).waiter === 'Smoke Eva');
  check('other device does not see it', await (await profileApi('GET', `riker_profile=${'x'.repeat(22)}`)).json() === null);
  await profileApi('PUT', profileCookie, { ...profile, buttonColors: undefined, fixedTable: undefined });
  const oldPage = await (await profileApi('GET', profileCookie)).json();
  check('page from before the update can still save', JSON.stringify(oldPage.buttonColors) === '{}' && oldPage.fixedTable === '');
  const profileDb = await open({ filename: DB_FILE, driver: sqlite3.Database });
  await profileDb.run('DELETE FROM staff_profiles WHERE id = ?', profileCookie.split('=')[1]);
  await profileDb.close();

  // --- Impressum und Datenschutz ---
  const readLegal = async () => (await anon(base + '/api/legal')).json();
  const saveLegal = (body) => fetch(base + '/api/admin/legal', { method: 'POST', headers: json, body: JSON.stringify(body) });
  const legalBefore = await readLegal();
  check('PIN does not grant legal settings (401)', (await anon(base + '/api/admin/legal', { method: 'POST', headers: { ...json, ...pinCookie }, body: '{}' })).status === 401);
  for (const imprintUrl of ['javascript:alert(1)', 'data:text/html,x', 'https://', 'https://user:pw@example.org', 5]) {
    check(`imprint link ${imprintUrl} rejected (400)`, (await saveLegal({ imprintUrl, controller: 'darf nicht gespeichert werden' })).status === 400);
  }
  check('rejected legal settings change nothing', JSON.stringify(await readLegal()) === JSON.stringify(legalBefore));
  r = await saveLegal({ imprintUrl: 'www.example.org/?page_id=1', controller: 'Verein\r\nStraße 1' });
  const legal = await readLegal();
  check('legal settings public after saving', r.status === 200 && legal.imprintUrl === 'https://www.example.org/?page_id=1' && legal.controller === 'Verein\nStraße 1');
  check('legal settings keep fields not sent', legal.hosting === legalBefore.hosting);
  await saveLegal(legalBefore);
  r = await anon(base + '/datenschutz');
  check('GET /datenschutz without login or cookie', r.status === 200 && !r.headers.get('set-cookie'));

  // --- Reports ---
  r = await fetch(base + '/api/admin/reports/timeseries', { headers: { Cookie: cookie } });
  check('GET timeseries 200 + array', r.status === 200 && Array.isArray(await r.json()));
  const sum = await (await fetch(base + '/api/admin/reports/summary', { headers: { Cookie: cookie } })).json();
  check('GET summary has revenuePaid', typeof sum.revenuePaid === 'number');

  // --- .docx pricelist ---
  r = await fetch(base + '/api/admin/export-pricelist', { headers: { Cookie: cookie } });
  const docxBuf = Buffer.from(await r.arrayBuffer());
  check('GET export-pricelist .docx valid zip', r.status === 200 && docxBuf.slice(0, 2).toString() === 'PK', `bytes=${docxBuf.length}`);

  r = await fetch(base + '/api/admin/export-report', { headers: { Cookie: cookie } });
  const pdfBuf = Buffer.from(await r.arrayBuffer());
  check('GET export-report PDF', r.status === 200 && pdfBuf.slice(0, 4).toString() === '%PDF', `bytes=${pdfBuf.length}`);

  r = await fetch(base + '/api/admin/prepare-settlement', { method: 'POST', headers: { Cookie: cookie } });
  const slip = await r.json();
  check('POST prepare-settlement creates slip', r.status === 200 && Number.isInteger(slip.id) && String(slip.filename || '').startsWith('order-abrechnung-'), `id=${slip.id} file=${slip.filename}`);

  r = await fetch(base + '/api/settlements?status=open');
  const openSlips = await r.json();
  const queued = Array.isArray(openSlips) && openSlips.find(s => s.id === slip.id);
  check('GET /api/settlements?status=open returns new slip', !!queued && queued.kind === 'settlement' && typeof queued.text === 'string' && queued.text.includes('ABRECHNUNG'));

  r = await fetch(base + `/api/settlements/${slip.id}/complete`, { method: 'POST' });
  check('POST /api/settlements/:id/complete', r.status === 200 && (await r.json()).ok === true);

  r = await fetch(base + '/api/settlements?status=open');
  const openAfter = await r.json();
  check('completed slip leaves the open list', Array.isArray(openAfter) && !openAfter.some(s => s.id === slip.id));

  const slipDb = await open({ filename: DB_FILE, driver: sqlite3.Database });
  await slipDb.run('DELETE FROM settlement_slips WHERE id = ?', slip.id);
  await slipDb.close();

  // --- Products Excel export -> import round-trip ---
  // Robust to the (pre-existing) mode=current quirk: we re-import the server's own
  // export buffer twice and assert the import is idempotent (no duplicate products).
  r = await fetch(base + '/api/admin/export-products?mode=current', { headers: { Cookie: cookie } });
  const exBuf = Buffer.from(await r.arrayBuffer());
  check('GET export-products valid xlsx', r.status === 200 && exBuf.slice(0, 2).toString() === 'PK', `bytes=${exBuf.length}`);

  async function importBuffer(buf, name = 'roundtrip.xlsx') {
    const fd = new FormData();
    fd.append('file', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name);
    const rr = await fetch(base + '/api/admin/import-products', { method: 'POST', headers: { Cookie: cookie }, body: fd });
    return { status: rr.status, body: await rr.json() };
  }
  async function itemCount() { return (await (await fetch(base + '/api/admin/items', { headers: { Cookie: cookie } })).json()).length; }

  const imp1 = await importBuffer(exBuf);
  check('POST import-products accepts xlsx', imp1.status === 200 && imp1.body.success > 0, `success=${imp1.body.success} errors=${imp1.body.errors ? imp1.body.errors.length : 0}`);
  const count1 = await itemCount();
  const imp2 = await importBuffer(exBuf);
  const count2 = await itemCount();
  check('import is idempotent (no duplicates on re-import)', imp2.status === 200 && count1 === count2, `count1=${count1} count2=${count2}`);

  // --- Sortierung der Tische ---
  const saveSettings = (body) => fetch(base + '/api/admin/settings', { method: 'POST', headers: auth, body: JSON.stringify(body) });
  const readSettings = async () => (await fetch(base + '/api/admin/settings')).json();
  const settingsBefore = await readSettings();
  const testTables = ['9010', '9002', '9002a', 'Smoke 10', 'Smoke 2'];
  const testTableIds = [];
  for (const number of testTables) {
    r = await fetch(base + '/api/admin/tables', { method: 'POST', headers: auth, body: JSON.stringify({ number }) });
    testTableIds.push((await r.json()).id);
  }
  for (const [position, expected] of [
    ['before', 'Smoke 2,Smoke 10,9002,9002a,9010'],
    ['after', '9002,9002a,9010,Smoke 2,Smoke 10']
  ]) {
    await saveSettings({ tableNamesPosition: position });
    for (const url of ['/api/tables', '/api/admin/tables']) {
      const order = (await (await fetch(base + url)).json()).map(t => t.number).filter(n => testTables.includes(n)).join();
      check(`${url} sorts names ${position} numbers`, order === expected, order);
    }
  }
  check('invalid table sort rejected (400)', (await saveSettings({ tableNamesPosition: 'x' })).status === 400);
  const settingsAfter = await readSettings();
  check('table sort leaves guest setting alone', settingsAfter.tableNamesPosition === 'after' && settingsAfter.guestOrderingEnabled === settingsBefore.guestOrderingEnabled);
  await saveSettings({ tableNamesPosition: settingsBefore.tableNamesPosition });
  for (const days of [-1, 366, 1.5, '7']) check(`tour interval ${days} rejected (400)`, (await saveSettings({ tourRepeatDays: days })).status === 400);
  await saveSettings({ tourRepeatDays: 14 });
  check('tour interval is public', (await (await anon(base + '/api/settings')).json()).tourRepeatDays === 14);
  await saveSettings({ tourRepeatDays: settingsBefore.tourRepeatDays });

  // --- Standard-Reihenfolge der Artikel ---
  const menuIds = async () => (await (await anon(base + '/api/menu')).json()).map(c => c.items.map(i => i.id));
  await saveSettings({ itemOrder: [] });
  const alphabetical = await menuIds();
  const sortable = alphabetical.findIndex(ids => ids.length > 1);
  const lastItem = alphabetical[sortable]?.at(-1);
  await saveSettings({ itemOrder: [99999999, lastItem] });
  check('default order moves an item first, rest stays', JSON.stringify(await menuIds()) === JSON.stringify(alphabetical.map((ids, i) => i === sortable ? [lastItem, ...ids.slice(0, -1)] : ids)));
  check('invalid default order rejected (400)', (await saveSettings({ itemOrder: ['x'] })).status === 400);
  await saveSettings({ itemOrder: settingsBefore.itemOrder });
  for (const id of testTableIds) await fetch(base + `/api/admin/tables/${id}`, { method: 'DELETE' });

  // --- Guest order flow ---
  await fetch(base + '/api/admin/settings', { method: 'POST', headers: auth, body: JSON.stringify({ guestOrderingEnabled: true }) });
  const adminSettings = await (await fetch(base + '/api/admin/settings', { headers: { Cookie: cookie } })).json();
  check('admin settings reflects guest enabled', adminSettings.guestOrderingEnabled === true);

  const firstItem = menu.flatMap(c => c.items)[0];
  const firstTable = tables[0];
  let createdOrderId = null;
  if (firstItem && firstTable) {
    r = await fetch(base + '/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tableNumber: firstTable.number, items: [{ id: firstItem.id, qty: 1, notes: '' }], guest: true, customerName: 'SmokeTest' }) });
    const ord = await r.json();
    createdOrderId = ord.id;
    check('guest order accepted when enabled', r.status === 200 && !!ord.id, `id=${ord.id}`);

    // verify it is stored as guest with GAST waiter
    const db = await open({ filename: DB_FILE, driver: sqlite3.Database });
    const row = await db.get('SELECT is_guest, waiter, customer_name FROM orders WHERE id = ?', ord.id);
    check('guest order stored as GAST', row && row.is_guest === 1 && /^GAST /.test(row.waiter || '') && row.customer_name === 'SmokeTest', JSON.stringify(row));

    // disable -> guest order rejected 403
    await fetch(base + '/api/admin/settings', { method: 'POST', headers: auth, body: JSON.stringify({ guestOrderingEnabled: false }) });
    r = await fetch(base + '/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tableNumber: firstTable.number, items: [{ id: firstItem.id, qty: 1 }], guest: true, customerName: 'Blocked' }) });
    check('guest order rejected when disabled (403)', r.status === 403, `status=${r.status}`);

    // --- Automatisch bezahlt ---
    const patchTable = (body) => fetch(base + `/api/admin/tables/${firstTable.id}`, { method: 'PUT', headers: auth, body: JSON.stringify(body) });
    const autoOrders = [];
    const orderNow = async (extra) => {
      const o = await (await fetch(base + '/api/orders', { method: 'POST', headers: auth, body: JSON.stringify({ tableNumber: firstTable.number, items: [{ id: firstItem.id, qty: 2 }], ...extra }) })).json();
      autoOrders.push(o.id);
      const unpaid = (await db.get('SELECT COUNT(*) AS n FROM order_items WHERE order_id = ? AND COALESCE(paid,0) = 0', o.id)).n;
      return { ...o, itemsPaid: unpaid === 0 };
    };
    const orderStatus = async (id) => (await db.get('SELECT status FROM orders WHERE id = ?', id)).status;
    const autoBefore = await readSettings();
    await saveSettings({ autoPaidAll: false, guestOrderingEnabled: true });
    await patchTable({ autoPaid: false });
    let o = await orderNow();
    check('normal order stays unpaid', o.paid === false && !o.itemsPaid);
    await fetch(base + `/api/orders/${o.id}/complete`, { method: 'POST' });
    check('unpaid order completes as complete', await orderStatus(o.id) === 'complete');
    r = await patchTable({ autoPaid: true });
    check('table auto-paid can be set, number unchanged', r.status === 200 && (await db.get('SELECT number FROM tables WHERE id = ?', firstTable.id)).number === firstTable.number);
    o = await orderNow();
    check('auto-paid table: items paid', o.paid === true && o.itemsPaid);
    const kitchen = await (await fetch(base + '/api/orders?status=open')).json();
    check('auto-paid order still reaches the kitchen', kitchen.some(x => x.id === o.id));
    const service = await (await fetch(base + `/api/tables/${encodeURIComponent(firstTable.number)}/items`)).json();
    check('auto-paid order not in open items', !service.some(x => x.order_id === o.id));
    r = await fetch(base + `/api/orders/${o.id}/complete`, { method: 'POST' });
    check('auto-paid order closes as paid', (await r.json()).status === 'complete' && await orderStatus(o.id) === 'paid');
    o = await orderNow();
    r = await fetch(base + `/api/orders/${o.id}/complete`, { method: 'POST', headers: auth, body: JSON.stringify({ station: 'smoke_k' }) });
    check('station closes auto-paid order as paid', (await r.json()).status === 'complete' && await orderStatus(o.id) === 'paid');
    o = await orderNow({ guest: true, customerName: 'SmokeTest' });
    check('guest order at auto-paid table stays unpaid', o.paid === false && !o.itemsPaid);
    await patchTable({ autoPaid: false });
    await saveSettings({ autoPaidAll: true });
    o = await orderNow();
    check('global auto-paid: waiter order paid', o.paid === true && o.itemsPaid);
    o = await orderNow({ guest: true, customerName: 'SmokeTest' });
    check('global auto-paid: guest order paid', o.paid === true && o.itemsPaid);
    check('invalid auto-paid values rejected (400)', (await saveSettings({ autoPaidAll: 'ja' })).status === 400 && (await patchTable({ autoPaid: 1 })).status === 400 && (await patchTable({})).status === 400);
    await patchTable({ autoPaid: firstTable.auto_paid === 1 });
    await saveSettings({ autoPaidAll: autoBefore.autoPaidAll, guestOrderingEnabled: false });
    for (const id of autoOrders) {
      await db.run('DELETE FROM order_stations WHERE order_id = ?', id);
      await db.run('DELETE FROM order_items WHERE order_id = ?', id);
      await db.run('DELETE FROM orders WHERE id = ?', id);
    }

    // --- Input validation ---
    const postOrder = (body) => fetch(base + '/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const countOrders = async () => (await db.get('SELECT COUNT(*) AS n FROM orders')).n;
    const before = await countOrders();
    for (const qty of [-5, 0, 0.5, 500000000, 'abc']) {
      r = await postOrder({ tableNumber: firstTable.number, items: [{ id: firstItem.id, qty }] });
      check(`order with qty ${qty} rejected (400)`, r.status === 400, `status=${r.status}`);
    }
    r = await postOrder({ tableNumber: firstTable.number, items: [{ id: firstItem.id, qty: 999 }, { id: firstItem.id, qty: 1 }] });
    check('order with more than 999 pieces rejected (400)', r.status === 400);
    r = await postOrder({ tableNumber: 'gibt-es-nicht', items: [{ id: firstItem.id, qty: 1 }] });
    check('order for unknown table rejected (400)', r.status === 400, `status=${r.status}`);
    r = await postOrder({ tableNumber: firstTable.number, items: [{ id: firstItem.id, qty: 1 }, { id: 99999999, qty: 1 }] });
    check('order with unknown item rejected (400)', r.status === 400, `status=${r.status}`);
    check('rejected orders leave nothing behind', (await countOrders()) === before);

    // --- Pflichtauswahl bei Optionen ---
    const optBefore = (await readSettings()).optionRequired;
    r = await fetch(base + '/api/admin/items', { method: 'POST', headers: auth, body: JSON.stringify({ name: 'Smoke Pommes', price: 1, available: 1, note_options: 'Ketchup, Mayo' }) });
    const optItem = (await r.json()).id;
    const optOrders = [];
    const orderOption = async (id, notes, extra) => {
      const res = await postOrder({ tableNumber: firstTable.number, items: [{ id, qty: 1, notes }], ...extra });
      if (res.status === 200) optOrders.push((await res.json()).id);
      return res.status;
    };
    await saveSettings({ optionRequired: false, guestOrderingEnabled: true });
    check('option optional when switched off', await orderOption(optItem, '') === 200);
    check('invalid optionRequired rejected (400)', (await saveSettings({ optionRequired: 'ja' })).status === 400);
    await saveSettings({ optionRequired: true });
    check('public settings show optionRequired', (await (await anon(base + '/api/settings')).json()).optionRequired === true);
    check('order without option rejected (400)', await orderOption(optItem, '') === 400);
    check('order with note only rejected (400)', await orderOption(optItem, 'ohne Salz') === 400);
    check('guest order without option rejected (400)', await orderOption(optItem, '', { guest: true, customerName: 'SmokeTest' }) === 400);
    check('order with option and note accepted', await orderOption(optItem, 'Mayo, ohne Salz') === 200);
    check('several options accepted', await orderOption(optItem, 'Ketchup, Mayo') === 200);
    const optLines = (list) => optOrders.slice(-2).map(id => list.find(i => i.order_id === id)).map(i => `${i.name}|${i.notes}`).join(';');
    const optExpected = 'Smoke Pommes Mayo|ohne Salz;Smoke Pommes Ketchup, Mayo|';
    const optFeed = (await (await fetch(base + '/api/orders?status=open')).json()).flatMap(o => o.items);
    check('SPOCK2 feed names options without own prices', optLines(optFeed) === optExpected, optLines(optFeed));
    const optUnpaid = await (await fetch(base + `/api/tables/${encodeURIComponent(firstTable.number)}/items`)).json();
    check('payment names options without own prices', optLines(optUnpaid) === optExpected, optLines(optUnpaid));
    const optSold = (await (await fetch(base + '/api/admin/reports/items')).json()).filter(i => i.item_id === optItem).map(i => i.name).join();
    check('report does not split options without own prices', optSold === 'Smoke Pommes', optSold);
    await fetch(base + `/api/admin/items/${optItem}`, { method: 'PUT', headers: auth, body: JSON.stringify({ name: 'Smoke Pommes', price: 1, available: 1, note_options: ' , ' }) });
    check('item without options needs none', await orderOption(optItem, '') === 200);
    await saveSettings({ optionRequired: optBefore, guestOrderingEnabled: false });
    for (const id of optOrders) {
      await db.run('DELETE FROM order_items WHERE order_id = ?', id);
      await db.run('DELETE FROM orders WHERE id = ?', id);
    }
    await fetch(base + `/api/admin/items/${optItem}`, { method: 'DELETE' });

    // --- Eigene Preise je Auswahl ---
    const saveBun = (path, method, body) => fetch(base + '/api/admin/items' + path, { method, headers: auth, body: JSON.stringify({ name: 'Smoke Brötchen', price: 3, available: 1, category_id: menu[0].id, note_options: 'Käse, Lachs', ...body }) });
    check('invalid option price rejected (400)', (await saveBun('', 'POST', { option_prices: { Lachs: -1 } })).status === 400 && (await saveBun('', 'POST', { option_prices: { Lachs: '4,50' } })).status === 400);
    const bun = (await (await saveBun('', 'POST', { option_prices: { Lachs: 4.5, Weg: 9 } })).json()).id;
    const menuBun = async () => (await (await anon(base + '/api/menu')).json()).flatMap(c => c.items).find(i => i.id === bun);
    check('menu lists variant prices', JSON.stringify((await menuBun()).variants) === '[{"name":"Käse","price":3},{"name":"Lachs","price":4.5}]');
    const orderBun = (items, extra) => postOrder({ tableNumber: firstTable.number, items: items.map(i => ({ id: bun, qty: 1, ...i })), ...extra });
    check('priced item without variant rejected (400)', (await orderBun([{ notes: 'Lachs' }])).status === 400);
    check('unknown variant rejected (400)', (await orderBun([{ variant: 'Wurst' }])).status === 400);
    check('variant for item without own prices rejected (400)', (await postOrder({ tableNumber: firstTable.number, items: [{ id: firstItem.id, qty: 1, variant: 'Lachs' }] })).status === 400);
    r = await orderBun([{ variant: 'Lachs', notes: 'ohne Zwiebeln', price: 0.01 }, { variant: 'Käse', qty: 3 }]);
    const bunOrder = await r.json();
    const popular = await (await fetch(base + '/api/item-popularity')).json();
    check('popularity counts pieces per item', popular.find(p => p.id === bun)?.qty === 4);
    check('order total uses variant prices', r.status === 200 && bunOrder.total === 13.5, `total=${bunOrder.total}`);
    const bunFeed = (await (await fetch(base + '/api/orders?status=open')).json()).find(x => x.id === bunOrder.id);
    const lineOf = (name) => bunFeed.items.find(i => i.name === name);
    check('SPOCK2 feed names variants', bunFeed.items.length === 2 && lineOf('Smoke Brötchen Lachs')?.price === 4.5 && lineOf('Smoke Brötchen Lachs').notes === 'ohne Zwiebeln' && lineOf('Smoke Brötchen Käse')?.qty === 3 && !lineOf('Smoke Brötchen Käse').notes);
    const openBuns = async () => (await (await fetch(base + `/api/tables/${encodeURIComponent(firstTable.number)}/items`)).json()).filter(i => i.order_id === bunOrder.id).map(i => `${i.name} ${i.price}`).sort().join();
    check('payment lists each variant with its price', await openBuns() === 'Smoke Brötchen Käse 3,Smoke Brötchen Käse 3,Smoke Brötchen Käse 3,Smoke Brötchen Lachs 4.5', await openBuns());
    await fetch(base + `/api/tables/${encodeURIComponent(firstTable.number)}/pay-items`, { method: 'POST', headers: json, body: JSON.stringify({ itemIds: [`${lineOf('Smoke Brötchen Käse').id}-0`] }) });
    check('partial payment keeps the variant', (await db.all('SELECT variant, qty, paid FROM order_items WHERE order_id = ? ORDER BY variant, paid', bunOrder.id)).map(x => `${x.variant}${x.qty}${x.paid}`).join() === 'Käse20,Käse11,Lachs10');
    const sold = (await (await fetch(base + '/api/admin/reports/items')).json()).filter(i => i.item_id === bun).map(i => `${i.name} ${i.soldQty}`).sort().join();
    check('report counts variants separately', sold === 'Smoke Brötchen Käse 3,Smoke Brötchen Lachs 1', sold);
    r = await fetch(base + '/api/admin/export-report');
    check('PDF report with variants', r.status === 200);
    check('pricelist with variants', (await fetch(base + '/api/admin/export-pricelist')).status === 200);
    const csv = (options) => importBuffer(Buffer.from(`Produktname,Kategorie,Preis,Optionen\nSmoke Brötchen,"${menu[0].name}",3,"${options}"`), 'smoke.csv');
    const bunOptions = async () => { const i = (await (await fetch(base + '/api/admin/items')).json()).find(x => x.id === bun); return JSON.stringify([i.note_options, i.option_prices]); };
    const optionsBefore = await bunOptions();
    await importBuffer(Buffer.from(await (await fetch(base + '/api/admin/export-products?mode=current')).arrayBuffer()));
    check('Excel round trip keeps option prices', await bunOptions() === optionsBefore, await bunOptions());
    await csv('Käse, Lachs=4,75, Schinken = 3,5 €');
    check('import reads option prices with comma', await bunOptions() === '["Käse, Lachs, Schinken",{"Lachs":4.75,"Schinken":3.5}]', await bunOptions());
    check('import reports a broken option price', (await csv('Käse, Lachs=teuer')).body.errors.length === 1 && (await bunOptions()).includes('4.75'));
    await saveBun(`/${bun}`, 'PUT', {});
    check('prices stay when an old admin page saves', (await menuBun()).variants.some(v => v.price === 4.75));
    await saveBun(`/${bun}`, 'PUT', { option_prices: {} });
    check('without own prices the options are notes again', (await menuBun()).variants.length === 0 && (await menuBun()).noteOptions.length === 2);
    check('earlier order keeps name and price', (await (await fetch(base + '/api/orders?status=open')).json()).find(x => x.id === bunOrder.id).items.some(i => i.name === 'Smoke Brötchen Lachs' && i.price === 4.5));
    await db.run('DELETE FROM order_items WHERE order_id = ?', bunOrder.id);
    await db.run('DELETE FROM orders WHERE id = ?', bunOrder.id);
    await fetch(base + `/api/admin/items/${bun}`, { method: 'DELETE' });

    // --- Bereich der Kategorien ---
    const catApi = async (path, method, body) => {
      const res = await fetch(base + '/api/admin/categories' + path, { method, headers: json, body: JSON.stringify(body) });
      return { status: res.status, ...await res.json() };
    };
    const kindOf = async (id) => (await db.get('SELECT kind FROM categories WHERE id = ?', id)).kind;
    const slipText = async () => {
      const { id } = await (await fetch(base + '/api/admin/prepare-settlement', { method: 'POST' })).json();
      const { text } = await db.get('SELECT text FROM settlement_slips WHERE id = ?', id);
      await db.run('DELETE FROM settlement_slips WHERE id = ?', id);
      return text;
    };
    const kindQty = (text, kind) => Number(text.match(new RegExp(`^${kind}\\n  Menge (\\d+)`, 'm'))?.[1] || 0);
    const importRows = (rows) => importBuffer(Buffer.from('Produktname,Kategorie,Preis,Optionen,Bereich\n' + rows.join('\n')), 'smoke.csv');
    check('invalid category kind rejected (400)', (await catApi('', 'POST', { name: 'Smoke X', kind: 'Obst' })).status === 400);
    const cat = await catApi('', 'POST', { name: 'Smoke Tombola' });
    check('category without kind stays unassigned', cat.status === 200 && cat.kind === null);
    check('only food and drinks are allowed (400)', (await catApi(`/${cat.id}`, 'PUT', { kind: 'Sonstiges' })).status === 400);
    const feedCategory = async (query) => (await (await fetch(base + '/api/orders?status=open' + query)).json()).find(o => o.id === kindOrder.id).items[0].category;
    // Der Artikelname darf die Zuordnung nicht beeinflussen
    const { id: kindItem } = await (await fetch(base + '/api/admin/items', { method: 'POST', headers: auth, body: JSON.stringify({ name: 'Smoke Wurst', price: 2, available: 1, category_id: cat.id }) })).json();
    const slipBefore = await slipText();
    const kindOrder = await (await postOrder({ tableNumber: firstTable.number, items: [{ id: kindItem, qty: 3 }] })).json();
    let slipNow = await slipText();
    check('sales without kind are listed separately', kindQty(slipNow, 'Nicht zugeordnet') === kindQty(slipBefore, 'Nicht zugeordnet') + 3 && kindQty(slipNow, 'Speisen') === kindQty(slipBefore, 'Speisen'));
    check('PDF report with category without kind', (await fetch(base + '/api/admin/export-report')).status === 200);
    check('SPOCK2 feed keeps the name without kind', await feedCategory('') === 'Smoke Tombola');
    await catApi(`/${cat.id}`, 'PUT', { kind: 'Getränke' });
    check('SPOCK2 feed sends the kind', await feedCategory('') === 'Getränke' && await feedCategory('&station=smoke_kind') === 'Getränke');
    check('kitchen view keeps the category name', await feedCategory('&view=kitchen') === 'Smoke Tombola');
    slipNow = await slipText();
    check('kind of the category decides the settlement', kindQty(slipNow, 'Getränke') === kindQty(slipBefore, 'Getränke') + 3 && kindQty(slipNow, 'Nicht zugeordnet') === kindQty(slipBefore, 'Nicht zugeordnet'));
    check('settlement slip keeps its width for SPOCK2', slipNow.split('\n').every(l => l.length <= 42));
    await catApi(`/${cat.id}`, 'PUT', { name: 'Smoke Los' });
    check('renaming keeps the kind', await kindOf(cat.id) === 'Getränke');
    await importRows(['Smoke Wurst,Smoke Los,2,,']);
    check('import without kind keeps it', await kindOf(cat.id) === 'Getränke');
    const kindImport = await importRows(['Smoke Wurst,Smoke Los,2,,Speisen', 'Smoke Wurst,Smoke Los,2,,Getränke', 'Smoke Wurst,Smoke Los,2,,Obst']);
    check('import sets the kind, reports conflicts', await kindOf(cat.id) === 'Speisen' && kindImport.body.errors.length === 2, JSON.stringify(kindImport.body.errors));
    await db.run('DELETE FROM order_items WHERE order_id = ?', kindOrder.id);
    await db.run('DELETE FROM orders WHERE id = ?', kindOrder.id);
    await fetch(base + `/api/admin/items/${kindItem}`, { method: 'DELETE' });
    await catApi(`/${cat.id}`, 'DELETE');

    // --- Angebotslisten ---
    const offerApi = async (path, method = 'GET', body) => {
      const res = await fetch(base + '/api/admin/offer-lists' + path, { method, headers: json, body: body && JSON.stringify(body) });
      return { status: res.status, ...await res.json() };
    };
    const menuIds = async () => (await (await anon(base + '/api/menu')).json()).flatMap(c => c.items.map(i => i.id));
    const offersBefore = await offerApi('');
    await offerApi('/active', 'POST', { id: null });
    const fullMenu = await menuIds();
    check('PIN does not grant offer lists (401)', (await anon(base + '/api/admin/offer-lists/active', { method: 'POST', headers: { ...json, ...pinCookie }, body: '{"id":null}' })).status === 401);
    const smokeList = (await offerApi('', 'POST', { name: 'Smoke Liste' })).lists.find(l => l.name === 'Smoke Liste').id;
    check('new list contains every product', (await offerApi('/active', 'POST', { id: smokeList })).activeId === smokeList && (await menuIds()).length === fullMenu.length);
    check('duplicate list name rejected (400)', (await offerApi('', 'POST', { name: 'smoke liste' })).status === 400);
    check('empty list name rejected (400)', (await offerApi('', 'POST', { name: ' ' })).status === 400);
    check('invalid selection rejected (400)', (await offerApi(`/${smokeList}`, 'PUT', { hiddenItemIds: ['x'] })).status === 400);
    const hiddenId = fullMenu[0];
    r = await postOrder({ tableNumber: firstTable.number, items: [{ id: hiddenId, qty: 1 }] });
    const earlierOrder = (await r.json()).id;
    await offerApi(`/${smokeList}`, 'PUT', { hiddenItemIds: [hiddenId, 99999999] });
    check('hidden product leaves the menu', !(await menuIds()).includes(hiddenId) && (await menuIds()).length === fullMenu.length - 1);
    check('order with hidden product rejected (400)', (await postOrder({ tableNumber: firstTable.number, items: [{ id: hiddenId, qty: 1 }] })).status === 400);
    const stillOpen = (await (await fetch(base + '/api/orders?status=open')).json()).find(o => o.id === earlierOrder);
    check('earlier order keeps hidden product (SPOCK2 feed)', stillOpen?.items[0]?.item_id === hiddenId && !!stillOpen.items[0].name);
    check('hidden product can still be paid', (await fetch(base + `/api/orders/${earlierOrder}/pay-items`, { method: 'POST', headers: json, body: JSON.stringify({ itemIds: [stillOpen.items[0].id] }) })).status === 200);
    r = await fetch(base + '/api/admin/items', { method: 'POST', headers: auth, body: JSON.stringify({ name: 'Smoke Neu', price: 1, available: 1, category_id: menu[0].id }) });
    const offerItem = (await r.json()).id;
    check('new product appears in active list', (await menuIds()).includes(offerItem));
    const putItem = (body) => fetch(base + `/api/admin/items/${offerItem}`, { method: 'PUT', headers: auth, body: JSON.stringify({ name: 'Smoke Neu', price: 1, available: 1, category_id: menu[0].id, ...body }) });
    await putItem({ hiddenInLists: [smokeList] });
    await putItem({});
    check('product keeps its lists when not sent', !(await menuIds()).includes(offerItem));
    await fetch(base + `/api/admin/items/${offerItem}`, { method: 'DELETE' });
    check('deleted product leaves the list', !(await offerApi('')).lists.find(l => l.id === smokeList).hiddenItemIds.includes(offerItem));
    r = await fetch(base + `/api/admin/export-pricelist?list=${smokeList}`);
    check('pricelist for one list', r.status === 200);
    check('active list cannot be deleted (400)', (await offerApi(`/${smokeList}`, 'DELETE')).status === 400);
    await offerApi('/active', 'POST', { id: null });
    check('switching back offers everything', (await menuIds()).length === fullMenu.length);
    check('list deleted', !(await offerApi(`/${smokeList}`, 'DELETE')).lists.some(l => l.id === smokeList));
    check('unknown list cannot be activated (400)', (await offerApi('/active', 'POST', { id: smokeList })).status === 400);
    await offerApi('/active', 'POST', { id: offersBefore.activeId });
    await db.run('DELETE FROM order_items WHERE order_id = ?', earlierOrder);
    await db.run('DELETE FROM orders WHERE id = ?', earlierOrder);

    // --- Station print ack / per-station complete (SPOCK2 multi-station) ---
    const sid = createdOrderId;
    const feed = async (st) => (await (await fetch(base + `/api/orders?station=${st}&unprinted=1&after_id=${sid - 1}`)).json()).map(o => o.id);
    check('unprinted feed lists new order', (await feed('smoke_k')).includes(sid));
    r = await fetch(base + `/api/orders/${sid}/printed`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ station: 'smoke_k' }) });
    check('POST /api/orders/:id/printed', r.status === 200);
    check('printed order leaves station feed', !(await feed('smoke_k')).includes(sid));
    check('other station still sees order', (await feed('smoke_c')).includes(sid));
    await fetch(base + `/api/orders/${sid}/printed`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ station: 'smoke_c' }) });
    r = await fetch(base + `/api/orders/${sid}/complete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ station: 'smoke_c' }) });
    const partial = await r.json();
    check('station complete keeps order open while another station works', partial.status === 'open', JSON.stringify(partial));
    const kView = (await (await fetch(base + '/api/orders?status=open&station=smoke_k')).json()).map(o => o.id);
    const cView = (await (await fetch(base + '/api/orders?status=open&station=smoke_c')).json()).map(o => o.id);
    check('per-station open view', kView.includes(sid) && !cView.includes(sid));
    r = await fetch(base + `/api/orders/${sid}/complete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ station: 'smoke_k' }) });
    check('last station completes order', (await r.json()).status === 'complete');
    const info = await (await fetch(base + '/api/station-info')).json();
    check('GET /api/station-info', info.stationApi === 1 && typeof info.ordersEpoch === 'string' && info.maxOrderId >= sid, JSON.stringify(info));
    // skipped: Station hat nichts zu drucken -> blockiert das Schließen nicht
    await db.run("UPDATE orders SET status = 'open' WHERE id = ?", sid);
    await db.run('DELETE FROM order_stations WHERE order_id = ?', sid);
    await fetch(base + `/api/orders/${sid}/printed`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ station: 'smoke_k', skipped: true }) });
    check('skipped order leaves station feed', !(await feed('smoke_k')).includes(sid));
    await fetch(base + `/api/orders/${sid}/printed`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ station: 'smoke_c' }) });
    r = await fetch(base + `/api/orders/${sid}/complete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ station: 'smoke_c' }) });
    check('skipping station does not block completion', (await r.json()).status === 'complete');
    // auto: true (Auto-Erledigt nach Druck): schließt, sobald alle aktiven
    // Stationen gedruckt haben – auch wenn die andere Station nicht "erledigt" drückt
    await db.run("UPDATE orders SET status = 'open', auto_complete = 0 WHERE id = ?", sid);
    await db.run('DELETE FROM order_stations WHERE order_id = ?', sid);
    await feed('smoke_k'); await feed('smoke_c');  // beide Stationen aktiv
    const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    await post(`/api/orders/${sid}/printed`, { station: 'smoke_k' });
    r = await post(`/api/orders/${sid}/complete`, { station: 'smoke_k', auto: true });
    check('auto complete waits for active station that has not printed', (await r.json()).status === 'open');
    r = await post(`/api/orders/${sid}/printed`, { station: 'smoke_c' });
    check('auto complete closes order once all stations printed', (await r.json()).status === 'complete');
    // Manuell: eine aktive Station ohne Eintrag blockiert nicht
    await db.run("UPDATE orders SET status = 'open', auto_complete = 0 WHERE id = ?", sid);
    await db.run('DELETE FROM order_stations WHERE order_id = ?', sid);
    await post(`/api/orders/${sid}/printed`, { station: 'smoke_k' });
    r = await post(`/api/orders/${sid}/complete`, { station: 'smoke_k' });
    check('manual complete ignores active station without row', (await r.json()).status === 'complete');
    // Auto: Station, deren Feed-Untergrenze über der Bestellung liegt, blockiert nicht
    await db.run("UPDATE orders SET status = 'open', auto_complete = 0 WHERE id = ?", sid);
    await db.run('DELETE FROM order_stations WHERE order_id = ?', sid);
    await fetch(base + `/api/orders?station=smoke_new&unprinted=1&after_id=${sid}`);
    await post(`/api/orders/${sid}/printed`, { station: 'smoke_k' });
    await post(`/api/orders/${sid}/printed`, { station: 'smoke_c' });
    r = await post(`/api/orders/${sid}/complete`, { station: 'smoke_k', auto: true });
    check('auto complete ignores station that cannot see the order', (await r.json()).status === 'complete');
    r = await fetch(base + '/api/orders?station=bad%20station&unprinted=1');
    check('invalid station rejected (400)', r.status === 400);

    // cleanup created order + restore guest flag default off
    await db.run('DELETE FROM order_stations WHERE order_id = ?', createdOrderId);
    await db.run("DELETE FROM stations WHERE station IN ('smoke_k', 'smoke_c', 'smoke_new')");
    await db.run('DELETE FROM order_items WHERE order_id = ?', createdOrderId);
    await db.run('DELETE FROM orders WHERE id = ?', createdOrderId);
    await db.run("UPDATE app_settings SET value = '0' WHERE key = 'guest_ordering_enabled'");
    await db.close();
  } else {
    check('guest order flow (item+table available)', false, 'no item/table to test');
  }

  console.log(`\n${failures === 0 ? 'ALL PASS' : failures + ' FAILURE(S)'}`);
  process.exit(failures === 0 ? 0 : 1);
}
main().catch(e => { console.error('SMOKE ERROR', e); process.exit(1); });
