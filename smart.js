/* MoneyFlow — smart features that run on the phone (no AI service, no internet, nothing leaves the device)
 *  - suggestCategory: picks a category (and account) from what you typed
 *  - unusualExpense: notices an expense much bigger than usual for its category
 *  - forecastMonthEnd: estimates your balance at the end of this month
 *  - habitInsights: extra lines for the Reports page
 */

// Words that point to a category. English, Banglish and Bangla. Lower-case.
const CATEGORY_WORDS = {
  food: ['food', 'lunch', 'dinner', 'breakfast', 'nasta', 'nashta', 'khabar', 'khana', 'biryani', 'tea', 'cha', 'coffee', 'snack', 'restaurant', 'hotel', 'pizza', 'burger', 'fuchka', 'bazar', 'bazaar', 'grocery', 'rice', 'chal', 'dal', 'fish', 'mach', 'mangsho', 'chicken', 'egg', 'dim', 'milk', 'dudh', 'foodpanda', 'খাবার', 'নাস্তা', 'দুপুর', 'রাতের', 'চা', 'বাজার', 'চাল', 'মাছ', 'মাংস', 'বিরিয়ানি'],
  transport: ['rickshaw', 'riksha', 'bus', 'cng', 'uber', 'pathao', 'obhai', 'taxi', 'train', 'metro', 'launch', 'fare', 'bhara', 'vara', 'fuel', 'petrol', 'octane', 'bike', 'ticket', 'রিকশা', 'বাস', 'ভাড়া', 'সিএনজি', 'ট্রেন', 'মেট্রো', 'তেল'],
  education: ['book', 'boi', 'exam', 'fee', 'course', 'coaching', 'pen', 'khata', 'photocopy', 'print', 'admission', 'form', 'বই', 'পরীক্ষা', 'কোচিং', 'খাতা', 'ফটোকপি'],
  shopping: ['shirt', 'pant', 'dress', 'shoe', 'juta', 'cloth', 'kapor', 'daraz', 'shop', 'market', 'jama', 'জামা', 'জুতা', 'কাপড়', 'শপিং'],
  mobile: ['recharge', 'flexi', 'mb', 'internet', 'wifi', 'data', 'gp', 'grameenphone', 'robi', 'airtel', 'banglalink', 'teletalk', 'broadband', 'রিচার্জ', 'ইন্টারনেট', 'এমবি'],
  bills: ['electric', 'current', 'bidyut', 'gas', 'water', 'pani', 'bill', 'desco', 'dpdc', 'বিদ্যুৎ', 'গ্যাস', 'পানি', 'বিল'],
  health: ['medicine', 'oshudh', 'osudh', 'doctor', 'daktar', 'hospital', 'clinic', 'pharmacy', 'test', 'ওষুধ', 'ডাক্তার', 'হাসপাতাল'],
  personal: ['haircut', 'salon', 'chul', 'soap', 'shampoo', 'cream', 'চুল', 'সাবান'],
  entertainment: ['movie', 'cinema', 'concert', 'party', 'outing', 'ঘোরা', 'সিনেমা'],
  gaming: ['game', 'pubg', 'freefire', 'free fire', 'uc', 'diamond', 'steam', 'গেম'],
  rent: ['rent', 'hostel', 'mess', 'house', 'basa', 'bari bhara', 'seat', 'বাসা', 'হোস্টেল', 'মেস'],
  family: ['ammu', 'abbu', 'family', 'bhai', 'apu', 'বাড়ি', 'আম্মু', 'আব্বু', 'পরিবার'],
  travel: ['tour', 'trip', 'travel', 'cox', 'sylhet', 'resort', 'ভ্রমণ', 'ট্যুর'],
  subscriptions: ['netflix', 'spotify', 'youtube', 'premium', 'subscription', 'chatgpt', 'claude', 'icloud', 'google one'],
  festival: ['eid', 'puja', 'qurbani', 'salami', 'iftar', 'ঈদ', 'ইফতার', 'সালামি', 'পূজা'],
  fees: ['charge', 'cash out', 'cashout', 'fee', 'চার্জ'],
  salary: ['salary', 'beton', 'বেতন', 'payroll'],
  freelancing: ['fiverr', 'upwork', 'freelance', 'client', 'payoneer'],
  business: ['sale', 'business', 'profit', 'বিক্রি', 'ব্যবসা'],
  tuition: ['tuition', 'tution', 'student', 'টিউশনি', 'টিউশন'],
  allowance: ['pocket', 'allowance', 'hatkhoroch', 'হাতখরচ'],
  gift: ['gift', 'salami', 'উপহার'],
  refund: ['refund', 'return', 'ফেরত']
};

