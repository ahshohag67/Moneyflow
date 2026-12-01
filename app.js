/* MoneyFlow — app start, routing, and button handling */

const ROUTES = {
  home: renderHome, tx: renderHistory, ledger: renderLedger, more: renderMore,
  accounts: renderAccounts, budget: renderBudget, goals: renderGoals, recurring: renderRecurring,
  calendar: renderCalendar, reports: renderReports, categories: renderCategories, settings: renderSettings
};
const NAV_OF = { home: 'home', tx: 'tx', ledger: 'ledger', person: 'ledger' }; // everything else → "more"

function currentRoute() {
  const [name, id] = (location.hash.slice(1) || 'home').split('/');
  return { name: ROUTES[name] || name === 'person' || name === 'account' ? name : 'home', id };
}

/* ---------- render ---------- */

function render() {
  const { name, id } = currentRoute();
  const main = $('#main');
  let html;
  if (name === 'person') html = renderPerson(id);
  else if (name === 'account') html = renderAccount(id);
  else html = ROUTES[name]();
  main.innerHTML = html;
  const nav = NAV_OF[name] || 'more';
  $$('.bottom-nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === nav));
  renderChrome();
}

/** Header + bottom nav text (changes with language). */
function renderChrome() {
  $('#tagline').textContent = t('tagline');
  $('#langBtn span').textContent = LANG === 'bn' ? 'বাং' : 'EN';
  $('#themeBtn').innerHTML = effectiveTheme() === 'dark' ? ICON.sun : ICON.moon;
  $$('.bottom-nav [data-label]').forEach(el => { el.textContent = t(el.dataset.label); });
  $('#fab').setAttribute('aria-label', t('new_tx'));
}

function effectiveTheme() {
  const th = db.settings.theme;
  if (th === 'dark' || th === 'light') return th;
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function applyTheme() {
  document.documentElement.dataset.theme = effectiveTheme();
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = effectiveTheme() === 'dark' ? '#1c1f1b' : '#f3efe4';
}

/* ---------- one click handler for the whole app ---------- */

document.addEventListener('click', e => {
  const el = e.target.closest('button, a, label');
  if (!el || el.closest('.sheet')) return;
  const d = el.dataset;
  const { name, id } = currentRoute();

  if (d.tx) {
    const tx = byId(db.transactions, d.tx);
    if (tx) tx.type === 'adjust' ? openAdjustDetail(tx) : openTxForm(tx);
    return;
  }
  if (d.driveSync) { driveSyncTap(); return; }
  if (d.debt) { const de = byId(db.debts, d.debt); if (de) openDebtForm(de); return; }
  if (d.period) { ui.period = d.period; render(); return; }
  if (d.ftype) { ui.filters.type = d.ftype; render(); return; }
  if (d.rmode) { ui.reportMode = d.rmode; render(); return; }
  if (d.rref) { ui.reportRef = d.rref; render(); return; }
  if (d.bmonth) { ui.budgetMonth = d.bmonth; render(); return; }
  if (d.cmonth) { ui.calMonth = d.cmonth; ui.calDay = null; render(); return; }
  if (d.day) { ui.calDay = d.day; render(); return; }
  if ('limit' in d) { openLimitForm(d.limit || null); return; }
  if (d.debtType) { openDebtForm(null, id); setTimeout(() => { const r = $(`.sheet input[name="type"][value="${d.debtType}"]`); if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); } }, 0); return; }
  if (d.goalAdd) { openGoalMoneyForm(byId(db.goals, d.goalAdd), false); return; }
  if (d.goalWd) { openGoalMoneyForm(byId(db.goals, d.goalWd), true); return; }
  if (d.goalEdit) { openGoalForm(byId(db.goals, d.goalEdit)); return; }
  if (d.goalEntryDel) {
    const [gid, eid] = d.goalEntryDel.split(':');
    const g = byId(db.goals, gid);
    if (g && confirm(t('confirm_delete'))) { g.entries = g.entries.filter(x => x.id !== eid); afterChange(t('deleted')); }
    return;
  }
  if (d.recEdit) { openRecurringForm(byId(db.recurring, d.recEdit)); return; }
  if (d.recPause) { const r = byId(db.recurring, d.recPause); r.paused = !r.paused; if (!r.paused && r.end && r.next > r.end) r.end = ''; const n = runAutoRecurring(); afterChange(); if (n) toast(num(n, 0) + ' ' + t('auto_added')); return; }
  if (d.recRecord) { const r = byId(db.recurring, d.recRecord); recordRecurring(r); advanceRecurring(r); afterChange(t('saved')); return; }
  if (d.recSkip) { const r = byId(db.recurring, d.recSkip); advanceRecurring(r); afterChange(); return; }
  if (d.catAdd) { openCategoryForm(null, d.catAdd); return; }
  if (d.catEdit) { openCategoryForm(byId(db.categories, d.catEdit)); return; }
  if (d.catFilter) { Object.assign(ui.filters, { category: d.catFilter, type: 'all', range: 'all', q: '' }); location.hash = '#tx'; return; }

  switch (d.action) {
    case 'debt': openDebtForm(); return;
    case 'person': openPersonForm(); return;
    case 'edit-person': openPersonForm(getPerson(id)); return;
    case 'add-account': openAccountForm(); return;
    case 'edit-account': openAccountForm(getAccount(id)); return;
    case 'adjust': openAdjustForm(getAccount(id)); return;
    case 'statement': printStatement(id); return;
    case 'add-goal': openGoalForm(); return;
    case 'add-recurring': openRecurringForm(); return;
  }

  switch (el.id) {
    case 'fab':
      if (name === 'ledger' || name === 'person') openDebtForm(null, name === 'person' ? id : null);
      else if (name === 'accounts') openAccountForm();
      else if (name === 'goals') openGoalForm();
      else if (name === 'recurring') openRecurringForm();
      else openTxForm(null, name === 'account' && id ? { accountId: id } : (name === 'calendar' && ui.calDay ? { date: ui.calDay } : null));
      return;
    case 'toggleHide': db.settings.hideBalance = !db.settings.hideBalance; afterChange(); return;
    case 'langBtn': db.settings.lang = LANG === 'bn' ? 'en' : 'bn'; setLang(db.settings.lang); afterChange(); return;
    case 'themeBtn': db.settings.theme = effectiveTheme() === 'dark' ? 'light' : 'dark'; applyTheme(); afterChange(); return;
    case 'clearFilters': ui.filters = { q: '', type: 'all', account: '', category: '', range: 'all', sort: 'newest' }; render(); return;
    case 'doBackup': downloadBackup(); return;
    case 'doCsv': exportCsv(); return;
    case 'doStatement': printStatement(null); return;
    case 'doReset': if (confirm(t('reset_confirm'))) { const keep = db.settings; db = freshDb(); db.settings = Object.assign(db.settings, { lang: keep.lang, theme: keep.theme, googleClientId: keep.googleClientId }); afterChange(t('deleted')); location.hash = '#home'; } return;
    case 'pinBtn': db.settings.pin ? (db.settings.pin = null, afterChange(t('saved'))) : openPinSetup(); return;
    case 'driveIn': driveConnect(); return;
    case 'driveNow': driveSyncTap(); return;
    case 'driveRestore': openDriveBackups(); return;
    case 'driveOut': if (confirm(t('drive_logout') + '?')) driveDisconnect(); return;
    case 'saveClientId': db.settings.googleClientId = ($('#clientId').value || '').trim(); afterChange(t('saved')); preloadGis(); return;
    case 'installBtn': window.deferredInstall.prompt(); window.deferredInstall = null; return;
  }

  // settings segmented buttons
  const seg = el.closest('[data-setting]');
  if (seg && d.value !== undefined) {
    const key = seg.dataset.setting;
    db.settings[key] = key === 'weekStart' ? Number(d.value) : d.value;
    if (key === 'lang') setLang(d.value);
    if (key === 'theme') applyTheme();
    afterChange();
  }
});

