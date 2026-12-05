/* MoneyFlow — CSV import (from other money apps, spreadsheets, or this app's own CSV export).
 * Steps: read file → guess which column is which → show a preview → add only new rows → Undo available.
 * Rows that look like ones you already have are skipped (duplicate check). Transfers and loans are NOT guessed: use the JSON backup for those.
 */

/** Split CSV text into rows. Handles quotes, commas inside quotes, ; or tab separators, and Windows line ends. */
function parseCsv(text) {
  text = String(text || '').replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const count = ch => (first.match(new RegExp(ch === '\t' ? '\t' : '\\' + ch, 'g')) || []).length;
  const delim = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(x => x.trim() !== '')) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some(x => x.trim() !== '')) rows.push(row);
  return rows;
}

/** Guess columns from the header line (works for common apps: Money Manager, Wallet, Spendee, Expensify, Excel sheets, MoneyFlow). */
function guessColumns(header) {
  const h = header.map(x => String(x).trim().toLowerCase());
  const find = (...res) => { for (const re of res) { const i = h.findIndex(x => re.test(x)); if (i >= 0) return i; } return -1; };
  return {
    date: find(/^date$/, /date|time|day|তারিখ/),
    amount: find(/^amount$/, /^(inr|bdt|tk|taka)?\s*amount/, /amount|value|sum|পরিমাণ|টাকা/),
    type: find(/^type$/, /income\/expense|expense\/income|^(in|out)$|^flow$|transaction type|ধরন/),
    income: find(/^income$/, /^credit$/, /^deposit$/, /^in$/),
    expense: find(/^expense$/, /^debit$/, /^withdraw/, /^out$/),
    title: find(/^title$/, /^description$/, /^payee$/, /^merchant$/, /^name$/, /title|descr|memo|details|বিবরণ/),
    category: find(/^category$/, /categor|ক্যাটাগরি/),
    account: find(/^account$/, /^wallet$/, /account|wallet|অ্যাকাউন্ট/),
    note: find(/^note/, /^notes$/, /^remark/, /note|comment|নোট/)
  };
}

function parseImportAmount(v) {
  let s = String(v == null ? '' : v).trim(); if (!s) return NaN;
  let neg = /^\(.*\)$/.test(s) || /^-/.test(s) || /-$/.test(s);
  s = s.replace(/[^\d.,]/g, '');
  if (!/\d/.test(s)) return NaN;
  const lastDot = s.lastIndexOf('.'), lastComma = s.lastIndexOf(',');
  if (lastComma > lastDot) s = s.replace(/\./g, '').replace(/,(?=\d{1,2}$)/, '.').replace(/,/g, '');   // 1.234,50 (comma is the decimal mark)
  else s = s.replace(/,/g, '');                                                                            // 1,234.50
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
}

/** Accepts 2026-12-31, 31/12/2026, 31-12-2026, 12/31/2026 (when the day is obviously second), with or without a time. */
function parseImportDate(v) {
  const s = String(v == null ? '' : v).trim(); let m;
  let y, mo, d;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/))) { y = +m[3]; const a = +m[1], b = +m[2]; if (a > 12) { d = a; mo = b; } else if (b > 12) { mo = a; d = b; } else { d = a; mo = b; } }   // unclear → day first
  else return '';
  const iso = y + '-' + pad(mo) + '-' + pad(d);
  return isValidDate(iso) ? iso : '';
}