/** Suggest a category (and maybe account) for a title. Returns null if unsure. */
function suggestCategory(title, type) {
  const q = String(title || '').trim().toLowerCase();
  if (q.length < 2 || type === 'transfer') return null;
  const okCat = id => { const c = getCategory(id); return c && !c.archived && c.kind === type; };

  // 1) what you chose before for the same (or similar) title
  const past = db.transactions.filter(x => x.type === type && x.title && okCat(x.categoryId));
  let matches = past.filter(x => x.title.trim().toLowerCase() === q);
  if (!matches.length && q.length >= 3) matches = past.filter(x => { const s = x.title.trim().toLowerCase(); return s.startsWith(q) || q.startsWith(s); });
  if (matches.length) {
    const count = {};
    matches.forEach(x => { count[x.categoryId] = (count[x.categoryId] || 0) + 1; });
    const categoryId = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
    const last = sortedTx(matches.filter(x => x.categoryId === categoryId))[0];
    const acc = getAccount(last.accountId);
    return { categoryId, accountId: acc && !acc.archived ? acc.id : null, source: 'history' };
  }

  // 2) keyword list
  for (const [categoryId, words] of Object.entries(CATEGORY_WORDS)) {
    if (!okCat(categoryId)) continue;
    if (words.some(w => (w.length <= 3 ? new RegExp('(^|[^a-z])' + w + '([^a-z]|$)').test(q) : q.includes(w)))) return { categoryId, accountId: null, source: 'keyword' };
  }
  // 3) custom categories by name
  const custom = db.categories.find(c => c.kind === type && !c.archived && !c.builtin && q.includes(String(c.name).toLowerCase()));
  return custom ? { categoryId: custom.id, accountId: null, source: 'keyword' } : null;
}

/** Recent distinct titles, for the autocomplete list. */
function titleSuggestions(type) {
  const seen = new Set();
  const out = [];
  for (const x of sortedTx(db.transactions)) {
    if (x.type !== type || !x.title) continue;
    const k = x.title.trim().toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k); out.push(x.title.trim());
    if (out.length >= 60) break;
  }
  return out;
}

function median(nums) {
  const s = nums.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** If an expense is far above the usual for its category, returns how many times bigger (e.g. 4). */
function unusualExpense(tx) {
  if (tx.type !== 'expense') return 0;
  const past = db.transactions.filter(x => x.type === 'expense' && x.categoryId === tx.categoryId && x.id !== tx.id).map(x => Number(x.amount));
  if (past.length < 5) return 0;
  const med = median(past);
  if (med <= 0) return 0;
  const ratio = tx.amount / med;
  return ratio >= 3 && tx.amount - med >= 500 ? Math.round(ratio) : 0;
}

/** Estimate end-of-month balance: today's balance − expected spending + scheduled recurring. */
function forecastMonthEnd() {
  const today = todayIso();
  const [start, end] = periodRange('month');
  const daysIn = parseIso(end).getDate();
  const elapsed = parseIso(today).getDate();
  const left = daysIn - elapsed;
  // day-to-day spending pace (recurring items are added separately below)
  const variable = l => !(l.tx && l.tx.recurringId);
  const thisMonth = expenseLines([start, today]).filter(variable);
  const prevStart = monthKey(addDays(start, -1)) + '-01';
  const lastMonth = expenseLines([prevStart, addDays(start, -1)]).filter(variable);
  const prevDays = parseIso(addDays(start, -1)).getDate();
  let pace;
  if (elapsed >= 7 || !lastMonth.length) pace = sum(thisMonth) / elapsed;
  else pace = sum(lastMonth) / prevDays;
  if (!thisMonth.length && !lastMonth.length) return null;
  // recurring items still to come this month
  let recurringNet = 0;
  db.recurring.filter(r => !r.paused).forEach(r => {
    let d = r.next, guard = 0;
    while (d <= end && guard++ < 62) {
      if (d > today && (!r.end || d <= r.end)) recurringNet += r.type === 'income' ? r.amount : -r.amount;
      d = nextRecurringDate(r, d);
    }
  });
  const spend = Math.round(pace * left);
  const balance = balanceGroups().shown - spend + recurringNet;
  return { balance, spend, recurringNet, left, enough: elapsed >= 7 && thisMonth.length >= 3 };   // too little data in the first week → no guess
}

/** Extra insight lines for a month (Reports). */
function habitInsights(range) {
  const out = [];
  const lines = expenseLines(range);
  if (lines.length >= 5) {
    const byDow = [0, 0, 0, 0, 0, 0, 0];
    lines.forEach(l => { byDow[parseIso(l.date).getDay()] += l.amount; });
    const top = byDow.indexOf(Math.max(...byDow));
    out.push(t('ins_weekday', { d: t('days_full').split(',')[top] }));
  }
  // category that grew the most vs the month before
  const prevEnd = addDays(range[0], -1);
  const prevRange = [monthKey(prevEnd) + '-01', prevEnd];
  const prev = {}; spendingByCategory(prevRange).forEach(r => { prev[r.id] = r.amount; });
  const grew = spendingByCategory(range)
    .filter(r => prev[r.id] > 0 && r.amount - prev[r.id] >= 500 && r.amount / prev[r.id] >= 1.3)
    .sort((a, b) => (b.amount - prev[b.id]) - (a.amount - prev[a.id]))[0];
  if (grew) out.push(t('ins_grew', { c: (grew.cat?.icon || '') + ' ' + catName(grew.cat), p: num(Math.round((grew.amount / prev[grew.id] - 1) * 100), 0) }));
  const unusual = db.transactions.filter(x => inRange(x.date, range) && unusualExpense(x));
  if (unusual.length) out.push(t('ins_unusual', { n: num(unusual.length, 0) }));
  return out;
}
