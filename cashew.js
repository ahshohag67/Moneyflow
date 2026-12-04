/* MoneyFlow — import from a Cashew backup file (the ".sql" file Cashew saves; it is really a small SQLite database).
 * Works fully offline: a tiny reader for the SQLite file format is built in, so nothing is downloaded.
 * Reads: wallets → accounts, categories, transactions, and loan entries (lent / borrowed / paid back).
 * Not imported: budgets, goals (objectives), tags, upcoming (unpaid) or skipped items. Nothing is changed until the person confirms.
 */

/* ---------- tiny SQLite reader (tables only) ---------- */

function sqliteTables(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = 'SQLite format 3\u0000';
  for (let i = 0; i < 16; i++) if (bytes[i] !== magic.charCodeAt(i)) throw new Error('not sqlite');
  let pageSize = dv.getUint16(16); if (pageSize === 1) pageSize = 65536;
  const usable = pageSize - bytes[20];
  if (dv.getUint32(56) !== 1) throw new Error('text encoding not UTF-8');
  const pages = Math.floor(bytes.length / pageSize);
  const dec = new TextDecoder('utf-8');
  const varint = (pos) => {                                   // returns [value, length]
    let v = 0n;
    for (let i = 0; i < 9; i++) {
      const b = bytes[pos + i];
      if (i === 8) { v = (v << 8n) | BigInt(b); return [v, 9]; }
      v = (v << 7n) | BigInt(b & 0x7f);
      if (!(b & 0x80)) return [v, i + 1];
    }
  };
  const pageStart = n => (n - 1) * pageSize;
  function payloadOf(pos, size) {                              // joins overflow pages when a row is large
    const X = usable - 35;
    if (size <= X) return bytes.subarray(pos, pos + size);
    const M = Math.floor(((usable - 12) * 32) / 255) - 23;
    const K = M + ((size - M) % (usable - 4));
    const local = K <= X ? K : M;
    const out = new Uint8Array(size); out.set(bytes.subarray(pos, pos + local), 0);
    let got = local, next = dv.getUint32(pos + local), guard = 0;
    while (got < size && next && guard++ < 100000) {
      const base = pageStart(next); next = dv.getUint32(base);
      const take = Math.min(usable - 4, size - got);
      out.set(bytes.subarray(base + 4, base + 4 + take), got); got += take;
    }
    return out;
  }
  function record(buf) {
    const [hs, hl] = (() => { const r = readVar(buf, 0); return [Number(r[0]), r[1]]; })();
    const types = []; let p = hl;
    while (p < hs) { const r = readVar(buf, p); types.push(Number(r[0])); p += r[1]; }
    const vals = []; p = hs;
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    for (const st of types) {
      if (st === 0) vals.push(null);
      else if (st === 8) vals.push(0);
      else if (st === 9) vals.push(1);
      else if (st >= 1 && st <= 6) {
        const n = [0, 1, 2, 3, 4, 6, 8][st]; let v = 0n;
        for (let i = 0; i < n; i++) v = (v << 8n) | BigInt(buf[p + i]);
        if (buf[p] & 0x80) v -= 1n << BigInt(8 * n);          // negative numbers
        vals.push(Number(v)); p += n;
      } else if (st === 7) { vals.push(view.getFloat64(p)); p += 8; }
      else if (st >= 12) {
        const n = st % 2 === 0 ? (st - 12) / 2 : (st - 13) / 2;
        vals.push(st % 2 === 0 ? buf.subarray(p, p + n) : dec.decode(buf.subarray(p, p + n))); p += n;
      } else throw new Error('bad record');
    }
    return vals;
  }
  function readVar(buf, pos) {
    let v = 0n;
    for (let i = 0; i < 9; i++) {
      const b = buf[pos + i];
      if (i === 8) return [(v << 8n) | BigInt(b), 9];
      v = (v << 7n) | BigInt(b & 0x7f);
      if (!(b & 0x80)) return [v, i + 1];
    }
  }
  function walk(pageNo, onRow, depth) {
    if (depth > 20 || pageNo < 1 || pageNo > pages) throw new Error('bad page');
    const base = pageStart(pageNo), hdr = pageNo === 1 ? base + 100 : base, type = bytes[hdr];
    const cells = dv.getUint16(hdr + 3);
    if (type === 0x0d) {
      for (let i = 0; i < cells; i++) {
        let pos = base + dv.getUint16(hdr + 8 + 2 * i);
        const [size, l1] = varint(pos); pos += l1;
        const [rowid, l2] = varint(pos); pos += l2;
        onRow(Number(rowid), record(payloadOf(pos, Number(size))));
      }
    } else if (type === 0x05) {
      for (let i = 0; i < cells; i++) walk(dv.getUint32(base + dv.getUint16(hdr + 12 + 2 * i)), onRow, depth + 1);
      walk(dv.getUint32(hdr + 8), onRow, depth + 1);
    } else throw new Error('unsupported page');
  }
  // the list of tables lives in page 1
  const master = [];
  walk(1, (rowid, v) => master.push(v), 0);                    // [type, name, tbl_name, rootpage, sql]
  const out = {};
  for (const m of master) {
    if (m[0] !== 'table' || !m[4] || /^sqlite_/.test(m[1])) continue;
    const cols = createColumns(m[4]);
    const ipk = cols.findIndex(c => /INTEGER\s+PRIMARY\s+KEY/i.test(c.def));
    const rows = [];
    walk(m[3], (rowid, v) => {
      const o = {}; cols.forEach((c, i) => { o[c.name] = v[i] === undefined ? null : v[i]; });
      if (ipk >= 0 && o[cols[ipk].name] === null) o[cols[ipk].name] = rowid;
      rows.push(o);
    }, 0);
    out[m[1]] = rows;
  }
  return out;
}

