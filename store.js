/* MoneyFlow — data store and money calculations
 *
 * Everything is kept in one object (`db`) and saved to localStorage.
 *
 * Money rules (from the feature list):
 *  - Transfers between your own accounts are NOT income or expense.
 *    A transfer charge (fee) IS an expense, in the "Fees & charges" category.
 *  - Loans (ledger) change account balances but are NOT income or expense.
 *  - Adjustments fix a balance and are NOT income or expense.
 *  - Balances are always calculated from the records, never stored,
 *    so edit / delete / undo can never leave a wrong balance behind.
 */

const STORAGE_KEY = 'moneyflow_v2';

const ACCOUNT_TYPES = ['cash', 'bank', 'bkash', 'nagad', 'rocket', 'upay', 'savings', 'other'];
const ACCOUNT_ICONS = { cash: '💵', bank: '🏦', bkash: '📱', nagad: '📱', rocket: '📱', upay: '📱', savings: '🐖', other: '👛' };
const MOBILE_TYPES = ['bkash', 'nagad', 'rocket', 'upay'];
const COLORS = ['#a8c098', '#d9b26f', '#8fb5c9', '#d98f7e', '#b79fd1', '#7fc4a8', '#e0a3b8', '#c9c27a', '#9aa6b3', '#e3c09b'];

// Built-in categories: [id, English, Bangla, icon]
const DEFAULT_EXPENSE = [
  ['food', 'Food & Dining', 'খাবার', '🍛'], ['transport', 'Transport', 'যাতায়াত', '🚌'],
  ['education', 'Education', 'পড়াশোনা', '📚'], ['shopping', 'Shopping', 'কেনাকাটা', '🛍️'],
  ['mobile', 'Mobile & Internet', 'মোবাইল ও ইন্টারনেট', '📶'], ['bills', 'Bills & Utilities', 'বিল', '💡'],
  ['health', 'Health', 'স্বাস্থ্য', '💊'], ['personal', 'Personal Care', 'ব্যক্তিগত যত্ন', '🧴'],
  ['entertainment', 'Entertainment', 'বিনোদন', '🎬'], ['gaming', 'Gaming', 'গেমিং', '🎮'],
  ['rent', 'Hostel / Rent', 'হোস্টেল / ভাড়া', '🏠'], ['family', 'Family', 'পরিবার', '👨‍👩‍👧'],
  ['travel', 'Travel', 'ভ্রমণ', '✈️'], ['subscriptions', 'Subscriptions', 'সাবস্ক্রিপশন', '🔁'],
  ['festival', 'Eid & Festival', 'ঈদ ও উৎসব', '🌙'], ['fees', 'Fees & Charges', 'চার্জ ও ফি', '🧾'],
  ['misc', 'Miscellaneous', 'অন্যান্য', '📦']
];
const DEFAULT_INCOME = [
  ['salary', 'Salary', 'বেতন', '💼'], ['freelancing', 'Freelancing', 'ফ্রিল্যান্সিং', '💻'],
  ['business', 'Business', 'ব্যবসা', '🏪'], ['tuition', 'Tuition', 'টিউশনি', '🧑‍🏫'],
  ['allowance', 'Allowance', 'হাতখরচ', '🎒'], ['gift', 'Gift', 'উপহার', '🎁'],
  ['refund', 'Refund', 'রিফান্ড', '↩️'], ['other_income', 'Other income', 'অন্যান্য আয়', '✨']
];

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function freshDb() {
  const cats = [];
  DEFAULT_EXPENSE.forEach(([id, en, bn, icon], i) => cats.push({ id, name: en, nameBn: bn, icon, kind: 'expense', color: COLORS[i % COLORS.length], builtin: true, archived: false }));
  DEFAULT_INCOME.forEach(([id, en, bn, icon], i) => cats.push({ id, name: en, nameBn: bn, icon, kind: 'income', color: COLORS[(i + 3) % COLORS.length], builtin: true, archived: false }));
  return {
    version: 2,
    settings: { lang: 'bn', theme: 'system', currency: '৳', digits: 'latin', weekStart: 6, hideBalance: false, pin: null, lastBackup: null, googleClientId: '', drive: null },
    accounts: [
      { id: uid(), name: 'Cash', type: 'cash', opening: 0, color: COLORS[0], archived: false, created: Date.now() },
      { id: uid(), name: 'bKash', type: 'bkash', opening: 0, color: COLORS[3], archived: false, created: Date.now() + 1 }
    ],
    categories: cats,
    transactions: [], // {id, type: income|expense|transfer|adjust, amount, title, categoryId, accountId, toAccountId, fee, date, note, created}
    people: [],       // {id, name, phone, note, created}
    debts: [],        // {id, personId, type: gave|took|got_back|paid_back, amount, date, due, accountId, note, created}
    budgets: { overall: 0, categories: {} }, // {categoryId: monthly limit}
    goals: [],        // {id, name, target, deadline, color, entries: [{id, amount, date, note}], created}
    recurring: []     // {id, type, amount, title, categoryId, accountId, freq, next, end, auto, paused}
  };
}

