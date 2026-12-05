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

const ACCOUNT_TYPES = ['cash', 'bank', 'bkash', 'nagad', 'rocket', 'upay', 'card', 'savings', 'crypto', 'other'];
const ACCOUNT_ICONS = { cash: '💵', bank: '🏦', bkash: '📱', nagad: '📱', rocket: '📱', upay: '📱', card: '💳', savings: '🐖', crypto: '🪙', other: '👛' };
const HIDE_PLACES = ['home', 'accounts', 'ledger', 'history', 'reports'];
const CURRENCIES = ['৳', '$', '€', '£', '₹', '¥', 'Rs', 'AED', 'SAR', 'RM', 'S$', 'C$', 'A$', '₿'];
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
  ['business', 'Business', 'ব্যবসা', '🏪'], ['tuition', 'Tuition (teaching)', 'টিউশনি (পড়িয়ে আয়)', '🧑‍🏫'],
  ['allowance', 'Allowance', 'হাতখরচ', '🎒'], ['gift', 'Gift', 'উপহার', '🎁'],
  ['refund', 'Refund', 'রিফান্ড', '↩️'], ['other_income', 'Other income', 'অন্যান্য আয়', '✨']
];

// Extra categories the person can add with one tap: [id, English, Bangla, icon]
const SUGGESTED_EXPENSE = [
  ['bazar', 'Groceries', 'বাজার', '🛒'], ['tea_snacks', 'Tea & Snacks', 'চা-নাস্তা', '☕'], ['electricity', 'Electricity', 'বিদ্যুৎ বিল', '⚡'], ['gas', 'Gas', 'গ্যাস', '🔥'], ['water', 'Water', 'পানি', '🚰'],
  ['internet', 'Internet', 'ইন্টারনেট', '🌐'], ['medicine', 'Medicine', 'ওষুধ', '🩹'], ['doctor', 'Doctor', 'ডাক্তার', '🩺'], ['clothes', 'Clothes', 'পোশাক', '👕'], ['haircut', 'Haircut / Salon', 'সেলুন', '💈'],
  ['donation', 'Donation / Zakat', 'দান / যাকাত', '🤲'], ['insurance', 'Insurance', 'বিমা', '🛡️'], ['loan_emi', 'Loan EMI', 'ঋণের কিস্তি', '🏦'], ['tax', 'Tax', 'কর', '📑'], ['fuel', 'Fuel', 'জ্বালানি', '⛽'],
  ['home_items', 'Home items', 'ঘরের জিনিস', '🪑'], ['electronics', 'Electronics', 'ইলেকট্রনিক্স', '🔌'], ['gym', 'Gym', 'জিম', '🏋️'], ['books', 'Books', 'বই', '📖'], ['software', 'Software', 'সফটওয়্যার', '💾'],
  ['biz_expense', 'Business expense', 'ব্যবসার খরচ', '🧰'], ['investment', 'Investment', 'বিনিয়োগ', '📈'], ['crypto_buy', 'Crypto', 'ক্রিপ্টো', '🪙']
];
const SUGGESTED_INCOME = [
  ['bonus', 'Bonus', 'বোনাস', '🎉'], ['commission', 'Commission', 'কমিশন', '🤝'], ['rent_income', 'Rent received', 'ভাড়া আয়', '🔑'], ['cashback', 'Cashback', 'ক্যাশব্যাক', '💸'],
  ['interest', 'Interest', 'সুদ / মুনাফা', '💹'], ['salami', 'Salami (Eid gift)', 'সালামি', '🧧'], ['dividend', 'Dividend', 'লভ্যাংশ', '📊']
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
    settings: { lang: 'en', theme: 'sepia', motion: 'on', currency: '৳', digits: 'latin', weekStart: 6, hide: { home: false, accounts: false, ledger: false, history: false, reports: false }, pin: null, lastBackup: null },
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

/** Round money to 2 decimals so 0.1 + 0.2 - 0.3 is exactly 0. */
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;

/* These must come BEFORE loadDb() runs below (a "const" cannot be used before its line). */
const SAFE_COLOR = /^#[0-9a-fA-F]{3,8}$/;
const safeColor = (c, fallback) => (typeof c === 'string' && SAFE_COLOR.test(c)) ? c : (fallback || '#888888');
const safeIcon = (i, fallback) => { const s = String(i == null ? '' : i).replace(/[<>&"'`\\]/g, '').trim().slice(0, 8); return s || fallback; };
const safeCurrency = c => String(c == null ? '' : c).replace(/[<>&"'`\\]/g, '').trim().slice(0, 4) || '৳';

/* Themes (colors live in style.css). kind is used for the sun/moon button and the browser bar color. */
const THEMES = {
  sepia: { kind: 'light', bg: '#efe5d3', ac: '#85704f' }, night: { kind: 'dark', bg: '#1b1b1a', ac: '#d8d1c0' },
  black: { kind: 'dark', bg: '#000000', ac: '#b3c5a2' }
};
const THEME_OPPOSITE = { sepia: 'night', night: 'sepia', black: 'sepia' };

let loadProblem = null; // set when saved data was damaged: {raw, key}
let saveFailed = false;

let db = loadDb();

function loadDb() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalizeDb(JSON.parse(raw));
  } catch (e) {
    console.warn('Could not load data', e);
    if (raw) {
      // Keep the damaged text safe: the next save would otherwise overwrite it for ever.
      loadProblem = { raw, key: null };
      try { const key = STORAGE_KEY + '_corrupt_' + Date.now(); localStorage.setItem(key, raw); loadProblem.key = key; } catch (e2) { /* storage full: raw is still held in memory for download */ }
    }
  }
  return freshDb();
}

/** Fill in anything missing (e.g. data from an older version or a hand-edited backup). */

/** Same person = same name, ignoring capital letters and extra spaces ("Polash", " polash ", "POLASH"). */
function nameKey(n) { return String(n || '').trim().replace(/\s+/g, ' ').toLowerCase(); }

/** Old data may hold two cards for one person. Merge them: entries move to the first card, nothing is deleted or re-counted. */
function mergeDuplicatePeople(d) {
  const keep = {}, order = { high: 0, normal: 1, low: 2 };
  const people = [];
  d.people.forEach(p => {
    if (!p || typeof p !== 'object') { people.push(p); return; }
    const k = nameKey(p.name);
    if (!k || !keep[k]) { if (k) keep[k] = p; people.push(p); return; }
    const first = keep[k];
    d.debts.forEach(x => { if (x && x.personId === p.id) x.personId = first.id; });
    if (!first.phone && p.phone) first.phone = p.phone;
    if (!first.note && p.note) first.note = p.note;
    if ((order[p.priority] ?? 1) < (order[first.priority] ?? 1)) first.priority = p.priority;
  });
  d.people = people;
}

/** "I gave" / "I took" -> the entry type to store. If they already owe me and I take, that is them paying back, and so on.
 *  This keeps the stored data and the maths exactly as before; only the screen got simpler. */
function resolveDebtType(personId, dir) {
  const out = personId ? personOutstanding(personId) : { receivable: 0, payable: 0 };
  if (dir === 'gave') return out.payable > 0 ? 'paid_back' : 'gave';
  return out.receivable > 0 ? 'got_back' : 'took';
}

function normalizeDb(data) {
  const base = freshDb();
  const out = Object.assign({}, base, data);
  out.settings = Object.assign({}, base.settings, data.settings || {});
  out.budgets = Object.assign({ overall: 0, categories: {} }, data.budgets || {});
  ['accounts', 'categories', 'transactions', 'people', 'debts', 'goals', 'recurring'].forEach(k => {
    if (!Array.isArray(out[k])) out[k] = base[k];
  });
  // make sure the built-in "fees" category exists (transfer charges use it)
  // Stored colours / icons / currency end up inside HTML: keep only harmless values.
  out.settings.currency = safeCurrency(out.settings.currency);
  // "Hide balances" is now one switch per place. Old single switch -> all places; old "hide MFS" -> those accounts get hideHome.
  const oldHide = out.settings.hideBalance === true, oldMfs = out.settings.hideMfs === true;
  const rawHide = (data.settings || {}).hide, hh = rawHide && typeof rawHide === 'object' ? rawHide : {};
  out.settings.hide = {}; HIDE_PLACES.forEach(k => { out.settings.hide[k] = k in hh ? hh[k] === true : oldHide; });
  delete out.settings.hideBalance; delete out.settings.hideMfs;
  out.accounts.forEach(a => { if (a && typeof a === 'object') { a.hideHome = a.hideHome === true || (oldMfs && MOBILE_TYPES.includes(a.type)); if (!ACCOUNT_TYPES.includes(a.type)) a.type = 'other'; } });
  const sysDark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  // old themes (two-theme app, System, and the five removed in v2.12) move to the nearest of Sepia / Night / Black
  const oldTheme = { dark: 'night', light: 'sepia', system: sysDark ? 'night' : 'sepia', 'morrow-dark': 'night', paper: 'sepia', mist: 'sepia', 'morrow-light': 'sepia' };
  if (oldTheme[out.settings.theme]) out.settings.theme = oldTheme[out.settings.theme];                  // old two-theme app
  if (!THEMES[out.settings.theme]) out.settings.theme = 'sepia';
  out.settings.motion = out.settings.motion === 'off' ? 'off' : 'on';
  out.transactions.forEach(x => { if (x && typeof x === 'object' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(x.time || ''))) delete x.time; });
  out.people.forEach(p => { if (p && typeof p === 'object' && !['high', 'normal', 'low'].includes(p.priority)) p.priority = 'normal'; });
  mergeDuplicatePeople(out);
  out.accounts.forEach((a, i) => { if (a && typeof a === 'object') { a.color = safeColor(a.color, COLORS[i % COLORS.length]); a.opening = Number.isFinite(Number(a.opening)) ? Number(a.opening) : 0; } });
  out.categories.forEach((c, i) => { if (c && typeof c === 'object') { c.color = safeColor(c.color, COLORS[i % COLORS.length]); c.icon = safeIcon(c.icon, '📦'); } });
  out.categories.forEach(c => {           // clearer names for two income categories (only if still the old default text)
    if (!c || c.kind !== 'income') return;
    if (c.name === 'Tuition' && c.nameBn === 'টিউশনি') { c.name = 'Tuition (teaching)'; c.nameBn = 'টিউশনি (পড়িয়ে আয়)'; }
    if (c.name === 'Salami' && c.nameBn === 'সালামি') c.name = 'Salami (Eid gift)';
  });
  out.goals.forEach((g, i) => { if (g && typeof g === 'object') g.color = safeColor(g.color, COLORS[i % COLORS.length]); });
  // a transfer charge can never be negative (that would create money)
  out.transactions.forEach(x => { if (x && x.type === 'transfer' && !(Number(x.fee) >= 0)) x.fee = 0; });
  if (!out.categories.some(c => c.id === 'fees')) out.categories.push(base.categories.find(c => c.id === 'fees'));
  return out;
}

/** Save to the phone. Returns true if saved, false if not (storage full / blocked). */
function saveDb() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    if (saveFailed) { saveFailed = false; hideSaveError(); }
    return true;
  } catch (e) {
    console.error(e);
    saveFailed = true;
    showSaveError();
    return false;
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

/** Move a date forward by one period. `anchor` is the original start date: a bill that began on the
 *  31st stays on the 31st (or the last day of short months) instead of drifting to the 28th. */
function nextDate(s, freq, anchor) {
  const d = parseIso(s);
  const a = parseIso(anchor && isValidDate(anchor) ? anchor : s);
  if (freq === 'daily') d.setDate(d.getDate() + 1);
  else if (freq === 'weekly') d.setDate(d.getDate() + 7);
  else if (freq === 'yearly') {
    const y = d.getFullYear() + 1, m = a.getMonth();
    d.setFullYear(y, m, Math.min(a.getDate(), new Date(y, m + 1, 0).getDate()));
  } else {
    const y = d.getFullYear(), m = d.getMonth() + 1;           // next month (Date handles December → January)
    const last = new Date(y, m + 1, 0).getDate();
    d.setFullYear(y, m, Math.min(a.getDate(), last));
  }
  return isoDate(d);
}
const nextRecurringDate = (r, from) => nextDate(from || r.next, r.freq, r.anchor || r.next);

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
  return r2(accountMovements().reduce((s, m) => m.accountId === id ? s + m.amount : s, Number(a.opening) || 0));
}

function balancesByAccount() {
  const map = {};
  db.accounts.forEach(a => { map[a.id] = Number(a.opening) || 0; });
  accountMovements().forEach(m => { if (m.accountId in map) map[m.accountId] += m.amount; });
  for (const k in map) map[k] = r2(map[k]);
  return map;
}

function balanceGroups() {
  const bal = balancesByAccount();
  const g = { total: 0, cash: 0, bank: 0, mobile: 0, other: 0, savings: 0 };
  const home = { cash: 0, bank: 0, mobile: 0, other: 0 };   // what Home shows: everyday money of accounts not hidden from Home
  db.accounts.forEach(a => {
    const v = bal[a.id];
    g.total += v;
    const k = a.type === 'cash' ? 'cash' : (a.type === 'bank' || a.type === 'card') ? 'bank' : a.type === 'savings' ? 'savings' : MOBILE_TYPES.includes(a.type) ? 'mobile' : 'other';
    g[k] += v;
    if (k !== 'savings' && !a.hideHome) home[k] += v;
  });
  for (const k in g) g[k] = r2(g[k]);
  for (const k in home) home[k] = r2(home[k]);
  g.home = home;
  // Home shows only everyday money: savings are kept apart, and any account can be hidden from Home (Accounts > edit)
  g.shown = r2(home.cash + home.bank + home.mobile + home.other);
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

const sum = lines => r2(lines.reduce((s, l) => s + l.amount, 0));

function totals(range) {
  const income = sum(incomeLines(range));
  const expense = sum(expenseLines(range));
  return { income, expense, net: r2(income - expense), rate: income > 0 ? Math.round((income - expense) / income * 100) : null };
}

function spendingByCategory(range) {
  const map = {};
  expenseLines(range).forEach(l => { map[l.categoryId] = (map[l.categoryId] || 0) + l.amount; });
  return Object.entries(map).map(([id, amount]) => ({ id, amount, cat: getCategory(id) })).sort((a, b) => b.amount - a.amount);
}

/* ---------- ledger (দেনা-পাওনা) ---------- */

/** Entries of one person, oldest first. */
function personEntries(personId, excludeId) {
  return db.debts.filter(d => d.personId === personId && d.id !== excludeId)
    .sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created);
}

/** Walk the entries oldest-first and keep what is still unpaid, loan by loan.
 *  receivable = loans I gave that are not yet paid back; payable = loans I took.
 *  A repayment pays the OLDEST loan first. Anything extra turns into a balance on the other side,
 *  so the total is always the same single net number as before. */
function ledgerLots(personId, excludeId) {
  const R = [], P = [];                       // lots: {orig, left, due}
  const lot = (amount, due) => ({ orig: amount, left: amount, due: due || '' });
  const pay = (queue, amount) => {            // reduce oldest lots, return what is left over
    let rest = amount;
    for (const l of queue) { if (rest <= 0) break; const x = Math.min(l.left, rest); l.left = r2(l.left - x); rest = r2(rest - x); }
    while (queue.length && queue[0].left <= 0) queue.shift();
    return rest;
  };
  for (const e of personEntries(personId, excludeId)) {
    const a = r2(e.amount);
    if (!(a > 0)) continue;
    if (e.type === 'gave') { const rest = pay(P, a); if (rest > 0) R.push(lot(rest, e.due)); }
    else if (e.type === 'took') { const rest = pay(R, a); if (rest > 0) P.push(lot(rest, e.due)); }
    else if (e.type === 'got_back') { const rest = pay(R, a); if (rest > 0) P.push(lot(rest, '')); }
    else if (e.type === 'paid_back') { const rest = pay(P, a); if (rest > 0) R.push(lot(rest, '')); }
  }
  return { R, P };
}

/** How much is still owed in each direction (optionally ignoring one entry, e.g. while editing it). */
function personOutstanding(personId, excludeId) {
  const { R, P } = ledgerLots(personId, excludeId);
  const sumLeft = q => r2(q.reduce((s, l) => s + l.left, 0));
  return { receivable: sumLeft(R), payable: sumLeft(P) };
}

function personSummary(personId) {
  const entries = personEntries(personId);
  let gave = 0, took = 0, gotBack = 0, paidBack = 0;
  for (const e of entries) {
    const a = Number(e.amount) || 0;
    if (e.type === 'gave') gave += a;
    if (e.type === 'took') took += a;
    if (e.type === 'got_back') gotBack += a;
    if (e.type === 'paid_back') paidBack += a;
  }
  const { R, P } = ledgerLots(personId);
  const open = R.length ? R : P;
  const net = r2(R.reduce((s, l) => s + l.left, 0) - P.reduce((s, l) => s + l.left, 0)); // + they owe me, - I owe them
  let status = 'paid', due = null;
  if (net !== 0) {
    const dues = open.map(l => l.due).filter(Boolean).sort();
    due = dues[0] || null;                                   // earliest due date among loans still unpaid
    status = open.some(l => l.left < l.orig) ? 'partial' : 'unpaid'; // partial = some loan only partly paid
    if (due && due < todayIso()) status = 'overdue';
  }
  return { entries, net, status, due, gave, took, gotBack, paidBack };
}

function ledgerTotals() {
  let receivable = 0, payable = 0;
  db.people.forEach(p => {
    const { net } = personSummary(p.id);
    if (net > 0) receivable += net; else payable -= net;
  });
  return { receivable: r2(receivable), payable: r2(payable) };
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
  r.next = nextRecurringDate(r);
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


/* ---------- backup validation (A7) ---------- */

function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parseIso(s);
  return !isNaN(d) && isoDate(d) === s;
}

const SAFE_ID = /^[A-Za-z0-9_.:-]{1,80}$/;

/** Returns the first problem found in a (normalized) database as {kind, n, field}, or null if it is sound. */
function findDbProblem(d) {
  const num = v => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v));
  const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
  const accIds = new Set(), catIds = new Set(), personIds = new Set();
  for (let i = 0; i < d.accounts.length; i++) {
    const a = d.accounts[i];
    if (!isObj(a) || typeof a.id !== 'string' || !SAFE_ID.test(a.id)) return { kind: 'account', n: i + 1, field: 'id' };
    if (accIds.has(a.id)) return { kind: 'account', n: i + 1, field: 'id (duplicate)' };
    accIds.add(a.id);
    if (typeof a.name !== 'string') return { kind: 'account', n: i + 1, field: 'name' };
    if (a.opening !== undefined && !num(a.opening)) return { kind: 'account', n: i + 1, field: 'opening' };
  }
  for (let i = 0; i < d.categories.length; i++) {
    const c = d.categories[i];
    if (!isObj(c) || typeof c.id !== 'string' || !SAFE_ID.test(c.id)) return { kind: 'category', n: i + 1, field: 'id' };
    if (c.kind !== 'income' && c.kind !== 'expense') return { kind: 'category', n: i + 1, field: 'kind' };
    catIds.add(c.id);
  }
  for (let i = 0; i < d.people.length; i++) {
    const p = d.people[i];
    if (!isObj(p) || typeof p.id !== 'string' || !SAFE_ID.test(p.id) || typeof p.name !== 'string') return { kind: 'person', n: i + 1, field: 'id/name' };
    personIds.add(p.id);
  }
  for (let i = 0; i < d.transactions.length; i++) {
    const x = d.transactions[i], n = i + 1;
    if (!isObj(x) || !SAFE_ID.test(String(x.id))) return { kind: 'tx', n, field: 'id' };
    if (!['income', 'expense', 'transfer', 'adjust'].includes(x.type)) return { kind: 'tx', n, field: 'type' };
    if (!num(x.amount) || Math.abs(Number(x.amount)) > MAX_AMOUNT || (x.type !== 'adjust' && !(Number(x.amount) > 0))) return { kind: 'tx', n, field: 'amount' };
    if (!isValidDate(x.date)) return { kind: 'tx', n, field: 'date' };
    if (!accIds.has(x.accountId)) return { kind: 'tx', n, field: 'account' };
    if (x.type === 'transfer') {
      if (!accIds.has(x.toAccountId) || x.toAccountId === x.accountId) return { kind: 'tx', n, field: 'toAccount' };
      if (!(Number(x.fee) >= 0) || !num(x.fee || 0)) return { kind: 'tx', n, field: 'fee' };
    } else if (x.type !== 'adjust' && !catIds.has(x.categoryId)) return { kind: 'tx', n, field: 'category' };
  }
  for (let i = 0; i < d.debts.length; i++) {
    const x = d.debts[i], n = i + 1;
    if (!isObj(x) || !SAFE_ID.test(String(x.id))) return { kind: 'debt', n, field: 'id' };
    if (!personIds.has(x.personId)) return { kind: 'debt', n, field: 'person' };
    if (!['gave', 'took', 'got_back', 'paid_back'].includes(x.type)) return { kind: 'debt', n, field: 'type' };
    if (!num(x.amount) || !(Number(x.amount) > 0) || Number(x.amount) > MAX_AMOUNT) return { kind: 'debt', n, field: 'amount' };
    if (!isValidDate(x.date)) return { kind: 'debt', n, field: 'date' };
    if (x.due && !isValidDate(x.due)) return { kind: 'debt', n, field: 'due' };
    if (x.accountId && !accIds.has(x.accountId)) return { kind: 'debt', n, field: 'account' };
  }
  for (let i = 0; i < d.goals.length; i++) {
    const g = d.goals[i], n = i + 1;
    if (!isObj(g) || !SAFE_ID.test(String(g.id)) || !num(g.target) || !Array.isArray(g.entries)) return { kind: 'goal', n, field: 'id/target/entries' };
    for (const e of g.entries) if (!isObj(e) || !SAFE_ID.test(String(e.id)) || !num(e.amount) || !isValidDate(e.date)) return { kind: 'goal', n, field: 'entries' };
  }
  for (let i = 0; i < d.recurring.length; i++) {
    const r = d.recurring[i], n = i + 1;
    if (!isObj(r) || !SAFE_ID.test(String(r.id)) || !['income', 'expense'].includes(r.type)) return { kind: 'recurring', n, field: 'id/type' };
    if (!num(r.amount) || !(Number(r.amount) > 0)) return { kind: 'recurring', n, field: 'amount' };
    if (!['daily', 'weekly', 'monthly', 'yearly'].includes(r.freq)) return { kind: 'recurring', n, field: 'freq' };
    if (!isValidDate(r.next) || (r.end && !isValidDate(r.end))) return { kind: 'recurring', n, field: 'date' };
    if (!accIds.has(r.accountId) || !catIds.has(r.categoryId)) return { kind: 'recurring', n, field: 'account/category' };
  }
  return null;
}