/** Column names (and definitions) from a CREATE TABLE statement. */
function createColumns(sql) {
  const open = sql.indexOf('('), close = sql.lastIndexOf(')');
  const inner = sql.slice(open + 1, close);
  const parts = []; let depth = 0, cur = '', q = '';
  for (const ch of inner) {
    if (q) { cur += ch; if (ch === q) q = ''; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { q = ch; cur += ch; continue; }
    if (ch === '(') depth++; if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  return parts.map(s => s.trim()).filter(s => s && !/^(PRIMARY|UNIQUE|CONSTRAINT|FOREIGN|CHECK)\b/i.test(s))
    .map(s => { const m = s.match(/^(?:"([^"]+)"|`([^`]+)`|\[([^\]]+)\]|(\S+))\s*(.*)$/s); return { name: m[1] || m[2] || m[3] || m[4], def: m[5] || '' }; });
}

/* ---------- Cashew → MoneyFlow plan ---------- */

const CASHEW_CATEGORY_MAP = {   // Cashew's default category names → ours (everything else becomes a new category with the same name)
  dining: 'food', groceries: 'food', food: 'food', transit: 'transport', transport: 'transport', shopping: 'shopping', 'bills & fees': 'bills',
  bills: 'bills', entertainment: 'entertainment', gifts: 'gift', beauty: 'personal', travel: 'travel', health: 'health', education: 'education'
};

function accountTypeFromName(name) {
  const n = String(name || '').toLowerCase();
  if (/b?i?kash|বিকাশ/.test(n)) return 'bkash';
  if (/nagad|নগদ/.test(n)) return 'nagad';
  if (/rocket|রকেট/.test(n)) return 'rocket';
  if (/upay|উপায়/.test(n)) return 'upay';
  if (/cash|নগদ টাকা/.test(n)) return 'cash';
  if (/bank|ব্যাংক|brac|dbbl|city|ific/.test(n)) return 'bank';
  if (/saving|সঞ্চয়/.test(n)) return 'savings';
  return 'other';
}

function planCashew(tables) {
  const res = { items: [], ledger: [], duplicates: 0, skipped: [], newAccounts: [], newCategories: [], accTypes: {}, people: [], problem: '', source: 'cashew' };
  if (!tables.transactions || !tables.wallets) { res.problem = 'notcashew'; return res; }
  const wallets = new Map(tables.wallets.map(w => [String(w.wallet_pk), w]));
  const cats = new Map((tables.categories || []).map(c => [String(c.category_pk), c]));
  const objectives = new Map((tables.objectives || []).map(o => [String(o.objective_pk), o]));
  const accIndex = new Map(db.accounts.map(a => [a.name.trim().toLowerCase(), a]));
  const dateOf = sec => { const d = new Date(Number(sec) * 1000); return Number.isFinite(d.getTime()) ? isoDate(d) : ''; };
  const rows = tables.transactions.slice().sort((a, b) => (a.date_created - b.date_created) || String(a.transaction_pk).localeCompare(String(b.transaction_pk)));
  const newAcc = new Map(), newCat = new Map();
  const net = {};                                                // per person: + they owe me, − I owe them
  const txKey = (x, acc) => [x.date, x.type, r2(x.amount), String(x.title || '').trim().toLowerCase(), String(acc || '').trim().toLowerCase()].join('|');
  const seenTx = new Set(db.transactions.map(x => txKey(x, (getAccount(x.accountId) || {}).name)));
  const dKey = (x, acc) => ['L', x.date, x.type, r2(x.amount), String(x.person).trim().toLowerCase(), String(acc || '').trim().toLowerCase()].join('|');
  const seenDebt = new Set(db.debts.map(x => dKey({ date: x.date, type: x.type, amount: x.amount, person: (getPerson(x.personId) || {}).name }, (getAccount(x.accountId) || {}).name)));
  rows.forEach((r, i) => {
    const line = i + 1;
    if (Number(r.paid) !== 1) { res.skipped.push({ line, why: 'unpaid' }); return; }            // upcoming, not paid yet
    if (Number(r.skip_paid) === 1) { res.skipped.push({ line, why: 'skipped' }); return; }      // a skipped repeat
    const amt = Number(r.amount);
    const date = dateOf(r.date_created);
    if (!date || !Number.isFinite(amt) || amt === 0 || Math.abs(amt) > MAX_AMOUNT) { res.skipped.push({ line, why: 'amount' }); return; }
    const w = wallets.get(String(r.wallet_fk));
    const accName = String((w && w.name) || (db.accounts.find(a => !a.archived) || {}).name || 'Cash').trim().slice(0, 30);
    const known = accIndex.has(accName.toLowerCase());
    if (!known && !newAcc.has(accName.toLowerCase())) { newAcc.set(accName.toLowerCase(), accName); res.accTypes[accName.toLowerCase()] = accountTypeFromName(accName); }
    const loan = r.objective_loan_fk ? objectives.get(String(r.objective_loan_fk)) : null;
    const special = Number(r.type);                                                              // 3 = lent, 4 = borrowed in Cashew
    if (loan || special === 3 || special === 4) {
      const person = String((loan && loan.name) || r.name || '').trim().slice(0, 40);
      if (!person) { res.skipped.push({ line, why: 'kind' }); return; }
      const key = person.toLowerCase();
      if (!(key in net)) { const ex = db.people.find(q => q.name.trim().toLowerCase() === key); net[key] = ex ? personSummary(ex.id).net : 0; }   // start from what the app already knows
      const cur = net[key];
      const moneyIn = amt > 0, a = r2(Math.abs(amt));
      // money in = borrowed (or collected back what I lent); money out = lent (or paid back what I owe)
      const type = moneyIn ? (cur > 0 ? 'got_back' : 'took') : (cur < 0 ? 'paid_back' : 'gave');
      const x = { date, type, amount: a, person, note: String(r.note || '').slice(0, 120), accName };
      if (seenDebt.has(dKey(x, accName))) { res.duplicates++; return; }
      seenDebt.add(dKey(x, accName));
      net[key] = r2(cur + ({ gave: 1, paid_back: 1, got_back: -1, took: -1 })[type] * a);
      res.ledger.push(x); return;
    }
    const type = amt > 0 ? 'income' : 'expense';
    const c = cats.get(String(r.category_fk));
    let catName = c ? String(c.name || '').trim() : '';
    const mapped = CASHEW_CATEGORY_MAP[catName.toLowerCase()];
    const ours = mapped && db.categories.find(k => k.id === mapped && k.kind === type);
    if (ours) catName = ours.name;
    const x = { date, type, amount: r2(Math.abs(amt)), title: String(r.name || '').trim().slice(0, 80), note: String(r.note || '').trim().slice(0, 120), accName, catName };
    if (seenTx.has(txKey(x, accName))) { res.duplicates++; return; }
    seenTx.add(txKey(x, accName)); res.items.push(x);
    const cn = catName.toLowerCase();
    if (cn && !db.categories.some(k => k.kind === type && (k.name.toLowerCase() === cn || String(k.nameBn || '').toLowerCase() === cn)) && !newCat.has(type + '|' + cn)) newCat.set(type + '|' + cn, { kind: type, name: catName.slice(0, 30) });
  });
  // budgets: the biggest monthly budget that covers all categories becomes the overall monthly budget; per-category limits come along.
  // Only filled in when the app has no budget yet — an existing budget is never overwritten.
  const monthly = (tables.budgets || []).filter(b => Number(b.amount) > 0 && Number(b.income) !== 1 && Number(b.archived) !== 1 && Number(b.reoccurrence) === 3 && Number(b.period_length) === 1);
  const allCats = monthly.filter(b => !b.category_fks || b.category_fks === '[]' || b.category_fks === 'null');
  const overall = allCats.length ? Math.max(...allCats.map(b => Number(b.amount))) : 0;
  const catLimits = {};
  (tables.category_budget_limits || []).forEach(l => {
    const c = cats.get(String(l.category_fk)); if (!c || !(Number(l.amount) > 0)) return;
    const nm = String(c.name || '').trim(), id = CASHEW_CATEGORY_MAP[nm.toLowerCase()];
    const ours = db.categories.find(k => k.kind === 'expense' && ((id && k.id === id) || k.name.toLowerCase() === nm.toLowerCase()));
    if (ours) catLimits[ours.id] = Math.max(catLimits[ours.id] || 0, r2(Number(l.amount)));
  });
  const hasBudget = db.budgets.overall > 0 || Object.values(db.budgets.categories).some(v => v > 0);
  if (!hasBudget && (overall > 0 || Object.keys(catLimits).length)) res.budget = { overall: r2(overall), categories: catLimits };
  else if (hasBudget && (overall > 0 || Object.keys(catLimits).length)) res.budgetKept = true;
  res.newAccounts = [...newAcc.values()]; res.newCategories = [...newCat.values()];
  res.people = Object.keys(net).filter(k => res.ledger.some(l => l.person.toLowerCase() === k)).map(k => ({ name: res.ledger.find(l => l.person.toLowerCase() === k).person, net: net[k] }));
  return res;
}

/** Is this file a SQLite database (Cashew backup)? */
function looksLikeSqlite(bytes) {
  const magic = 'SQLite format 3\u0000';
  if (bytes.length < 100) return false;
  for (let i = 0; i < 16; i++) if (bytes[i] !== magic.charCodeAt(i)) return false;
  return true;
}