let db = loadDb();

function loadDb() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeDb(JSON.parse(raw));
  } catch (e) { console.warn('Could not load data', e); }
  return freshDb();
}

/** Fill in anything missing (e.g. data from an older version or a hand-edited backup). */
function normalizeDb(data) {
  const base = freshDb();
  const out = Object.assign({}, base, data);
  out.settings = Object.assign({}, base.settings, data.settings || {});
  out.budgets = Object.assign({ overall: 0, categories: {} }, data.budgets || {});
  ['accounts', 'categories', 'transactions', 'people', 'debts', 'goals', 'recurring'].forEach(k => {
    if (!Array.isArray(out[k])) out[k] = base[k];
  });
  // make sure the built-in "fees" category exists (transfer charges use it)
  if (!out.categories.some(c => c.id === 'fees')) out.categories.push(base.categories.find(c => c.id === 'fees'));
  return out;
}

/** Save to the phone. `silent` = don't count as a change (used for backup bookkeeping). */
function saveDb(silent) {
  if (!silent && db.settings.drive) db.settings.drive.changed = Date.now();
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    if (!silent && typeof scheduleDriveBackup === 'function') scheduleDriveBackup();
  } catch (e) {
    console.error(e);
    alert('Storage is full or blocked — please download a backup.');
  }
}

function replaceDb(data) {
  db = normalizeDb(data);
  saveDb();
}

/* ---------- lookups ---------- */

const byId = (list, id) => list.find(x => x.id === id);
const getAccount = id => byId(db.accounts, id);
const getCategory = id => byId(db.categories, id);
const getPerson = id => byId(db.people, id);

function catName(c) {
  if (!c) return '—';
  return LANG === 'bn' && c.nameBn ? c.nameBn : c.name;
}

function activeAccounts() { return db.accounts.filter(a => !a.archived); }
function activeCategories(kind) { return db.categories.filter(c => c.kind === kind && !c.archived); }

/* ---------- dates ---------- */

function pad(n) { return String(n).padStart(2, '0'); }
function isoDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function todayIso() { return isoDate(new Date()); }
function parseIso(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function addDays(s, n) { const d = parseIso(s); d.setDate(d.getDate() + n); return isoDate(d); }
function monthKey(s) { return s.slice(0, 7); }

/** Move a date forward by one period, keeping the day of month where possible. */
function nextDate(s, freq) {
  const d = parseIso(s);
  if (freq === 'daily') d.setDate(d.getDate() + 1);
  else if (freq === 'weekly') d.setDate(d.getDate() + 7);
  else if (freq === 'yearly') d.setFullYear(d.getFullYear() + 1);
  else {
    const day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + 1);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
  }
  return isoDate(d);
}

/** Start/end (inclusive ISO strings) for a named period. */
function periodRange(period, ref) {
  const now = ref ? parseIso(ref) : new Date();
  const today = isoDate(now);
  if (period === 'today') return [today, today];
  if (period === 'week') {
    const start = new Date(now);
    const diff = (now.getDay() - db.settings.weekStart + 7) % 7;
    start.setDate(now.getDate() - diff);
    return [isoDate(start), addDays(isoDate(start), 6)];
  }
  if (period === 'month') return [isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), isoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0))];
  if (period === 'year') return [now.getFullYear() + '-01-01', now.getFullYear() + '-12-31'];
  return ['0000-01-01', '9999-12-31'];
}

