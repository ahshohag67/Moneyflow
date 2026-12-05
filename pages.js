/* MoneyFlow — page screens. Each renderX() returns HTML for #main. */

const ui = {
  period: 'month',
  filters: { q: '', type: 'all', account: '', category: '', range: 'all', sort: 'newest' },
  pageKey: {}, pageLimit: {}, reportMode: 'month', reportRef: null, budgetMonth: null, calMonth: null, calDay: null
};

/* ---------- shared pieces ---------- */

function pageHead(title, eyebrow, backTo, action) {
  return `<div class="page-head">
    ${backTo ? `<a class="icon-btn back" href="#${esc(backTo)}" aria-label="back">${ICON.back}</a>` : ''}
    <h1>${esc(title)}</h1>
    ${action || (eyebrow ? `<span class="eyebrow">${esc(eyebrow)}</span>` : '')}
  </div>`;
}

function emptyState(text, hint) {
  return `<div class="empty">${ICON.leaf}<p>${esc(text)}</p>${hint ? `<small>${esc(hint)}</small>` : ''}</div>`;
}

function txTitle(tx) {
  if (tx.title) return tx.title;
  if (tx.type === 'transfer') return t('transfer');
  if (tx.type === 'adjust') return t('adjust');
  return catName(getCategory(tx.categoryId));
}

function txRow(tx) {
  const acc = getAccount(tx.accountId);
  let icon, sub, amt, cls;
  if (tx.type === 'transfer') {
    icon = '⇄';
    sub = `${esc(acc?.name || '?')} → ${esc(getAccount(tx.toAccountId)?.name || '?')}` + (tx.fee ? ` · ${t('fee').split(' ')[0]} ${money(tx.fee)}` : '');
    amt = money(tx.amount); cls = 'neutral';
  } else if (tx.type === 'adjust') {
    icon = '⚖'; sub = esc(acc?.name || ''); amt = money(tx.amount, { sign: true }); cls = 'neutral';
  } else {
    const c = getCategory(tx.categoryId);
    icon = c?.icon || '•';
    sub = (tx.title ? esc(catName(c)) + ' · ' : '') + esc(acc?.name || '');
    amt = (tx.type === 'income' ? '+' : '−') + money(tx.amount);
    cls = tx.type;
  }
  return `<button class="row tx-row" data-tx="${esc(tx.id)}">
    <span class="bubble">${icon}</span>
    <span class="row-main"><b>${esc(txTitle(tx))}</b><small>${sub}${tx.recurringId ? ' · ↻' : ''}</small></span>
    <span class="row-end"><b class="amt ${cls}">${amt}</b><small>${fmtDate(tx.date)}</small></span>
  </button>`;
}

function sortedTx(list) {
  return list.slice().sort((a, b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || '') || b.created - a.created);
}

function periodPills(current, attr) {
  return `<div class="pills" role="tablist">${['today', 'week', 'month', 'year', 'all'].map(p =>
    `<button class="pill ${p === current ? 'on' : ''}" data-${attr}="${p}">${t(p === 'all' ? 'all_time' : p)}</button>`).join('')}</div>`;
}

function statusBadge(status) {
  return `<span class="badge st-${status}">${t('st_' + status)}</span>`;
}

/* ---------- home ---------- */

function attentionItems() {
  const items = [];
  dueRecurring().forEach(r => items.push(`
    <div class="attn"><span class="bubble">${ICON.repeat}</span>
      <span class="row-main"><b>${esc(r.title)}</b><small>${t('due_now')} · ${fmtDate(r.next)} · <span class="amt ${r.type}">${money(r.amount)}</span></small></span>
      <span class="attn-actions"><button class="btn tiny ghost" data-rec-skip="${esc(r.id)}">${t('skip')}</button><button class="btn tiny primary" data-rec-record="${esc(r.id)}">${t('record_now')}</button></span>
    </div>`));
  db.people.forEach(p => {
    const s = personSummary(p.id);
    const entry = s.due && s.entries.find(e => e.due === s.due && e.remind !== undefined && e.remind !== '');
    const days = entry && [0, 1, 3, 7].includes(Number(entry.remind)) ? Number(entry.remind) : 7;           // "remind me N days before" (default 7)
    if (s.due && s.due <= addDays(todayIso(), days)) items.push(`
      <a class="attn" href="#person/${esc(p.id)}"><span class="bubble">${ICON.people}</span>
        <span class="row-main"><b>${esc(p.name)}</b><small>${s.net > 0 ? t('they_owe') : t('i_owe')} ${money(Math.abs(s.net))} · ${t('due_on')} ${fmtDate(s.due)}</small></span>
        ${statusBadge(s.status === 'overdue' ? 'overdue' : 'unpaid')}</a>`);
  });
  const b = budgetStatus();
  if (b.overall && b.overall.pct >= 80) items.push(`<a class="attn" href="#budget"><span class="bubble">${ICON.pie}</span><span class="row-main"><b>${t('overall_limit')}</b><small>${b.overall.pct >= 100 ? t('budget_over') : t('budget_alert', { p: num(b.overall.pct, 0) })}</small></span></a>`);
  b.items.filter(i => i.pct >= 80 && i.cat).slice(0, 3).forEach(i => items.push(`<a class="attn" href="#budget"><span class="bubble">${i.cat.icon}</span><span class="row-main"><b>${esc(catName(i.cat))}</b><small>${i.pct >= 100 ? t('budget_over') : t('budget_alert', { p: num(i.pct, 0) })} · ${money(i.spent)} / ${money(i.limit)}</small></span></a>`));
  const last = db.settings.lastBackup;
  if (db.transactions.length > 10 && (!last || Date.now() - last > 30 * 864e5)) items.push(`<a class="attn" href="#settings"><span class="bubble">${ICON.download}</span><span class="row-main"><b>${t('backup_reminder')}</b><small>${t('backup')}</small></span></a>`);
  return items;
}

/** Small budget summary for Home. Only shown when a budget exists; tap opens the Budget page (also in More). */
function budgetHomeCard() {
  const st = budgetStatus();
  if (!st.overall && !st.items.length) return '';
  const top = st.items[0];
  return `<a class="card budget-home" href="#budget">
    <div class="row-between"><small>${t('budget')} · ${fmtMonth(monthKey(todayIso()))}</small>${st.overall ? `<b class="${st.overall.pct >= 100 ? 'neg' : ''}">${num(st.overall.pct, 0)}%</b>` : ''}</div>
    ${st.overall ? progress(st.overall.pct) + `<small class="muted">${money(st.spent)} / ${money(st.overall.limit)} · ${st.overall.limit >= st.spent ? t('left') + ' ' + money(st.overall.limit - st.spent) : t('over') + ' ' + money(st.spent - st.overall.limit)}</small>` : ''}
    ${top && top.cat ? `<small class="muted">${top.cat.icon} ${esc(catName(top.cat))}: ${num(top.pct, 0)}% · ${money(top.spent)} / ${money(top.limit)}</small>` : ''}
  </a>`;
}