/* history filters: update the list only, so the search box keeps focus */
document.addEventListener('input', e => {
  if (e.target.id === 'q') { ui.filters.q = e.target.value; $('#txList').innerHTML = historyList(); }
});
document.addEventListener('change', e => {
  const map = { fRange: 'range', fAccount: 'account', fCategory: 'category', fSort: 'sort' };
  if (map[e.target.id]) { ui.filters[map[e.target.id]] = e.target.value; render(); return; }
  if (e.target.id === 'hideBal') { db.settings.hideBalance = e.target.checked; afterChange(); }
  if (e.target.id === 'currency') { db.settings.currency = e.target.value.trim() || '৳'; afterChange(t('saved')); }
  if (e.target.id === 'restoreFile' && e.target.files[0]) restoreBackup(e.target.files[0]);
});

/* ---------- backup / export ---------- */

function downloadFile(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function downloadBackup() {
  db.settings.lastBackup = Date.now();
  saveDb();
  const data = Object.assign({ app: 'MoneyFlow', exportedAt: new Date().toISOString() }, db);
  downloadFile(`moneyflow-backup-${todayIso()}.json`, JSON.stringify(data, null, 2), 'application/json');
  render();
}

/** Put backup data (new or old MoneyFlow format) in place, keeping this phone's Google settings. */
function applyRestoredData(data) {
  let next;
  if (data && data.version === 2 && Array.isArray(data.transactions)) next = JSON.parse(JSON.stringify(data));
  else if (data && Array.isArray(data.transactions) && Array.isArray(data.accounts)) next = convertOldData(data); // old MoneyFlow backup
  else throw new Error('format');
  delete next.app; delete next.exportedAt;
  const keep = { googleClientId: db.settings.googleClientId, drive: db.settings.drive };
  replaceDb(next);
  Object.assign(db.settings, keep);
  saveDb();
  setLang(db.settings.lang); applyTheme();
}

async function restoreBackup(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!data || !Array.isArray(data.transactions)) throw new Error('format');
    if (!confirm(t('restore_confirm'))) return;
    applyRestoredData(data);
    render();
    toast(t('restored'));
  } catch (err) {
    toast(t('bad_file'));
  } finally {
    const inp = $('#restoreFile'); if (inp) inp.value = '';
  }
}