const inRange = (date, [a, b]) => date >= a && date <= b;

/* ---------- balances ---------- */

/** Every change to an account, as {accountId, amount (+/-), date}. */
function accountMovements() {
  const out = [];
  for (const tx of db.transactions) {
    const amt = Number(tx.amount) || 0;
    if (tx.type === 'income') out.push({ accountId: tx.accountId, amount: amt, date: tx.date, ref: tx });
    else if (tx.type === 'expense') out.push({ accountId: tx.accountId, amount: -amt, date: tx.date, ref: tx });
    else if (tx.type === 'adjust') out.push({ accountId: tx.accountId, amount: amt, date: tx.date, ref: tx });
    else if (tx.type === 'transfer') {
      out.push({ accountId: tx.accountId, amount: -(amt + (Number(tx.fee) || 0)), date: tx.date, ref: tx });
      out.push({ accountId: tx.toAccountId, amount: amt, date: tx.date, ref: tx });
    }
  }
  for (const d of db.debts) {
    if (!d.accountId) continue;
    const sign = (d.type === 'took' || d.type === 'got_back') ? 1 : -1;
    out.push({ accountId: d.accountId, amount: sign * (Number(d.amount) || 0), date: d.date, ref: d, debt: true });
  }
  return out;
}

function accountBalance(id) {
  const a = getAccount(id);
  if (!a) return 0;
  return accountMovements().reduce((s, m) => m.accountId === id ? s + m.amount : s, Number(a.opening) || 0);
}

function balancesByAccount() {
  const map = {};
  db.accounts.forEach(a => { map[a.id] = Number(a.opening) || 0; });
  accountMovements().forEach(m => { if (m.accountId in map) map[m.accountId] += m.amount; });
  return map;
}

function balanceGroups() {
  const bal = balancesByAccount();
  const g = { total: 0, cash: 0, bank: 0, mobile: 0, savings: 0 };
  db.accounts.forEach(a => {
    const v = bal[a.id];
    g.total += v;
    if (a.type === 'cash' || a.type === 'other') g.cash += v;
    else if (a.type === 'bank') g.bank += v;
    else if (a.type === 'savings') g.savings += v;
    else if (MOBILE_TYPES.includes(a.type)) g.mobile += v;
  });
  return g;
}

/* ---------- income & expense ---------- */

/** Expense lines including transfer charges: [{amount, categoryId, date, tx}] */
function expenseLines(range) {
  const out = [];
  for (const tx of db.transactions) {
    if (range && !inRange(tx.date, range)) continue;
    if (tx.type === 'expense') out.push({ amount: Number(tx.amount) || 0, categoryId: tx.categoryId, date: tx.date, tx });
    else if (tx.type === 'transfer' && Number(tx.fee) > 0) out.push({ amount: Number(tx.fee), categoryId: 'fees', date: tx.date, tx });
  }
  return out;
}

function incomeLines(range) {
  return db.transactions
    .filter(tx => tx.type === 'income' && (!range || inRange(tx.date, range)))
    .map(tx => ({ amount: Number(tx.amount) || 0, categoryId: tx.categoryId, date: tx.date, tx }));
}

const sum = lines => lines.reduce((s, l) => s + l.amount, 0);

function totals(range) {
  const income = sum(incomeLines(range));
  const expense = sum(expenseLines(range));
  return { income, expense, net: income - expense, rate: income > 0 ? Math.round((income - expense) / income * 100) : null };
}

function spendingByCategory(range) {
  const map = {};
  expenseLines(range).forEach(l => { map[l.categoryId] = (map[l.categoryId] || 0) + l.amount; });
  return Object.entries(map).map(([id, amount]) => ({ id, amount, cat: getCategory(id) })).sort((a, b) => b.amount - a.amount);
}

/* ---------- ledger (দেনা-পাওনা) ---------- */