function renderHome() {
  const g = balanceGroups();
  const range = periodRange(ui.period);
  const tot = totals(range);
  const led = ledgerTotals();
  const hour = new Date().getHours();
  const hello = hour < 12 ? t('hello_morning') : hour < 17 ? t('hello_day') : t('hello_evening');
  const cats = spendingByCategory(range);
  const recent = sortedTx(db.transactions).slice(0, 6);
  const attn = attentionItems();
  const fc = forecastMonthEnd();
  const hide = placeHidden('home');
  const groups = [['cash', g.home.cash], ['bank', g.home.bank], ['mobile', g.home.mobile], ['grp_other', g.home.other]].filter(([k, v]) => v !== 0 || k === 'cash');

  return `
  <div class="page-head home-head"><h1>${hello}</h1><span class="eyebrow">${dayName(new Date().getDay())}, ${num(new Date().getDate(), 0)} ${monthName(new Date().getMonth())}</span></div>

  <section class="card balance-card">
    <div class="card-label">${t('total_balance')}<button class="eye-pill" id="toggleHide" aria-label="${t('hide_balance')}">${hide ? ICON.eyeOff : ICON.eye}<span>${hide ? t('show_short') : t('hide_short')}</span></button></div>
    <div class="big-num" ${hide ? '' : `data-count="${esc(g.shown)}"`}>${money(g.shown, { hide: true })}</div>
    <div class="mini-grid">${groups.map(([k, v]) => `<div><small>${t(k)}</small><b>${money(v, { hide: true })}</b></div>`).join('')}</div>
  </section>

  ${periodPills(ui.period, 'period')}

  <section class="duo">
    <div class="card stat income"><span class="stat-icon">${ICON.arrowDown}</span><small>${t('income')}</small><b>${money(tot.income)}</b></div>
    <div class="card stat expense"><span class="stat-icon">${ICON.arrowUp}</span><small>${t('expense')}</small><b>${money(tot.expense)}</b></div>
  </section>
  <div class="net-line"><span>${t('net')} <b class="${tot.net < 0 ? 'neg' : 'pos'}">${money(tot.net, { sign: true })}</b></span>${tot.rate !== null ? `<span>${t('savings_rate')} <b>${num(tot.rate, 0)}%</b></span>` : ''}<button class="link" data-action="explain" aria-label="${t('explain_title')}">ⓘ</button></div>
  ${fc && fc.left > 0 && fc.enough ? `<section class="card forecast"><span class="bubble">${ICON.leaf}</span><span class="row-main"><small>${t('forecast')}</small><b class="${fc.balance < 0 ? 'neg' : ''}">${money(fc.balance, { hide: true })}</b><small>${t('forecast_sub', { s: money(fc.spend), d: num(fc.left, 0) })}</small></span></section>` : ''}

  ${attn.length ? `<section class="block"><div class="block-head"><h2>${t('needs_attention')}</h2></div><div class="card list">${attn.join('')}</div></section>` : ''}

  ${budgetHomeCard()}

  <section class="block">
    <a class="card ledger-strip" href="#ledger">
      <div><small>${t('receivable')}</small><b class="pos">${money(led.receivable, { hide: true })}</b></div>
      <div><small>${t('payable')}</small><b class="neg">${money(led.payable, { hide: true })}</b></div>
      <div><small>${t('net_worth')}</small><b>${money(netWorth(), { hide: true })}</b></div>
    </a>
  </section>

  ${cats.length ? `<section class="block"><div class="block-head"><h2>${t('where_money_went')}</h2><a href="#reports" class="link">${t('reports')} →</a></div>
    <div class="card donut-card">${donut(cats.slice(0, 6).map(c => ({ value: c.amount, color: c.cat?.color || '#888' })), shortMoney(tot.expense), t('expense'))}
      <ul class="legend">${cats.slice(0, 5).map(c => `<li><i style="background:${c.cat?.color || '#888'}"></i><span>${c.cat?.icon || ''} ${esc(catName(c.cat))}</span><b>${num(Math.round(c.amount / tot.expense * 100), 0)}%</b></li>`).join('')}</ul>
    </div></section>` : ''}

  <section class="block">
    <div class="block-head"><h2>${t('recent')}</h2>${recent.length ? `<a href="#tx" class="link">${t('see_all')} →</a>` : ''}</div>
    ${recent.length ? `<div class="card list">${recent.map(txRow).join('')}</div>` : emptyState(t('nothing_yet'), t('first_tx_hint'))}
  </section>`;
}

/* ---------- history ---------- */