function exportCsv() {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const head = ['Date', 'Type', 'Amount', 'Fee', 'Title', 'Category', 'Account', 'To account', 'Note'];
  const rows = sortedTx(db.transactions).map(x => [x.date, x.type, x.amount, x.fee || '', x.title, x.categoryId ? catName(getCategory(x.categoryId)) : '', getAccount(x.accountId)?.name, x.toAccountId ? getAccount(x.toAccountId)?.name : '', x.note]);
  const ledger = db.debts.map(d => [d.date, 'ledger:' + d.type, d.amount, '', getPerson(d.personId)?.name, '', d.accountId ? getAccount(d.accountId)?.name : '', '', d.note]);
  const csv = '﻿' + [head].concat(rows, ledger).map(r => r.map(q).join(',')).join('\n'); // BOM so Excel shows Bangla
  downloadFile(`moneyflow-${todayIso()}.csv`, csv, 'text/csv;charset=utf-8');
}

/** Monthly statement (or one account's statement) → print dialog, where "Save as PDF" works. */
function printStatement(accountId) {
  const range = periodRange('month');
  const acc = accountId ? getAccount(accountId) : null;
  const tot = totals(range);
  let rowsHtml;
  if (acc) {
    const moves = accountMovements().filter(m => m.accountId === acc.id).sort((a, b) => a.date.localeCompare(b.date));
    let run = Number(acc.opening) || 0;
    rowsHtml = moves.map(m => { run += m.amount; return `<tr><td>${m.date}</td><td>${m.debt ? esc(t(m.ref.type) + ' · ' + (getPerson(m.ref.personId)?.name || '')) : esc(txTitle(m.ref))}</td><td class="r">${money(m.amount, { sign: true })}</td><td class="r">${money(run)}</td></tr>`; }).join('');
    rowsHtml = `<tr><th>${t('date')}</th><th>${t('title')}</th><th class="r">${t('amount')}</th><th class="r">${t('total_balance')}</th></tr>` + rowsHtml;
  } else {
    const list = db.transactions.filter(x => inRange(x.date, range)).sort((a, b) => a.date.localeCompare(b.date));
    rowsHtml = `<tr><th>${t('date')}</th><th>${t('title')}</th><th>${t('category')}</th><th>${t('account')}</th><th class="r">${t('amount')}</th></tr>` +
      list.map(x => `<tr><td>${x.date}</td><td>${esc(txTitle(x))}</td><td>${x.categoryId ? esc(catName(getCategory(x.categoryId))) : t(x.type)}</td><td>${esc(getAccount(x.accountId)?.name || '')}${x.toAccountId ? ' → ' + esc(getAccount(x.toAccountId)?.name || '') : ''}</td><td class="r">${x.type === 'income' ? '+' : x.type === 'expense' ? '−' : ''}${money(x.amount)}</td></tr>`).join('');
  }
  const html = `<div class="print-sheet">
    <h1>MoneyFlow — ${acc ? esc(acc.name) + ' · ' : ''}${t('statement')}</h1>
    <p>${fmtMonth(monthKey(range[0]))} · ${t('income')}: ${money(tot.income)} · ${t('expense')}: ${money(tot.expense)} · ${t('net')}: ${money(tot.net, { sign: true })}</p>
    <table>${rowsHtml}</table></div>`;
  let area = $('#printArea');
  if (!area) { area = document.createElement('div'); area.id = 'printArea'; document.body.appendChild(area); }
  area.innerHTML = html;
  window.print();
}