function personSummary(personId) {
  const entries = db.debts.filter(d => d.personId === personId).sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created);
  let gave = 0, took = 0, gotBack = 0, paidBack = 0, due = null;
  for (const e of entries) {
    const a = Number(e.amount) || 0;
    if (e.type === 'gave') gave += a;
    if (e.type === 'took') took += a;
    if (e.type === 'got_back') gotBack += a;
    if (e.type === 'paid_back') paidBack += a;
    if (e.due && (e.type === 'gave' || e.type === 'took')) due = !due || e.due > due ? e.due : due;
  }
  const net = (gave - gotBack) - (took - paidBack); // + they owe me, - I owe them
  const repaid = gotBack + paidBack;
  let status = 'paid';
  if (Math.abs(net) > 0.004) {
    status = repaid > 0 ? 'partial' : 'unpaid';
    if (due && due < todayIso()) status = 'overdue';
  }
  return { entries, net, status, due: Math.abs(net) > 0.004 ? due : null, gave, took, gotBack, paidBack };
}

function ledgerTotals() {
  let receivable = 0, payable = 0;
  db.people.forEach(p => {
    const { net } = personSummary(p.id);
    if (net > 0) receivable += net; else payable -= net;
  });
  return { receivable, payable };
}

function netWorth() {
  const { receivable, payable } = ledgerTotals();
  return balanceGroups().total + receivable - payable;
}

/* ---------- budget ---------- */

function budgetStatus(month) {
  const m = month || monthKey(todayIso());
  const range = [m + '-01', m + '-31'];
  const byCat = {};
  spendingByCategory(range).forEach(r => { byCat[r.id] = r.amount; });
  const spent = sum(expenseLines(range));
  const items = Object.entries(db.budgets.categories)
    .filter(([, limit]) => limit > 0)
    .map(([id, limit]) => ({ id, cat: getCategory(id), limit, spent: byCat[id] || 0, pct: Math.round((byCat[id] || 0) / limit * 100) }))
    .sort((a, b) => b.pct - a.pct);
  const overall = db.budgets.overall > 0 ? { limit: db.budgets.overall, spent, pct: Math.round(spent / db.budgets.overall * 100) } : null;
  return { overall, items, spent };
}

/* ---------- goals ---------- */

function goalSaved(g) { return (g.entries || []).reduce((s, e) => s + (Number(e.amount) || 0), 0); }

/* ---------- recurring ---------- */

/** Recurring items whose date has arrived and that are not set to auto-record. */
function dueRecurring() {
  const today = todayIso();
  return db.recurring.filter(r => !r.paused && !r.auto && r.next <= today && (!r.end || r.next <= r.end));
}

function recordRecurring(r, date) {
  db.transactions.push({
    id: uid(), type: r.type, amount: r.amount, title: r.title, categoryId: r.categoryId,
    accountId: r.accountId, date: date || r.next, note: '', created: Date.now(), recurringId: r.id
  });
}

function advanceRecurring(r) {
  r.next = nextDate(r.next, r.freq);
  if (r.end && r.next > r.end) r.paused = true;
}

/** Add all auto-record items that are due. Returns how many were added. */
function runAutoRecurring() {
  const today = todayIso();
  let added = 0;
  for (const r of db.recurring) {
    if (r.paused || !r.auto) continue;
    let guard = 0;
    while (r.next <= today && (!r.end || r.next <= r.end) && guard++ < 400) {
      recordRecurring(r, r.next);
      advanceRecurring(r);
      added++;
    }
  }
  if (added) saveDb();
  return added;
}

/* ---------- import from the old MoneyFlow (v0.1) ---------- */