function filteredTx() {
  const f = ui.filters;
  const q = f.q.trim().toLowerCase();
  let range = null;
  if (f.range === 'month') range = periodRange('month');
  if (f.range === 'last') { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); range = periodRange('month', isoDate(d)); }
  if (f.range === 'year') range = periodRange('year');
  let list = db.transactions.filter(tx => {
    if (f.type !== 'all' && tx.type !== f.type) return false;
    if (f.account && tx.accountId !== f.account && tx.toAccountId !== f.account) return false;
    if (f.category && tx.categoryId !== f.category && !(f.category === 'fees' && tx.type === 'transfer' && Number(tx.fee) > 0)) return false; // transfer charges count as 'fees'
    if (range && !inRange(tx.date, range)) return false;
    if (q) {
      const hay = [tx.title, tx.note, catName(getCategory(tx.categoryId)), getAccount(tx.accountId)?.name, String(tx.amount)].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  if (f.sort === 'oldest') list.sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created);
  else if (f.sort === 'biggest') list.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  else list = sortedTx(list);
  return list;
}

const PAGE = 120;
/** Rows to show: starts at one page; "Show more" adds a page. Resets when the filter/account changes. */
function pageLimit(key, id) {
  if (ui.pageKey[key] !== id) { ui.pageKey[key] = id; ui.pageLimit[key] = PAGE; }
  return ui.pageLimit[key];
}
const moreButton = (key, shown, total) => shown >= total ? '' :
  `<button class="btn ghost more-btn" data-more="${esc(key)}">${t('show_more')} (${num(total - shown, 0)} ${t('remaining')})</button>`;

function historyList() {
  const list = filteredTx();
  if (!list.length) return emptyState(db.transactions.length ? t('no_match') : t('nothing_yet'), db.transactions.length ? '' : t('first_tx_hint'));
  const exp = list.reduce((s, x) => s + (x.type === 'expense' ? x.amount : 0) + (Number(x.fee) || 0), 0);
  const inc = list.reduce((s, x) => s + (x.type === 'income' ? x.amount : 0), 0);
  let html = `<div class="list-summary"><span>${num(list.length, 0)} ${t('results')}</span><span><b class="amt income">+${money(inc)}</b> · <b class="amt expense">−${money(exp)}</b></span></div>`;
  if (ui.filters.sort !== 'biggest') {
    // group by date
    const limit = pageLimit('history', JSON.stringify(ui.filters));
    let current = null;
    const groups = [];
    list.slice(0, limit).forEach(tx => { if (tx.date !== current) { current = tx.date; groups.push({ date: tx.date, items: [] }); } groups[groups.length - 1].items.push(tx); });
    html += groups.map(gr => {
      const dayExp = gr.items.reduce((s, x) => s + (x.type === 'expense' ? x.amount : 0) + (Number(x.fee) || 0), 0);
      return `<div class="day-head"><span>${fmtDate(gr.date, true)}</span>${dayExp ? `<span>−${money(dayExp)}</span>` : ''}</div><div class="card list">${gr.items.map(txRow).join('')}</div>`;
    }).join('') + moreButton('history', Math.min(limit, list.length), list.length);
  } else {
    const limit = pageLimit('history', JSON.stringify(ui.filters));
    html += `<div class="card list">${list.slice(0, limit).map(txRow).join('')}</div>` + moreButton('history', Math.min(limit, list.length), list.length);
  }
  return html;
}

function renderHistory() {
  const f = ui.filters;
  const activeFilters = f.q || f.type !== 'all' || f.account || f.category || f.range !== 'all' || f.sort !== 'newest';
  const cats = db.categories.filter(c => !c.archived || c.id === f.category);
  return `
  ${pageHead(t('nav_tx'), '', null, activeFilters ? `<button class="link" id="clearFilters">${t('clear_filters')}</button>` : '')}
  <div class="search">${ICON.search}<input id="q" type="search" placeholder="${t('search_ph')}" value="${esc(f.q)}"></div>
  <div class="pills">${['all', 'expense', 'income', 'transfer'].map(k => `<button class="pill ${f.type === k ? 'on' : ''}" data-ftype="${esc(k)}">${t(k)}</button>`).join('')}</div>
  <div class="filter-row">
    <select id="fRange" aria-label="${t('date')}">
      ${[['all', t('all_time')], ['month', t('month')], ['last', fmtMonth(monthKey(addDays(periodRange('month')[0], -1)))], ['year', t('year')]].map(([v, l]) => `<option value="${esc(v)}" ${f.range === v ? 'selected' : ''}>${l}</option>`).join('')}
    </select>
    <select id="fAccount" aria-label="${t('account')}"><option value="">${t('all_accounts')}</option>${db.accounts.map(a => `<option value="${esc(a.id)}" ${f.account === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
    <select id="fCategory" aria-label="${t('category')}"><option value="">${t('all_categories')}</option>${cats.map(c => `<option value="${esc(c.id)}" ${f.category === c.id ? 'selected' : ''}>${c.icon} ${esc(catName(c))}</option>`).join('')}</select>
    <select id="fSort" aria-label="sort">${['newest', 'oldest', 'biggest'].map(s => `<option value="${esc(s)}" ${f.sort === s ? 'selected' : ''}>${t(s)}</option>`).join('')}</select>
  </div>
  <div id="txList">${historyList()}</div>`;
}

/* ---------- ledger ---------- */

const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };
function renderLedger() {
  const led = ledgerTotals();
  const people = db.people.map(p => ({ p, s: personSummary(p.id) }))
    .sort((a, b) => (Math.abs(b.s.net) > 0) - (Math.abs(a.s.net) > 0) || PRIORITY_RANK[a.p.priority || 'normal'] - PRIORITY_RANK[b.p.priority || 'normal'] || Math.abs(b.s.net) - Math.abs(a.s.net) || a.p.name.localeCompare(b.p.name));
  return `
  ${pageHead(t('nav_ledger'), t('ledger_sub'))}
  <section class="card ledger-summary">
    <div><small>${t('receivable')}</small><b class="pos">${money(led.receivable)}</b><span>${t('they_owe')}</span></div>
    <div><small>${t('payable')}</small><b class="neg">${money(led.payable)}</b><span>${t('i_owe')}</span></div>
    <div class="wide"><small>${t('net_position')}</small><b class="${led.receivable - led.payable < 0 ? 'neg' : 'pos'}">${money(led.receivable - led.payable, { sign: true })}</b></div>
  </section>
  <div class="action-row">
    <button class="btn primary" data-action="debt-gave">${ICON.plus}${t('gave')}</button>
    <button class="btn primary" data-action="debt-took">${ICON.plus}${t('took')}</button>
  </div>
  <div class="action-row"><button class="btn tiny ghost" data-action="person">${t('add_person')}</button></div>
  ${people.length ? `<div class="card list">${people.map(({ p, s }) => `
    <button class="row" data-person="${esc(p.id)}">
      <span class="avatar">${esc(p.name.slice(0, 1).toUpperCase())}</span>
      <span class="row-main"><b>${p.priority === 'high' ? '⭐ ' : ''}${esc(p.name)}</b><small>${s.net === 0 ? t('settled') : (s.net > 0 ? t('they_owe') : t('i_owe'))}${s.due ? ' · ' + t('due_on') + ' ' + fmtDate(s.due) : ''}</small></span>
      <span class="row-end"><b class="amt ${s.net > 0 ? 'pos' : s.net < 0 ? 'neg' : 'neutral'}">${money(Math.abs(s.net))}</b>${statusBadge(s.status)}</span>
    </button>`).join('')}</div>` : emptyState(t('nothing_yet'))}
  <p class="hint center">${t('ledger_rule')}</p>`;
}

/** Old #person/<id> links: show the ledger; the small person sheet is opened by render(). */
function renderPerson() { return renderLedger(); }

/* ---------- more ---------- */

function renderMore() {
  const g = balanceGroups();
  const m = periodRange('month');
  const tiles = [
    ['reports', ICON.chart, money(totals(m).expense) + ' · ' + t('month')],
    ['accounts', ICON.wallet, money(g.total, { hide: true })],
    ['budget', ICON.pie, db.budgets.overall ? num(budgetStatus().overall.pct, 0) + '%' : t('budget_sub')],
    ['goals', ICON.target, num(db.goals.length, 0)],
    ['recurring', ICON.repeat, num(db.recurring.filter(r => !r.paused).length, 0)],
    ['calendar', ICON.cal, fmtMonth(monthKey(todayIso()))],
    ['categories', ICON.tag, num(db.categories.filter(c => !c.archived).length, 0)],
    ['settings', ICON.gear, LANG === 'bn' ? 'বাংলা' : 'English']
  ];
  return `
  ${pageHead(t('nav_more'), t('tagline'))}
  <div class="tiles">${tiles.map(([k, icon, sub]) => `<a class="card tile" href="#${esc(k)}"><span class="tile-icon">${icon}</span><b>${t(k)}</b><small>${sub}</small></a>`).join('')}</div>
  <p class="hint center">${t('privacy_note')}</p>`;
}

/* ---------- accounts ---------- */

function renderAccounts() {
  const bal = balancesByAccount();
  const active = db.accounts.filter(a => !a.archived);
  const archived = db.accounts.filter(a => a.archived);
  const row = a => `<a class="row" href="#account/${esc(a.id)}">
      <span class="bubble" style="background:${a.color}22;color:${a.color}">${ACCOUNT_ICONS[a.type]}</span>
      <span class="row-main"><b>${esc(a.name)}</b><small>${t('t_' + a.type)}${a.hideHome ? ' · ' + t('hidden_home') : ''}</small></span>
      <span class="row-end"><b class="amt ${bal[a.id] < 0 ? 'neg' : ''}">${money(bal[a.id], { hide: true })}</b></span></a>`;
  return `
  ${pageHead(t('accounts'), '', 'more', `<button class="link" data-action="add-account">＋ ${t('add')}</button>`)}
  <section class="card balance-card slim"><div class="card-label">${t('total_balance')}</div><div class="big-num">${money(balanceGroups().total, { hide: true })}</div><small class="muted">${t('across_accounts')}</small></section>
  <div class="card list">${active.map(row).join('') || emptyState(t('nothing_yet'))}</div>
  ${archived.length ? `<details class="archived"><summary>${t('archived')} (${num(archived.length, 0)})</summary><div class="card list">${archived.map(row).join('')}</div></details>` : ''}`;
}

function renderAccount(id) {
  const a = getAccount(id);
  if (!a) return renderAccounts();
  const moves = accountMovements().filter(m => m.accountId === id).sort((x, y) => x.date.localeCompare(y.date) || (x.ref.created || 0) - (y.ref.created || 0));
  let running = Number(a.opening) || 0;
  const withRun = moves.map(m => { running += m.amount; return { m, running }; }).reverse();
  const month = periodRange('month');
  const mIn = moves.filter(m => inRange(m.date, month) && m.amount > 0).reduce((s, m) => s + m.amount, 0);
  const mOut = moves.filter(m => inRange(m.date, month) && m.amount < 0).reduce((s, m) => s - m.amount, 0);
  return `
  ${pageHead(a.name, '', 'accounts', `<button class="link" data-action="edit-account">${t('edit')}</button>`)}
  <section class="card balance-card slim" style="--accent-local:${a.color}">
    <div class="card-label">${ACCOUNT_ICONS[a.type]} ${t('t_' + a.type)}${a.archived ? ' · ' + t('archived') : ''}</div>
    <div class="big-num">${money(running, { hide: true })}</div>
    <div class="mini-grid"><div><small>${t('money_in')} · ${t('month')}</small><b class="pos">${money(mIn)}</b></div><div><small>${t('money_out')} · ${t('month')}</small><b class="neg">${money(mOut)}</b></div><div><small>${t('opening_balance')}</small><b>${money(a.opening)}</b></div></div>
    ${a.note ? `<p class="hint">${esc(a.note)}</p>` : ''}
  </section>
  <div class="action-row"><button class="btn ghost" data-action="adjust">${t('adjust_balance')}</button><button class="btn ghost" data-action="statement">${ICON.download}${t('print_statement')}</button></div>
  <div class="block-head"><h2>${t('statement')}</h2></div>
  ${withRun.length ? `<div class="card list">${withRun.slice(0, pageLimit('statement', id)).map(({ m, running }) => {
    const ref = m.ref;
    const title = m.debt ? `${t(ref.type)} · ${esc(getPerson(ref.personId)?.name || '')}` : esc(txTitle(ref));
    const attr = m.debt ? `data-debt="${esc(ref.id)}"` : `data-tx="${esc(ref.id)}"`;
    return `<button class="row" ${attr}><span class="row-main"><b>${title}</b><small>${fmtDate(m.date, true)}</small></span>
      <span class="row-end"><b class="amt ${m.amount < 0 ? 'expense' : 'income'}">${money(m.amount, { sign: true })}</b><small>${money(running)}</small></span></button>`;
  }).join('')}</div>${moreButton('statement', Math.min(pageLimit('statement', id), withRun.length), withRun.length)}` : emptyState(t('nothing_yet'))}`;
}

/* ---------- budget ---------- */

function renderBudget() {
  const month = ui.budgetMonth || monthKey(todayIso());
  const st = budgetStatus(month);
  const prevKey = monthKey(addDays(month + '-01', -1));
  const prev = budgetStatus(prevKey);
  const spentByCat = {}; spendingByCategory([month + '-01', month + '-31']).forEach(r => { spentByCat[r.id] = r.amount; });
  const prevByCat = {}; spendingByCategory([prevKey + '-01', prevKey + '-31']).forEach(r => { prevByCat[r.id] = r.amount; });
  const cats = activeCategories('expense').map(c => ({ c, limit: db.budgets.categories[c.id] || 0, spent: spentByCat[c.id] || 0 }))
    .sort((a, b) => (b.limit > 0) - (a.limit > 0) || b.spent - a.spent);
  const change = prev.spent > 0 ? Math.round((st.spent - prev.spent) / prev.spent * 100) : null;
  const nextKey = monthKey(addDays(month + '-28', 5));
  return `
  ${pageHead(t('budget'), t('budget_sub'), 'more')}
  <div class="month-nav"><button class="icon-btn" data-bmonth="${esc(prevKey)}">${ICON.back}</button><b>${fmtMonth(month)}</b><button class="icon-btn" data-bmonth="${esc(nextKey)}">${ICON.chevron}</button></div>
  <button class="card budget-overall" data-limit="">
    <div class="row-between"><span><small>${t('overall_limit')}</small><b class="big-num sm">${money(st.spent)}</b></span>
      <span class="right"><small>${st.overall ? (st.overall.limit >= st.spent ? t('left') : t('over')) : t('no_limit')}</small><b>${st.overall ? money(Math.abs(st.overall.limit - st.spent)) : t('set_limit')}</b></span></div>
    ${st.overall ? progress(st.overall.pct) + `<small class="muted">${num(st.overall.pct, 0)}% · ${money(st.overall.limit)}</small>` : ''}
    ${change !== null ? `<small class="muted">${t('vs_last_month')}: <b class="${change > 0 ? 'neg' : 'pos'}">${change > 0 ? '+' : ''}${num(change, 0)}%</b></small>` : ''}
  </button>
  <div class="block-head"><h2>${t('category_limits')}</h2></div>
  <div class="card list">${cats.map(({ c, limit, spent }) => {
    const pct = limit ? Math.round(spent / limit * 100) : 0;
    const p = prevByCat[c.id] || 0;
    return `<button class="row budget-row" data-limit="${esc(c.id)}">
      <span class="bubble">${c.icon}</span>
      <span class="row-main"><b>${esc(catName(c))}</b>${limit ? progress(pct, c.color) : ''}<small>${money(spent)}${limit ? ' / ' + money(limit) : ' · ' + t('set_limit')}${p ? ' · ' + t('vs_last_month').split(' ')[0] + ' ' + money(p) : ''}</small></span>
      <span class="row-end">${limit ? `<b class="amt ${pct >= 100 ? 'neg' : ''}">${num(pct, 0)}%</b>` : ''}</span></button>`;
  }).join('')}</div>`;
}

/* ---------- goals ---------- */

function renderGoals() {
  return `
  ${pageHead(t('goals'), '', 'more', `<button class="link" data-action="add-goal">＋ ${t('add')}</button>`)}
  ${db.goals.length ? db.goals.map(g => {
    const saved = goalSaved(g);
    const pct = g.target ? Math.round(saved / g.target * 100) : 0;
    let perMonth = '';
    if (g.deadline && saved < g.target) {
      const months = Math.max(1, (parseIso(g.deadline).getFullYear() - new Date().getFullYear()) * 12 + parseIso(g.deadline).getMonth() - new Date().getMonth() + 1);
      perMonth = `<small class="muted">${t('per_month_needed')}: <b>${money(Math.ceil((g.target - saved) / months))}</b> · ${fmtDate(g.deadline, true)}</small>`;
    }
    return `<section class="card goal">
      <div class="row-between"><b class="goal-name">${esc(g.name)}</b><button class="link" data-goal-edit="${esc(g.id)}">${t('edit')}</button></div>
      <div class="row-between"><span class="big-num sm">${money(saved)}</span><span class="muted">/ ${money(g.target)}</span></div>
      ${progress(pct, g.color)}
      <div class="row-between"><small>${pct >= 100 ? '🎉 ' + t('goal_done') : num(pct, 0) + '%'}</small>${perMonth}</div>
      <div class="action-row"><button class="btn tiny primary" data-goal-add="${esc(g.id)}">＋ ${t('add_money')}</button><button class="btn tiny ghost" data-goal-wd="${esc(g.id)}">${t('withdraw')}</button></div>
      ${g.entries.length ? `<details><summary>${t('entries')} (${num(g.entries.length, 0)})</summary><ul class="mini-list">${g.entries.slice().reverse().map(e => `<li><span>${fmtDate(e.date, true)}${e.note ? ' · ' + esc(e.note) : ''}</span><b class="${e.amount < 0 ? 'neg' : 'pos'}">${money(e.amount, { sign: true })}</b><button class="icon-btn tiny" data-goal-entry-del="${esc(g.id)}:${esc(e.id)}" aria-label="${t('delete')}">${ICON.x}</button></li>`).join('')}</ul></details>` : ''}
    </section>`;
  }).join('') : emptyState(t('nothing_yet'), t('goal_hint'))}`;
}

/* ---------- recurring ---------- */

function renderRecurring() {
  const list = db.recurring.slice().sort((a, b) => (a.paused - b.paused) || a.next.localeCompare(b.next));
  return `
  ${pageHead(t('recurring'), '', 'more', `<button class="link" data-action="add-recurring">＋ ${t('add')}</button>`)}
  <p class="hint">${t('recurring_ex')}</p>
  ${list.length ? `<div class="card list">${list.map(r => {
    const c = getCategory(r.categoryId);
    return `<div class="row ${r.paused ? 'dim' : ''}">
      <button class="row-btn" data-rec-edit="${esc(r.id)}"><span class="bubble">${c?.icon || '↻'}</span>
      <span class="row-main"><b>${esc(r.title)}</b><small>${t(r.freq)} · ${r.paused ? t('paused') : t('next_due') + ' ' + fmtDate(r.next)}${r.auto ? ' · ' + t('auto_record') : ''}</small></span></button>
      <span class="row-end"><b class="amt ${r.type}">${r.type === 'income' ? '+' : '−'}${money(r.amount)}</b><button class="btn tiny ghost" data-rec-pause="${esc(r.id)}">${r.paused ? t('resume') : t('pause')}</button></span>
    </div>`;
  }).join('')}</div>` : emptyState(t('nothing_yet'), t('auto_hint'))}`;
}

/* ---------- calendar ---------- */

function renderCalendar() {
  const month = ui.calMonth || monthKey(todayIso());
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const daysIn = new Date(y, m, 0).getDate();
  const startDow = db.settings.weekStart;
  const lead = (first.getDay() - startDow + 7) % 7;
  const range = [month + '-01', month + '-31'];
  const dayExp = {}, dayInc = {}, marks = {};
  expenseLines(range).forEach(l => { dayExp[l.date] = (dayExp[l.date] || 0) + l.amount; });
  incomeLines(range).forEach(l => { dayInc[l.date] = (dayInc[l.date] || 0) + l.amount; });
  // upcoming recurring dates in this month
  db.recurring.filter(r => !r.paused).forEach(r => {
    let d = r.next, guard = 0;
    while (d <= range[1] && guard++ < 40) { if (d >= range[0] && (!r.end || d <= r.end)) (marks[d] = marks[d] || []).push({ kind: 'rec', r }); d = nextRecurringDate(r, d); }
  });
  db.people.forEach(p => { const s = personSummary(p.id); if (s.due && monthKey(s.due) === month) (marks[s.due] = marks[s.due] || []).push({ kind: 'debt', p, s }); });

  const sel = ui.calDay && monthKey(ui.calDay) === month ? ui.calDay : (monthKey(todayIso()) === month ? todayIso() : null);
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<span class="cal-cell blank"></span>';
  for (let d = 1; d <= daysIn; d++) {
    const iso = month + '-' + pad(d);
    cells += `<button class="cal-cell ${iso === todayIso() ? 'today' : ''} ${iso === sel ? 'sel' : ''}" data-day="${esc(iso)}">
      <span class="cal-d">${num(d, 0)}</span>
      ${dayExp[iso] ? `<span class="cal-amt">${shortMoney(dayExp[iso])}</span>` : ''}
      <span class="cal-dots">${dayInc[iso] ? '<i class="inc"></i>' : ''}${marks[iso] ? '<i class="due"></i>' : ''}</span>
    </button>`;
  }
  const heads = Array.from({ length: 7 }, (_, i) => `<span class="cal-h">${dayName((startDow + i) % 7)}</span>`).join('');
  const prevKey = monthKey(addDays(month + '-01', -1));
  const nextKey = monthKey(addDays(month + '-28', 5));
  let dayPanel = `<p class="hint center">${t('cal_hint')}</p>`;
  if (sel) {
    const txs = sortedTx(db.transactions.filter(x => x.date === sel));
    const mk = marks[sel] || [];
    dayPanel = `<div class="day-head"><span>${fmtDate(sel, true)}</span><span>${dayExp[sel] ? '−' + money(dayExp[sel]) : ''}</span></div>
      ${mk.length ? `<div class="card list">${mk.map(x => x.kind === 'rec'
        ? `<button class="row" data-rec-edit="${esc(x.r.id)}"><span class="bubble">${ICON.repeat}</span><span class="row-main"><b>${esc(x.r.title)}</b><small>${t('upcoming')} · ${t(x.r.freq)}</small></span><b class="amt ${x.r.type}">${money(x.r.amount)}</b></button>`
        : `<a class="row" href="#person/${esc(x.p.id)}"><span class="bubble">${ICON.people}</span><span class="row-main"><b>${esc(x.p.name)}</b><small>${t('due_on')} · ${x.s.net > 0 ? t('they_owe') : t('i_owe')}</small></span><b class="amt">${money(Math.abs(x.s.net))}</b></a>`).join('')}</div>` : ''}
      ${txs.length ? `<div class="card list">${txs.map(txRow).join('')}</div>` : (mk.length ? '' : emptyState(t('nothing_yet')))}`;
  }
  return `
  ${pageHead(t('calendar'), '', 'more')}
  <div class="month-nav"><button class="icon-btn" data-cmonth="${esc(prevKey)}">${ICON.back}</button><b>${fmtMonth(month)}</b><button class="icon-btn" data-cmonth="${esc(nextKey)}">${ICON.chevron}</button></div>
  <div class="card cal"><div class="cal-grid">${heads}${cells}</div></div>
  ${dayPanel}`;
}

/* ---------- reports ---------- */

function renderReports() {
  const mode = ui.reportMode;
  const ref = ui.reportRef || todayIso();
  const d = parseIso(ref);
  let range, label, prevRef = '', nextRef = '', prevRange;
  if (mode === 'custom') {
    const f = ui.reportFrom || addDays(todayIso(), -29), to = ui.reportTo || todayIso();
    range = f <= to ? [f, to] : [to, f];
    label = fmtDate(range[0], true) + ' – ' + fmtDate(range[1], true);
    const n = Math.round((parseIso(range[1]) - parseIso(range[0])) / 864e5) + 1;
    prevRange = [addDays(range[0], -n), addDays(range[0], -1)];                 // the same number of days just before
  } else if (mode === 'week') {
    range = periodRange('week', ref);
    label = fmtDate(range[0]) + ' – ' + fmtDate(range[1]);
    prevRef = addDays(range[0], -1); nextRef = addDays(range[1], 1); prevRange = periodRange('week', prevRef);
  } else if (mode === 'year') {
    range = periodRange('year', ref);
    label = new Intl.NumberFormat(numLocale(), { useGrouping: false }).format(d.getFullYear());
    prevRef = (d.getFullYear() - 1) + '-06-15'; nextRef = (d.getFullYear() + 1) + '-06-15'; prevRange = periodRange('year', prevRef);
  } else {
    range = periodRange('month', ref);
    label = fmtMonth(monthKey(ref));
    prevRef = addDays(range[0], -1); nextRef = addDays(range[1], 1); prevRange = periodRange('month', prevRef);
  }
  const tot = totals(range);
  const cats = spendingByCategory(range);
  const exp = expenseLines(range);
  const prevTot = totals(prevRange);
  const spanDays = Math.round((parseIso(range[1]) - parseIso(range[0])) / 864e5) + 1;

  // trend: 7 days (week), each day (custom, up to 31 days), 12 months (year), or the last 6 months
  const rows = [];
  if (mode === 'year') {
    for (let i = 0; i < 12; i++) { const k = d.getFullYear() + '-' + pad(i + 1); const tt = totals([k + '-01', k + '-31']); rows.push({ label: monthName(i), a: tt.income, b: tt.expense }); }
  } else if (mode === 'week' || (mode === 'custom' && spanDays <= 31)) {
    for (let i = 0; i < spanDays; i++) { const day = addDays(range[0], i); const tt = totals([day, day]); rows.push({ label: spanDays <= 7 ? dayName(parseIso(day).getDay()) : String(parseIso(day).getDate()), a: tt.income, b: tt.expense }); }
  } else if (mode === 'month') {
    for (let i = 5; i >= 0; i--) { const dd = new Date(d.getFullYear(), d.getMonth() - i, 1); const k = monthKey(isoDate(dd)); const tt = totals([k + '-01', k + '-31']); rows.push({ label: monthName(dd.getMonth()), a: tt.income, b: tt.expense }); }
  }

  // this period vs the one before, category by category (top 6)
  const prevCats = {}; spendingByCategory(prevRange).forEach(r => { prevCats[r.id] = r.amount; });
  const nowCats = {}; cats.forEach(r => { nowCats[r.id] = r.amount; });
  const compare = [...new Set([...Object.keys(nowCats), ...Object.keys(prevCats)])]
    .map(id => ({ id, cat: getCategory(id), now: nowCats[id] || 0, was: prevCats[id] || 0 }))
    .filter(x => x.cat).sort((a, b) => Math.max(b.now, b.was) - Math.max(a.now, a.was)).slice(0, 6);

  // stats
  const today = todayIso();
  const isCurrent = inRange(today, range);
  const daysElapsed = isCurrent ? Math.round((parseIso(today) - parseIso(range[0])) / 864e5) + 1 : spanDays;
  const avgDaily = tot.expense / Math.max(daysElapsed, 1);
  const biggest = exp.slice().sort((a, b) => b.amount - a.amount)[0];
  const count = db.transactions.filter(x => inRange(x.date, range)).length;

  const insights = [];
  if (prevTot.expense > 0 && tot.expense > 0) {
    const ch = Math.round((tot.expense - prevTot.expense) / prevTot.expense * 100);
    if (ch !== 0 && mode === 'month') insights.push(ch > 0 ? t('ins_more', { p: num(ch, 0) }) : t('ins_less', { p: num(-ch, 0) }));
  }
  if (isCurrent && mode === 'month' && tot.expense > 0) {
    const days = Math.round((parseIso(range[1]) - parseIso(range[0])) / 864e5) + 1;
    insights.push(t('ins_predict', { a: money(Math.round(avgDaily * days)) }));
  }
  if (cats[0] && tot.expense) insights.push(t('ins_top', { c: (cats[0].cat?.icon || '') + ' ' + catName(cats[0].cat), p: num(Math.round(cats[0].amount / tot.expense * 100), 0) }));
  if (tot.rate !== null) insights.push(tot.rate >= 0 ? t('ins_rate', { p: num(tot.rate, 0) }) : t('ins_negative'));
  if (mode === 'month') insights.push(...habitInsights(range));

  const bal = balancesByAccount();
  return `
  ${pageHead(t('reports'), '', 'more')}
  <div class="seg small" id="repMode">${['week', 'month', 'year', 'custom'].map(k => `<button data-rmode="${esc(k)}" class="${mode === k ? 'on' : ''}">${t('period_' + k)}</button>`).join('')}</div>
  ${mode === 'custom'
    ? `<div class="field-row rep-range"><div class="field"><label>${t('date_from')}</label><input type="date" id="repFrom" value="${esc(range[0])}"></div><div class="field"><label>${t('date_to')}</label><input type="date" id="repTo" value="${esc(range[1])}"></div></div>`
    : `<div class="month-nav"><button class="icon-btn" data-rref="${esc(prevRef)}">${ICON.back}</button><b>${label}</b><button class="icon-btn" data-rref="${esc(nextRef)}">${ICON.chevron}</button></div>`}
  <section class="duo">
    <div class="card stat income"><small>${t('income')}</small><b>${money(tot.income)}</b></div>
    <div class="card stat expense"><small>${t('expense')}</small><b>${money(tot.expense)}</b></div>
  </section>
  <div class="net-line"><span>${t('net')} <b class="${tot.net < 0 ? 'neg' : 'pos'}">${money(tot.net, { sign: true })}</b></span>${tot.rate !== null ? `<span>${t('savings_rate')} <b>${num(tot.rate, 0)}%</b></span>` : ''}<button class="link" data-action="explain" aria-label="${t('explain_title')}">ⓘ</button></div>

  ${insights.length ? `<section class="block"><div class="block-head"><h2>${t('insights')}</h2></div><div class="card insights">${insights.map(i => `<p>${ICON.leaf}<span>${esc(i)}</span></p>`).join('')}</div></section>` : ''}

  ${rows.length ? `<section class="block"><div class="block-head"><h2>${t('trend')}</h2><span class="legend-inline"><i class="inc"></i>${t('income')} <i class="exp"></i>${t('expense')}</span></div>
    <div class="card">${barChart(rows)}</div></section>` : ''}

  <section class="block"><div class="block-head"><h2>${t('by_category')}</h2></div>
    ${cats.length ? `<div class="card donut-card">${donut(cats.slice(0, 8).map(c => ({ value: c.amount, color: c.cat?.color || '#888' })), shortMoney(tot.expense), t('expense'))}</div>
    <div class="card list">${cats.map(c => `<button class="row" data-cat-filter="${esc(c.id)}"><span class="bubble">${c.cat?.icon || ''}</span><span class="row-main"><b>${esc(catName(c.cat))}</b>${progress(Math.round(c.amount / tot.expense * 100), c.cat?.color)}</span><span class="row-end"><b class="amt">${money(c.amount)}</b><small>${num(Math.round(c.amount / tot.expense * 100), 0)}%</small></span></button>`).join('')}</div>` : emptyState(t('nothing_yet'))}
  </section>

  ${compare.length ? `<section class="block"><div class="block-head"><h2>${t('cmp_title')}</h2><small class="muted">${t('cmp_sub')}</small></div>
    <div class="card list">${compare.map(x => { const ch = x.was > 0 ? Math.round((x.now - x.was) / x.was * 100) : null; return `<div class="row"><span class="bubble">${x.cat.icon}</span><span class="row-main"><b>${esc(catName(x.cat))}</b><small>${t('cmp_was')} ${money(x.was)}</small></span><span class="row-end"><b class="amt">${money(x.now)}</b><small class="${ch === null ? '' : ch > 0 ? 'neg' : 'pos'}">${ch === null ? t('cmp_new') : (ch > 0 ? '+' : '') + num(ch, 0) + '%'}</small></span></div>`; }).join('')}</div></section>` : ''}

  <section class="block"><div class="stat-grid">
    <div class="card"><small>${t('avg_daily')}</small><b>${money(Math.round(avgDaily))}</b></div>
    <div class="card"><small>${t('tx_count')}</small><b>${num(count, 0)}</b></div>
    <div class="card"><small>${t('biggest_tx')}</small><b>${biggest ? money(biggest.amount) : '—'}</b>${biggest ? `<small class="muted">${esc(txTitle(biggest.tx))}</small>` : ''}</div>
    <div class="card"><small>${t('top_category')}</small><b>${cats[0] ? (cats[0].cat?.icon || '') + ' ' + esc(catName(cats[0].cat)) : '—'}</b></div>
  </div></section>

  <section class="block"><div class="block-head"><h2>${t('account_balances')}</h2></div>
    <div class="card list">${activeAccounts().map(a => `<a class="row" href="#account/${esc(a.id)}"><span class="bubble">${ACCOUNT_ICONS[a.type]}</span><span class="row-main"><b>${esc(a.name)}</b></span><b class="amt">${money(bal[a.id], { hide: true })}</b></a>`).join('')}
    <div class="row total-row"><span class="row-main"><b>${t('net_worth')}</b></span><b class="amt">${money(netWorth(), { hide: true })}</b></div></div>
  </section>
  ${reportAccountFlow(range)}
  ${reportBalanceHistory()}`;
}

/** Per account, for the chosen period: money in, money out (transfers count as out of one and in to the other). */
function reportAccountFlow(range) {
  const moves = accountMovements().filter(m => m.date >= range[0] && m.date <= range[1]);
  const rows = activeAccounts().map(a => {
    let inn = 0, out = 0; moves.forEach(m => { if (m.accountId === a.id) { if (m.amount >= 0) inn += m.amount; else out -= m.amount; } });
    return { a, inn: r2(inn), out: r2(out) };
  }).filter(x => x.inn || x.out);
  if (!rows.length) return '';
  return `<section class="block"><div class="block-head"><h2>${t('rep_by_account')}</h2><small class="muted">${t('rep_in_out')}</small></div>
    <div class="card list">${rows.map(x => `<a class="row" href="#account/${esc(x.a.id)}"><span class="bubble">${ACCOUNT_ICONS[x.a.type]}</span><span class="row-main"><b>${esc(x.a.name)}</b><small>${t('rep_in')} ${money(x.inn)} · ${t('rep_out')} ${money(x.out)}</small></span><b class="amt ${x.inn - x.out >= 0 ? 'income' : 'expense'}">${money(r2(x.inn - x.out), { sign: true })}</b></a>`).join('')}</div></section>`;
}

/** Total of all accounts at the end of each of the last 6 months (the current month shows today). */
function reportBalanceHistory() {
  if (!db.accounts.length) return '';
  const moves = accountMovements(), opening = db.accounts.reduce((s, a) => s + (Number(a.opening) || 0), 0);
  const today = todayIso(), now = parseIso(today), rows = [];
  for (let i = 5; i >= 0; i--) {
    const dd = new Date(now.getFullYear(), now.getMonth() - i, 1), k = monthKey(isoDate(dd));
    const end = i === 0 ? today : isoDate(new Date(dd.getFullYear(), dd.getMonth() + 1, 0));
    const bal = r2(opening + moves.filter(m => m.date <= end).reduce((s, m) => s + m.amount, 0));
    rows.push({ k, bal });
  }
  return `<section class="block"><div class="block-head"><h2>${t('rep_history')}</h2><small class="muted">${t('rep_history_sub')}</small></div>
    <div class="card list">${rows.reverse().map((x, i, arr) => { const prev = arr[i + 1]; const ch = prev ? r2(x.bal - prev.bal) : null; return `<div class="row"><span class="row-main"><b>${fmtMonth(x.k)}</b></span><span class="row-end"><b class="amt">${money(x.bal)}</b>${ch === null ? '' : `<small class="${ch >= 0 ? 'pos' : 'neg'}">${money(ch, { sign: true })}</small>`}</span></div>`; }).join('')}</div></section>`;
}

/* ---------- categories ---------- */

function suggestedCats(kind) {
  const have = new Set(); db.categories.forEach(c => { have.add(nameKey(c.name)); have.add(nameKey(c.nameBn)); });
  const left = (kind === 'expense' ? SUGGESTED_EXPENSE : SUGGESTED_INCOME).map((x, i) => [x, i]).filter(([x]) => !have.has(nameKey(x[1])) && !have.has(nameKey(x[2])));
  if (!left.length) return '';
  return `<div class="suggest-row"><small class="muted">${t('suggested')}</small><div class="chips wrap">${left.map(([x, i]) => `<button class="chip" data-cat-suggest="${kind}:${i}">${x[3]} ${esc(LANG === 'bn' ? x[2] : x[1])}</button>`).join('')}</div></div>`;
}

function renderCategories() {
  const section = kind => {
    const list = db.categories.filter(c => c.kind === kind).sort((a, b) => a.archived - b.archived);
    return `<div class="block-head"><h2>${t(kind === 'expense' ? 'expense_cats' : 'income_cats')}</h2><button class="link" data-cat-add="${esc(kind)}">＋ ${t('add')}</button></div>
      <div class="card cat-grid">${list.map(c => `<button class="cat-item ${c.archived ? 'dim' : ''}" data-cat-edit="${esc(c.id)}"><span class="bubble" style="background:${c.color}26">${c.icon}</span><span>${esc(catName(c))}</span></button>`).join('')}</div>
      ${suggestedCats(kind)}`;
  };
  return `${pageHead(t('categories'), '', 'more')}${section('expense')}${section('income')}`;
}

/* ---------- settings ---------- */

function renderSettings() {
  const s = db.settings;
  const seg = (name, opts) => `<div class="seg small" data-setting="${esc(name)}">${opts.map(([v, l]) => `<button data-value="${esc(v)}" class="${String(s[name]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  return `
  ${pageHead(t('settings'), '', 'more')}
  <div class="card settings">
    <div class="set-row"><span>${ICON.globe}${t('language')}</span>${seg('lang', [['bn', 'বাংলা'], ['en', 'English']])}</div>
    <div class="set-row col"><span>${ICON.sun}${t('theme')}</span><div class="theme-grid" data-setting="theme">${[['system', null]].concat(Object.keys(THEMES).map(k => [k, THEMES[k]])).map(([k, th]) => `<button data-value="${esc(k)}" class="${s.theme === k ? 'on' : ''}"><i class="sw" style="background:${th ? th.bg : 'linear-gradient(135deg,#f6f1e7 50%,#1c1f1b 50%)'};--sw-ac:${th ? th.ac : '#a8ba98'}"></i>${esc(t('th_' + k))}</button>`).join('')}</div></div>
    <div class="set-row"><span>${t('motion')}</span>${seg('motion', [['on', t('on')], ['off', t('off')]])}</div>
    <div class="set-row"><span>${t('sound')}</span><span data-setting="sound" class="seg small">${[[false, t('off')], [true, t('on')]].map(([v, l]) => `<button data-value="${v}" class="${s.sound === v ? 'on' : ''}">${l}</button>`).join('')}</span></div>
    ${s.sound ? `<div class="set-row"><span>${t('volume')}</span>${seg('volume', [['low', t('vol_low')], ['mid', t('vol_mid')], ['high', t('vol_high')]])}</div>` : ''}
    <div class="set-row"><span>৳ ${t('digits')}</span>${seg('digits', [['latin', t('digits_latin')], ['bn', t('digits_bn')]])}</div>
    <div class="set-row"><span>${ICON.cal}${t('week_start')}</span>${seg('weekStart', [[6, t('sat')], [0, t('sun')], [1, t('mon')]])}</div>
    <div class="set-row"><span>${t('currency')}</span><span class="cur-pick"><select id="currencySel" aria-label="${t('currency')}">${CURRENCIES.map(c => `<option value="${esc(c)}" ${s.currency === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="__custom" ${CURRENCIES.includes(s.currency) ? '' : 'selected'}>${t('cur_custom')}</option></select><input id="currency" value="${esc(s.currency)}" maxlength="4" class="short-input" ${CURRENCIES.includes(s.currency) ? 'hidden' : ''} aria-label="${t('cur_custom')}"></span></div>
    <div class="set-row col"><span>${ICON.eyeOff}${t('hide_balance')}</span><div class="plain-list">${HIDE_PLACES.map(k => `<label class="set-row switch-row"><span>${t('hide_' + k)}</span><input type="checkbox" data-hide-place="${k}" ${s.hide[k] ? 'checked' : ''}><i></i></label>`).join('')}<small class="muted">${t('hide_acc_note')}</small></div></div>
    <div class="set-row"><span>${ICON.lock}${t('app_lock')}</span><button class="btn tiny ghost" id="pinBtn">${s.pin ? t('remove_pin') : t('set_pin')}</button></div>
  </div>
  <div class="block-head"><h2>${t('data')}</h2><small class="muted">${t('last_backup')}: ${s.lastBackup ? fmtDate(isoDate(new Date(s.lastBackup)), true) : t('never')}</small></div>
  <div class="card list">
    <button class="row" id="doBackup"><span class="bubble">${ICON.download}</span><span class="row-main"><b>${t('backup')}</b></span></button>
    <label class="row" for="restoreFile"><span class="bubble">${ICON.upload}</span><span class="row-main"><b>${t('restore')}</b></span></label>
    <label class="row" for="importCsv"><span class="bubble">${ICON.upload}</span><span class="row-main"><b>${t('import_csv')}</b><small>${t('import_csv_sub')}</small></span></label>
    <button class="row" id="doCsv"><span class="bubble">${ICON.list}</span><span class="row-main"><b>${t('export_csv')}</b></span></button>
    <button class="row" id="doStatement"><span class="bubble">${ICON.chart}</span><span class="row-main"><b>${t('print_statement')}</b><small>${fmtMonth(monthKey(todayIso()))}</small></span></button>
    <button class="row danger" id="doReset"><span class="bubble">${ICON.trash}</span><span class="row-main"><b>${t('reset')}</b></span></button>
  </div>
  <input type="file" id="restoreFile" accept=".json,application/json" hidden>
  <input type="file" id="importCsv" accept=".csv,.sql,.db,.sqlite,text/csv,text/plain,application/octet-stream" hidden>
  <p class="hint center">${t('privacy_note')}<br>${t('about')}</p>
  ${window.deferredInstall ? `<div class="center"><button class="btn primary" id="installBtn">${t('install')}</button></div>` : ''}`;
}