/* ---------- PIN lock ---------- */

async function hashPin(pin) {
  const text = 'moneyflow:' + pin;
  if (window.crypto && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return 'sha256:' + Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 5381; for (const ch of text) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0; // fallback when opened as a local file
  return 'djb2:' + h.toString(16);
}

function openPinSetup() {
  const body = openSheet(t('set_pin'), `
    <form class="form" id="pinForm"><div class="field"><label>${t('new_pin')}</label><input name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required autofocus class="pin-input"></div>
    <div class="form-actions"><button class="btn primary">${t('save')}</button></div></form>`);
  $('#pinForm', body).addEventListener('submit', async e => {
    e.preventDefault();
    db.settings.pin = await hashPin(e.target.pin.value);
    closeSheet(); afterChange(t('pin_set'));
  });
}

function showLock() {
  return new Promise(resolve => {
    const el = document.createElement('div');
    el.className = 'lock';
    el.innerHTML = `<div class="lock-box">${ICON.leaf}<h1>MoneyFlow</h1><p>${t('enter_pin')}</p>
      <input inputmode="numeric" maxlength="4" class="pin-input" autofocus aria-label="${t('enter_pin')}"><small class="lock-err"></small></div>`;
    document.body.appendChild(el);
    const inp = $('input', el);
    setTimeout(() => inp.focus(), 50);
    inp.addEventListener('input', async () => {
      if (inp.value.length < 4) return;
      if (await hashPin(inp.value) === db.settings.pin) { el.remove(); resolve(); }
      else { $('.lock-err', el).textContent = t('wrong_pin'); inp.value = ''; el.classList.add('shake'); setTimeout(() => el.classList.remove('shake'), 400); }
    });
  });
}

/* ---------- start ---------- */

async function start() {
  const migrated = await migrateFromOldApp();
  setLang(db.settings.lang);
  applyTheme();
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { applyTheme(); renderChrome(); });
  $('#brandIcon').innerHTML = ICON.leaf;
  $('#langBtn').insertAdjacentHTML('afterbegin', ICON.globe);
  $$('.bottom-nav [data-icon]').forEach(el => { el.innerHTML = ICON[el.dataset.icon]; });
  $('#fab').innerHTML = ICON.plus;
  preloadGis();
  if (db.settings.pin) await showLock();
  const added = runAutoRecurring();
  window.addEventListener('hashchange', () => { closeSheet(true); render(); window.scrollTo(0, 0); });
  render();
  if (migrated) toast(t('migrated'));
  else if (added) toast(num(added, 0) + ' ' + t('auto_added'));
}

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.deferredInstall = e; });

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

start();