/** Convert old-format data ({transactions, accounts, debts, budgets, goals}) into the new format. */
function convertOldData(old) {
  const fresh = freshDb();
  fresh.accounts = [];
  const typeMap = { cash: 'cash', bank: 'bank', bkash: 'bkash', nagad: 'nagad', rocket: 'rocket', upay: 'upay', savings: 'savings' };
  (old.accounts || []).forEach((a, i) => {
    fresh.accounts.push({ id: a.id || uid(), name: a.name || 'Account', type: typeMap[String(a.type || '').toLowerCase()] || 'other', opening: Number(a.opening) || 0, color: COLORS[i % COLORS.length], archived: false, created: a.created || Date.now() });
  });
  if (!fresh.accounts.length) fresh.accounts = freshDb().accounts;
  const findCat = (name, kind) => {
    if (!name) return kind === 'income' ? 'other_income' : 'misc';
    let c = fresh.categories.find(c => c.kind === kind && (c.name.toLowerCase() === String(name).toLowerCase() || c.nameBn === name));
    if (!c) {
      c = { id: uid(), name: String(name), nameBn: String(name), icon: kind === 'income' ? '✨' : '📦', kind, color: COLORS[fresh.categories.length % COLORS.length], builtin: false, archived: false };
      fresh.categories.push(c);
    }
    return c.id;
  };
  (old.transactions || []).forEach(tx => {
    const amount = Number(tx.amount) || 0;
    if (!amount) return;
    if (tx.type === 'transfer') {
      fresh.transactions.push({ id: tx.id || uid(), type: 'transfer', amount, title: tx.title || '', accountId: tx.from, toAccountId: tx.to, fee: 0, date: tx.date || todayIso(), note: tx.note || '', created: tx.created || Date.now() });
    } else {
      const type = tx.type === 'income' ? 'income' : 'expense';
      fresh.transactions.push({ id: tx.id || uid(), type, amount, title: tx.title || '', categoryId: findCat(tx.category, type), accountId: tx.account, date: tx.date || todayIso(), note: tx.note || '', created: tx.created || Date.now() });
    }
  });
  // old debts: {kind: 'receive' | 'pay', person, amount, paid, date, due, note}
  const people = {};
  (old.debts || []).forEach(d => {
    const name = (d.person || 'Unknown').trim();
    if (!people[name]) { people[name] = { id: uid(), name, phone: '', note: '', created: Date.now() }; fresh.people.push(people[name]); }
    const pid = people[name].id;
    const lent = d.kind === 'receive';
    fresh.debts.push({ id: uid(), personId: pid, type: lent ? 'gave' : 'took', amount: Number(d.amount) || 0, date: d.date || todayIso(), due: d.due || '', accountId: null, note: d.note || '', created: Date.now() });
    if (Number(d.paid) > 0) fresh.debts.push({ id: uid(), personId: pid, type: lent ? 'got_back' : 'paid_back', amount: Number(d.paid), date: d.date || todayIso(), due: '', accountId: null, note: '', created: Date.now() + 1 });
  });
  (old.budgets || []).forEach(b => { if (Number(b.limit) > 0) fresh.budgets.categories[findCat(b.category, 'expense')] = Number(b.limit); });
  (old.goals || []).forEach((g, i) => {
    const saved = Number(g.saved ?? g.current ?? g.amount ?? 0);
    fresh.goals.push({ id: g.id || uid(), name: g.name || g.title || 'Goal', target: Number(g.target) || 0, deadline: g.deadline || g.date || '', color: COLORS[i % COLORS.length], entries: saved ? [{ id: uid(), amount: saved, date: todayIso(), note: '' }] : [], created: Date.now() });
  });
  return fresh;
}

/** On first run, pull data from the old app's IndexedDB (same website only). */
function migrateFromOldApp() {
  return new Promise(resolve => {
    if (localStorage.getItem(STORAGE_KEY) || !window.indexedDB) return resolve(false);
    let req;
    try { req = indexedDB.open('moneyflow_db'); } catch (e) { return resolve(false); }
    req.onupgradeneeded = () => { req.transaction.abort(); }; // db did not exist: do not create it
    req.onerror = () => resolve(false);
    req.onsuccess = () => {
      const idb = req.result;
      const stores = ['transactions', 'accounts', 'debts', 'budgets', 'goals'].filter(s => idb.objectStoreNames.contains(s));
      if (!stores.length) { idb.close(); return resolve(false); }
      const tr = idb.transaction(stores, 'readonly');
      const old = {};
      stores.forEach(s => { tr.objectStore(s).getAll().onsuccess = e => { old[s] = e.target.result; }; });
      tr.oncomplete = () => {
        idb.close();
        const hasData = (old.transactions || []).length || (old.debts || []).length || (old.accounts || []).length > 2;
        if (!hasData) return resolve(false);
        replaceDb(convertOldData(old));
        resolve(true);
      };
      tr.onerror = () => resolve(false);
    };
  });
}