/** Check a parsed backup file. Never changes anything.
 *  Returns {ok:true, db, counts} or {ok:false, reason:'bad_file'|'newer'|'invalid', problem}. */
function validateBackup(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { ok: false, reason: 'bad_file' };
  const version = data.version;
  if (typeof version === 'number' && version > 2) return { ok: false, reason: 'newer' };
  let next;
  try {
    if (version === 2) {
      if (!Array.isArray(data.transactions)) return { ok: false, reason: 'bad_file' };
      next = JSON.parse(JSON.stringify(data));
    } else if (Array.isArray(data.transactions) && Array.isArray(data.accounts)) {
      next = convertOldData(data);                       // backup from the first MoneyFlow version
    } else return { ok: false, reason: 'bad_file' };
    delete next.app; delete next.exportedAt;
    next = normalizeDb(next);
  } catch (e) { return { ok: false, reason: 'bad_file' }; }
  const problem = findDbProblem(next);
  if (problem) return { ok: false, reason: 'invalid', problem };
  const dates = next.transactions.map(x => x.date).sort();
  return { ok: true, db: next, counts: { accounts: next.accounts.length, transactions: next.transactions.length, people: next.people.length, debts: next.debts.length, from: dates[0] || '', to: dates[dates.length - 1] || '' } };
}