/** Turn parsed rows into transactions to add. Nothing is changed in the database here. */
function planImport(rows, override) {
  const res = { items: [], duplicates: 0, skipped: [], newAccounts: [], newCategories: [], problem: '', header: rows[0] || [] };
  if (rows.length < 2) { res.problem = 'empty'; return res; }
  const col = Object.assign(guessColumns(rows[0]), override || {});   // override = columns the person fixed by hand
  res.col = col;
  if (col.date < 0 || (col.amount < 0 && col.income < 0 && col.expense < 0)) { res.problem = 'columns'; return res; }
  const accIndex = new Map(db.accounts.map(a => [a.name.trim().toLowerCase(), a]));
  const key = (x, accName) => [x.date, x.type, r2(x.amount), String(x.title || '').trim().toLowerCase(), String(accName || '').trim().toLowerCase()].join('|');
  const seen = new Set(db.transactions.map(x => key(x, (getAccount(x.accountId) || {}).name)));
  const newAcc = new Map(), newCat = new Map();
  const cell = (r, i) => i >= 0 ? String(r[i] == null ? '' : r[i]).trim() : '';
  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const date = parseImportDate(cell(r, col.date));
    if (!date) { res.skipped.push({ line, why: 'date' }); return; }
    const typeText = cell(r, col.type).toLowerCase();
    if (/^ledger:|transfer|loan|debt|lend|borrow/.test(typeText)) { res.skipped.push({ line, why: 'kind' }); return; }
    let amount, type;
    if (col.income >= 0 || col.expense >= 0) {
      const inc = parseImportAmount(cell(r, col.income)), exp = parseImportAmount(cell(r, col.expense));
      if (inc > 0) { amount = inc; type = 'income'; } else if (exp > 0) { amount = exp; type = 'expense'; }
      else if (col.amount >= 0) { const a = parseImportAmount(cell(r, col.amount)); amount = Math.abs(a); type = a < 0 ? 'expense' : 'income'; }
    } else {
      const a = parseImportAmount(cell(r, col.amount)); amount = Math.abs(a);
      if (/income|in$|credit|deposit|আয়/.test(typeText)) type = 'income';
      else if (/expense|out$|debit|withdraw|ব্যয়|খরচ/.test(typeText)) type = 'expense';
      else type = a < 0 ? 'expense' : 'income';
    }
    if (!(amount > 0) || amount > MAX_AMOUNT || !type) { res.skipped.push({ line, why: 'amount' }); return; }
    amount = r2(amount);
    const title = cell(r, col.title).slice(0, 80), note = cell(r, col.note).slice(0, 120);
    const accName = cell(r, col.account) || (db.accounts.find(a => !a.archived) || {}).name || 'Cash';
    const catName_ = cell(r, col.category);
    const x = { date, type, amount, title, note, accName, catName: catName_ };
    if (seen.has(key(x, accName))) { res.duplicates++; return; }
    seen.add(key(x, accName));
    if (!accIndex.has(accName.toLowerCase()) && !newAcc.has(accName.toLowerCase())) newAcc.set(accName.toLowerCase(), accName);
    const cn = (catName_ || '').toLowerCase();
    if (cn && !db.categories.some(c => c.kind === type && (c.name.toLowerCase() === cn || String(c.nameBn || '').toLowerCase() === cn)) && !newCat.has(type + '|' + cn)) newCat.set(type + '|' + cn, { kind: type, name: catName_.slice(0, 30) });
    res.items.push(x);
  });
  res.newAccounts = [...newAcc.values()]; res.newCategories = [...newCat.values()];
  return res;
}

/** Add the planned rows. Returns how many were added. Call saveDb() afterwards. */
function applyImport(plan) {
  const accByName = new Map(db.accounts.map(a => [a.name.trim().toLowerCase(), a]));
  const mk = name => { const a = { id: uid(), name: name.slice(0, 30), type: (plan.accTypes && plan.accTypes[name.toLowerCase()]) || 'other', opening: 0, color: COLORS[db.accounts.length % COLORS.length], archived: false, created: Date.now() }; db.accounts.push(a); accByName.set(name.toLowerCase(), a); return a; };
  const catFor = (type, name) => {
    const fallback = type === 'income' ? 'other_income' : 'misc';
    const n = (name || '').toLowerCase();
    let c = n && db.categories.find(c => c.kind === type && (c.name.toLowerCase() === n || String(c.nameBn || '').toLowerCase() === n));
    if (!c && n) { c = { id: uid(), name: name.slice(0, 30), nameBn: name.slice(0, 30), icon: type === 'income' ? '✨' : '📦', kind: type, color: COLORS[db.categories.length % COLORS.length], builtin: false, archived: false }; db.categories.push(c); }
    if (c) return c.id;
    return (db.categories.find(c => c.id === fallback && c.kind === type) || db.categories.find(c => c.kind === type && !c.archived)).id;
  };
  let n = 0, stamp = Date.now();
  plan.items.forEach(x => {
    const acc = accByName.get(x.accName.toLowerCase()) || mk(x.accName);
    db.transactions.push({ id: uid(), type: x.type, amount: x.amount, title: x.title, note: x.note, categoryId: catFor(x.type, x.catName), accountId: acc.id, date: x.date, created: stamp + n });
    n++;
  });
  // loans (from Cashew): people are found by name or created; entries go to the chosen account like any other loan entry
  (plan.ledger || []).forEach(x => {
    let p = db.people.find(q => q.name.trim().toLowerCase() === x.person.toLowerCase());
    if (!p) { p = { id: uid(), name: x.person, phone: '', note: '', priority: 'normal', created: Date.now() }; db.people.push(p); }
    const acc = accByName.get(x.accName.toLowerCase()) || mk(x.accName);
    db.debts.push({ id: uid(), personId: p.id, type: x.type, amount: x.amount, date: x.date, due: '', remind: '', accountId: acc.id, note: x.note, created: stamp + n });
    n++;
  });
  if (plan.budget) {                                                       // budget from Cashew (only when the app had none)
    db.budgets.overall = plan.budget.overall;
    Object.entries(plan.budget.categories).forEach(([id, v]) => { db.budgets.categories[id] = v; });
  }
  return n;
}
