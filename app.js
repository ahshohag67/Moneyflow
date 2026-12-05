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

let lastRouteKey = '';
let enterTimer = 0;

/** Home total counts up once when the Home screen opens. The final text is always the exact value (never changed by the effect). */
function countUpBalance() {
  const el = $('#main [data-count]');
  if (!el || db.settings.motion === 'off' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const target = Number(el.dataset.count), final = el.textContent;
  if (!Number.isFinite(target) || target === 0) return;
  const t0 = performance.now(), dur = 650;
  const step = now => {
    if (!el.isConnected) return;
    const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
    if (p < 1) { el.textContent = money(Math.round(target * e)); requestAnimationFrame(step); } else el.textContent = final;
  };
  requestAnimationFrame(step);
}

/** Period chip row: scroll the chosen chip into view and fade the edge that still has more chips. */
function initPills(el) {
  const sync = () => { el.classList.toggle('at-start', el.scrollLeft <= 2); el.classList.toggle('at-end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 2); };
  el.addEventListener('scroll', sync, { passive: true });
  const on = $('.pill.on', el);
  if (on && on.offsetLeft + on.offsetWidth > el.clientWidth - 8) el.scrollLeft = on.offsetLeft + on.offsetWidth - el.clientWidth + 24;   // only if the chosen chip is out of sight
  sync();
}

function render() {
  const { name, id } = currentRoute();
  const main = $('#main');
  let html;
  if (name === 'person') html = renderPerson(id);
  else if (name === 'account') html = renderAccount(id);
  else html = ROUTES[name]();
  const keepY = window.scrollY;                       // same screen redrawn after a tap: stay exactly where you were
  main.innerHTML = html;
  const routeKey = name + '/' + (id || '');
  if (routeKey !== lastRouteKey) {                    // fade-in only on a new screen, not after every tap
    lastRouteKey = routeKey; main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter'); countUpBalance();
    clearTimeout(enterTimer); enterTimer = setTimeout(() => main.classList.remove('enter'), 1000);   // animation is over: later redraws must not replay it
  } else if (window.scrollY !== keepY) window.scrollTo(0, keepY);
  const nav = NAV_OF[name] || 'more';
  $$('.bottom-nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === nav));
  renderChrome();
  $$('.pills').forEach(initPills);
  if (name === 'person') { history.replaceState(null, '', '#ledger'); lastRouteKey = 'ledger/'; if (getPerson(id)) openPersonSheet(id); }
}

/** Bottom nav text (changes with language). */
function renderChrome() {
  $$('.bottom-nav [data-label]').forEach(el => { el.textContent = t(el.dataset.label); });
  $('#fab').setAttribute('aria-label', t('new_tx'));
}

function effectiveTheme() {
  const th = db.settings.theme;
  if (THEMES[th]) return th;
  return 'sepia';
}

function applyTheme() {
  const id = effectiveTheme();
  document.documentElement.dataset.theme = id;
  document.documentElement.dataset.motion = db.settings.motion === 'off' ? 'off' : 'on';
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = THEMES[id].bg;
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
  if (d.person) { openPersonSheet(d.person); return; }
  if (d.debt) { const de = byId(db.debts, d.debt); if (de) openDebtForm(de); return; }
  if (d.more) { ui.pageLimit[d.more] = (ui.pageLimit[d.more] || PAGE) + PAGE; render(); return; }
  if (d.period) { ui.period = d.period; render(); return; }
  if (d.ftype) { ui.filters.type = d.ftype; render(); return; }
  if (d.rmode) { ui.reportMode = d.rmode; render(); return; }
  if (d.rref) { ui.reportRef = d.rref; render(); return; }
  if (d.bmonth) { ui.budgetMonth = d.bmonth; render(); return; }
  if (d.cmonth) { ui.calMonth = d.cmonth; ui.calDay = null; render(); return; }
  if (d.day) { ui.calDay = d.day; render(); return; }
  if ('limit' in d) { openLimitForm(d.limit || null); return; }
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
  if (d.catSuggest) {
    const [k, i] = d.catSuggest.split(':'), x = (k === 'income' ? SUGGESTED_INCOME : SUGGESTED_EXPENSE)[Number(i)];
    if (x) { db.categories.push({ id: uid(), name: x[1], nameBn: x[2], icon: x[3], color: COLORS[db.categories.length % COLORS.length], kind: k === 'income' ? 'income' : 'expense', builtin: false, archived: false }); afterChange(t('saved')); }
    return;
  }
  if (d.catAdd) { openCategoryForm(null, d.catAdd); return; }
  if (d.catEdit) { openCategoryForm(byId(db.categories, d.catEdit)); return; }
  if (d.catFilter) { Object.assign(ui.filters, { category: d.catFilter, type: 'all', range: 'all', q: '' }); location.hash = '#tx'; return; }

  switch (d.action) {
    case 'debt': openDebtForm(); return;
    case 'debt-gave': openDebtForm(null, null, 'gave'); return;
    case 'debt-took': openDebtForm(null, null, 'took'); return;
    case 'explain': openExplain(); return;
    case 'person': openPersonForm(); return;
    case 'edit-person': openPersonForm(getPerson(id)); return;
    case 'add-account': openAccountForm(); return;
    case 'edit-account': openAccountForm(getAccount(id)); return;
    case 'adjust': openAdjustForm(getAccount(id)); return;
    case 'statement': printStatement(id); return;
    case 'add-goal': openGoalForm(); return;
    case 'add-recurring': openRecurringForm(); return;
    case 'add-tx': openTxForm(null, name === 'account' && id ? { accountId: id } : (name === 'calendar' && ui.calDay ? { date: ui.calDay } : null)); return;
    case 'start-set': { const acc = db.accounts.find(x => !x.archived && x.type === 'cash') || db.accounts.find(x => !x.archived); if (acc) openAccountForm(acc); return; }
    case 'start-skip': db.settings.startGuideDone = true; afterChange(); return;
  }

  switch (el.id) {
    case 'fab':
      if (name === 'ledger' || name === 'person') openDebtForm(null, name === 'person' ? id : null);
      else if (name === 'accounts') openAccountForm();
      else if (name === 'goals') openGoalForm();
      else if (name === 'recurring') openRecurringForm();
      else openTxForm(null, name === 'account' && id ? { accountId: id } : (name === 'calendar' && ui.calDay ? { date: ui.calDay } : null));
      return;
    case 'toggleHide': db.settings.hide.home = !db.settings.hide.home; afterChange(); return;
    case 'clearFilters': ui.filters = { q: '', type: 'all', account: '', category: '', range: 'all', sort: 'newest' }; render(); return;
    case 'doBackup': case 'saveErrBackup': downloadBackup(); return;
    case 'doCsv': exportCsv(); return;
    case 'doStatement': printStatement(null); return;
    case 'doReset': openResetFlow(); return;
    case 'pinBtn': db.settings.pin ? openPinRemove() : openPinSetup(); return;
    case 'installBtn': window.deferredInstall.prompt(); window.deferredInstall = null; return;
  }

  // settings segmented buttons
  const seg = el.closest('[data-setting]');
  if (seg && d.value !== undefined) {
    const key = seg.dataset.setting;
    db.settings[key] = key === 'weekStart' ? Number(d.value) : d.value;
    if (key === 'lang') setLang(d.value);
    if (key === 'theme' || key === 'motion') applyTheme();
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
  if (e.target.dataset && e.target.dataset.hidePlace) { db.settings.hide[e.target.dataset.hidePlace] = e.target.checked; afterChange(); }
  if (e.target.id === 'currencySel') {
    if (e.target.value === '__custom') { const i = $('#currency'); i.hidden = false; i.focus(); }
    else { db.settings.currency = e.target.value; afterChange(t('saved')); }
  }
  if (e.target.id === 'currency') { db.settings.currency = e.target.value.trim() || '৳'; afterChange(t('saved')); }
  if (e.target.id === 'repFrom') { ui.reportFrom = e.target.value || null; render(); }
  if (e.target.id === 'repTo') { ui.reportTo = e.target.value || null; render(); }
  if (e.target.id === 'restoreFile' && e.target.files[0]) restoreBackup(e.target.files[0]);
  if (e.target.id === 'importCsv' && e.target.files[0]) { importCsvFile(e.target.files[0]); e.target.value = ''; }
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
  // the PIN is not written into the file
  const data = Object.assign({ app: 'MoneyFlow', exportedAt: new Date().toISOString() }, db, { settings: Object.assign({}, db.settings, { pin: null }) });
  downloadFile(`moneyflow-backup-${todayIso()}.json`, JSON.stringify(data, null, 2), 'application/json');
  if (!saveFailed) { db.settings.lastBackup = Date.now(); saveDb(); }   // noted only after the download was started
  render();
}

/** Put an already-checked backup in place. Returns false (and changes nothing) if it could not be saved. */
function applyRestoredData(next) {
  const previous = db;
  next.settings.pin = previous.settings.pin;        // restoring never changes this phone's PIN
  db = next;
  if (!saveDb()) {                                  // could not write: go back to what we had
    db = previous; saveFailed = false; hideSaveError();
    return false;
  }
  setLang(db.settings.lang); applyTheme();
  return true;
}

function showRestoreProblem(text) {
  openSheet(t('restore_problem_title'), `<p>${esc(text)}</p><p class="hint">${esc(t('restore_untouched'))}</p>`);
}

function restoreProblemText(v) {
  if (v.reason === 'newer') return t('restore_newer');
  if (v.reason === 'invalid') {
    const p = v.problem;
    return t('restore_invalid', { w: t('v_' + p.kind) + ' #' + num(p.n, 0), f: p.field });
  }
  return t('bad_file');
}

async function restoreBackup(file) {
  try {
    let data;
    try { data = JSON.parse(await file.text()); } catch (e) { showRestoreProblem(t('bad_file')); return; }
    const v = validateBackup(data);
    if (!v.ok) { showRestoreProblem(restoreProblemText(v)); return; }
    const c = v.counts;
    const cur = { t: db.transactions.length, a: db.accounts.length };
    const msg = t('restore_preview', { a: num(c.accounts, 0), t: num(c.transactions, 0), p: num(c.people, 0), d: num(c.debts, 0), r: c.from ? fmtDate(c.from, true) + ' – ' + fmtDate(c.to, true) : '—', ca: num(cur.a, 0), ct: num(cur.t, 0) });
    if (!confirm(msg)) return;
    // safety copy of what is on the phone now, before anything is replaced
    if (db.transactions.length || db.debts.length) {
      const old = Object.assign({ app: 'MoneyFlow', exportedAt: new Date().toISOString() }, db, { settings: Object.assign({}, db.settings, { pin: null }) });
      downloadFile(`moneyflow-before-restore-${todayIso()}.json`, JSON.stringify(old, null, 2), 'application/json');
    }
    if (!applyRestoredData(v.db)) { toast(t('save_failed')); return; }
    render();
    toast(t('restored'));
  } catch (err) {
    showRestoreProblem(t('bad_file'));
  } finally {
    const inp = $('#restoreFile'); if (inp) inp.value = '';
  }
}

function exportCsv() {
  // A cell starting with = + - @ can run as a formula in Excel/Sheets: put a ' in front of text cells (numbers are left alone).
  const q = v => { let s = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const head = ['Date', 'Type', 'Amount', 'Fee', 'Title', 'Category', 'Account', 'To account', 'Note'];
  const rows = sortedTx(db.transactions).map(x => [x.date, x.type, x.amount, x.fee || '', x.title, x.categoryId ? catName(getCategory(x.categoryId)) : '', getAccount(x.accountId)?.name, x.toAccountId ? getAccount(x.toAccountId)?.name : '', x.note]);
  const ledger = db.debts.map(d => [d.date, 'ledger:' + d.type, d.amount, '', getPerson(d.personId)?.name, '', d.accountId ? getAccount(d.accountId)?.name : '', '', d.note]);
  const csv = '﻿' + [head].concat(rows, ledger).map(r => r.map(q).join(',')).join('\n'); // BOM so Excel shows Bangla
  downloadFile(`moneyflow-${todayIso()}.csv`, csv, 'text/csv;charset=utf-8');
}

/** Import from other places: read → detect format and columns → preview (what will be added / skipped) → confirm → add, with Undo.
 *  For a table (CSV) the person can fix which column is which; the preview updates at once. Nothing is added before the button. */
const IMPORT_FIELDS = ['date', 'amount', 'income', 'expense', 'type', 'title', 'category', 'account', 'note'];
function importCsvFile(file) {
  if (file.size > 20 * 1024 * 1024) { toast(t('imp_too_big')); return; }
  const reader = new FileReader();
  reader.onerror = () => toast(t('imp_unreadable'));
  reader.onload = () => {
    let plan, rows = null, override = {};
    try {
      const bytes = new Uint8Array(reader.result);
      if (looksLikeSqlite(bytes)) plan = planCashew(sqliteTables(bytes));
      else { rows = parseCsv(new TextDecoder('utf-8').decode(bytes)); plan = planImport(rows, override); }
    } catch (e) { console.error(e); toast(t('imp_unreadable')); return; }
    if (plan.problem && plan.problem !== 'columns') { openSheet(t('import_csv'), `<p>${esc(t(plan.problem === 'empty' ? 'imp_empty' : 'imp_not_cashew'))}</p>`); return; }
    const body = openSheet(t('import_csv'), '');
    const draw = () => {
      const total = plan.items.length + (plan.ledger ? plan.ledger.length : 0) + (plan.budget ? 1 : 0);
      const skipText = plan.skipped.length ? `<p class="hint">${esc(t('imp_skipped', { n: num(plan.skipped.length, 0), l: plan.skipped.slice(0, 5).map(s => s.line).join(', ') }))}</p>` : '';
      const mapping = rows ? `<details class="more-opts" ${plan.problem ? 'open' : ''}><summary>${esc(t('imp_columns_title'))}</summary>
        ${IMPORT_FIELDS.map(f => `<div class="field-row map-row"><label>${esc(t('imp_f_' + f))}</label><select data-map="${f}"><option value="-1">—</option>${plan.header.map((h, i) => `<option value="${i}" ${plan.col[f] === i ? 'selected' : ''}>${esc(String(h).slice(0, 30) || '#' + (i + 1))}</option>`).join('')}</select></div>`).join('')}</details>` : '';
      body.innerHTML = plan.problem
        ? `<p>${esc(t('imp_columns'))}</p>${mapping}`
        : `<p><b>${esc(t('imp_will_add', { n: num(total, 0) }))}</b></p>
      <ul class="plain-list">
        <li>${esc(t('imp_duplicates', { n: num(plan.duplicates, 0) }))}</li>
        ${plan.newAccounts.length ? `<li>${esc(t('imp_new_accounts', { x: plan.newAccounts.join(', ') }))}</li>` : ''}
        ${plan.ledger && plan.ledger.length ? `<li>${esc(t('imp_loans', { n: num(plan.ledger.length, 0) }))}</li>` : ''}
        ${(plan.people || []).map(p => `<li>${esc(p.name)}: ${p.net === 0 ? esc(t('settled')) : esc((p.net > 0 ? t('they_owe') : t('i_owe')) + ' ' + money(Math.abs(p.net)))}</li>`).join('')}
        ${plan.budget ? `<li>${esc(t('imp_budget', { x: plan.budget.overall > 0 ? money(plan.budget.overall) : '—', n: num(Object.keys(plan.budget.categories).length, 0) }))}</li>` : ''}
        ${plan.budgetKept ? `<li>${esc(t('imp_budget_kept'))}</li>` : ''}
        ${plan.newCategories.length ? `<li>${esc(t('imp_new_categories', { x: plan.newCategories.map(c => c.name).join(', ') }))}</li>` : ''}
      </ul>${skipText}${mapping}<p class="hint">${esc(t('imp_note'))}</p>
      <div class="form-actions"><button class="btn primary" id="impGo" ${total ? '' : 'disabled'}>${esc(t('imp_go'))}</button></div>`;
      $$('[data-map]', body).forEach(sel => sel.onchange = () => { override[sel.dataset.map] = Number(sel.value); plan = planImport(rows, override); draw(); const d = $('details', body); if (d) d.open = true; });
      const go = $('#impGo', body);
      if (go) go.onclick = () => {
        const before = JSON.stringify(db);
        const added = applyImport(plan);
        closeSheet();
        if (!saveDb()) { db = normalizeDb(JSON.parse(before)); render(); toast(t('save_failed')); return; }
        render();
        toast(t('imp_done', { n: num(added, 0) }), { label: t('undo'), run: () => { db = normalizeDb(JSON.parse(before)); afterChange(t('imp_undone')); } });
      };
    };
    draw();
  };
  reader.readAsArrayBuffer(file);
}

/** Delete all data: 3 steps so it can never happen by one slip. (1) offer a backup  (2) type DELETE  (3) final red button. */
function openResetFlow() {
  const body = openSheet(t('reset'), '');
  const step1 = () => {
    body.innerHTML = `<p><b>${esc(t('reset_s1'))}</b></p><p class="hint">${esc(t('reset_s1_hint'))}</p>
      <div class="form-actions"><button class="btn ghost" id="rsBackup">${ICON.download}${esc(t('backup'))}</button><button class="btn primary" id="rsNext">${esc(t('continue'))}</button></div>`;
    $('#rsBackup', body).onclick = () => { downloadBackup(); toast(t('reset_backup_started')); };
    $('#rsNext', body).onclick = step2;
  };
  const step2 = () => {
    body.innerHTML = `<p>${esc(t('reset_s2'))}</p><div class="field"><input id="rsWord" autocomplete="off" autocapitalize="characters" placeholder="DELETE" aria-label="DELETE"></div>
      <div class="form-actions"><button class="btn ghost" id="rsBack">${esc(t('back'))}</button><button class="btn primary" id="rsNext2" disabled>${esc(t('continue'))}</button></div>`;
    const inp = $('#rsWord', body), nx = $('#rsNext2', body);
    inp.addEventListener('input', () => { nx.disabled = inp.value.trim() !== 'DELETE'; });
    $('#rsBack', body).onclick = step1; nx.onclick = () => { if (inp.value.trim() === 'DELETE') step3(); }; inp.focus();
  };
  const step3 = () => {
    body.innerHTML = `<p><b>${esc(t('reset_s3'))}</b></p><p class="hint">${esc(t('reset_confirm'))}</p>
      <div class="form-actions"><button class="btn ghost" id="rsCancel">${esc(t('cancel'))}</button><button class="btn primary danger-fill" id="rsGo">${ICON.trash}${esc(t('reset_go'))}</button></div>`;
    $('#rsCancel', body).onclick = closeSheet;
    $('#rsGo', body).onclick = () => {
      const keep = db.settings; db = freshDb();
      db.settings = Object.assign(db.settings, { lang: keep.lang, theme: keep.theme, motion: keep.motion, pin: keep.pin });   // look and lock stay; everything else goes
      closeSheet(); afterChange(t('deleted')); location.hash = '#home';
    };
  };
  step1();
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
    rowsHtml = moves.map(m => { run += m.amount; return `<tr><td>${esc(m.date)}</td><td>${m.debt ? esc(t(m.ref.type) + ' · ' + (getPerson(m.ref.personId)?.name || '')) : esc(txTitle(m.ref))}</td><td class="r">${money(m.amount, { sign: true })}</td><td class="r">${money(run)}</td></tr>`; }).join('');
    rowsHtml = `<tr><th>${t('date')}</th><th>${t('title')}</th><th class="r">${t('amount')}</th><th class="r">${t('total_balance')}</th></tr>` + rowsHtml;
  } else {
    const list = db.transactions.filter(x => inRange(x.date, range)).sort((a, b) => a.date.localeCompare(b.date));
    rowsHtml = `<tr><th>${t('date')}</th><th>${t('title')}</th><th>${t('category')}</th><th>${t('account')}</th><th class="r">${t('amount')}</th></tr>` +
      list.map(x => `<tr><td>${esc(x.date)}</td><td>${esc(txTitle(x))}</td><td>${x.categoryId ? esc(catName(getCategory(x.categoryId))) : esc(t(x.type))}</td><td>${esc(getAccount(x.accountId)?.name || '')}${x.toAccountId ? ' → ' + esc(getAccount(x.toAccountId)?.name || '') : ''}</td><td class="r">${x.type === 'income' ? '+' : x.type === 'expense' ? '−' : ''}${money(x.amount)}</td></tr>`).join('');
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

/* Wrong-PIN limit: 5 wrong tries → wait 30 s, then longer. Saved on the phone so closing the app does not reset it. */
const PIN_FAIL_KEY = 'moneyflow_pinfail';
function pinState() { try { return JSON.parse(localStorage.getItem(PIN_FAIL_KEY)) || { fails: 0, until: 0 }; } catch (e) { return { fails: 0, until: 0 }; } }
function pinSave(st) { try { localStorage.setItem(PIN_FAIL_KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } }
function pinWaitSeconds() { return Math.max(0, Math.ceil((pinState().until - Date.now()) / 1000)); }
function pinWrong() {
  const st = pinState(); st.fails++;
  if (st.fails % 5 === 0) st.until = Date.now() + Math.min(900, 30 * 2 ** (st.fails / 5 - 1)) * 1000;
  pinSave(st);
}
function pinRight() { try { localStorage.removeItem(PIN_FAIL_KEY); } catch (e) { /* ignore */ } }
/** true = correct PIN. Counts wrong tries. Returns null while waiting. */
async function checkPin(value) {
  if (pinWaitSeconds() > 0) return null;
  if (await hashPin(value) === db.settings.pin) { pinRight(); return true; }
  pinWrong();
  return false;
}
function pinMessage(ok) { const w = pinWaitSeconds(); return w > 0 ? t('pin_wait', { s: num(w, 0) }) : (ok === false ? t('wrong_pin') : ''); }

function openPinRemove() {
  const body = openSheet(t('pin_remove_title'), `
    <form class="form" id="pinRmForm"><div class="field"><label>${t('pin_remove_ask')}</label><input name="pin" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required autofocus class="pin-input"><small class="lock-err"></small></div>
    <div class="form-actions"><button class="btn primary">${t('remove_pin')}</button></div></form>`);
  $('#pinRmForm', body).addEventListener('submit', async e => {
    e.preventDefault();
    const inp = e.target.pin, res = await checkPin(inp.value);
    if (res === true) { db.settings.pin = null; closeSheet(); afterChange(t('saved')); }
    else { $('.lock-err', body).textContent = pinMessage(res); inp.value = ''; }
  });
}

function showLock() {
  return new Promise(resolve => {
    const el = document.createElement('div');
    el.className = 'lock';
    el.innerHTML = `<div class="lock-box">${ICON.leaf}<h1>MoneyFlow</h1><p>${esc(t('enter_pin'))}</p>
      <input inputmode="numeric" maxlength="4" class="pin-input" autofocus aria-label="${esc(t('enter_pin'))}"><small class="lock-err"></small></div>`;
    document.body.appendChild(el);
    const inp = $('input', el), err = $('.lock-err', el);
    setTimeout(() => inp.focus(), 50);
    let wrong = false;   // the "Wrong PIN" message stays until the person types again (the timer only refreshes the wait countdown)
    const show = () => { if (pinWaitSeconds() > 0) wrong = false; err.textContent = pinMessage(wrong ? false : undefined); };
    const tick = setInterval(show, 1000);
    show();
    inp.addEventListener('input', async () => {
      if (inp.value.length > 0 && inp.value.length < 4) { if (wrong) { wrong = false; show(); } return; }
      if (inp.value.length < 4) return;
      const res = await checkPin(inp.value);
      if (res === true) { clearInterval(tick); el.remove(); resolve(); }
      else { wrong = res === false; err.textContent = pinMessage(res); inp.value = ''; el.classList.add('shake'); setTimeout(() => el.classList.remove('shake'), 400); }
    });
  });
}

/** Shown when saved data could not be read: the damaged text was kept, and can be downloaded. */
function showCorruptNotice() {
  const body = openSheet(t('corrupt_title'), `<p>${esc(t('corrupt_body'))}</p>
    <div class="form-actions"><button class="btn primary" id="corruptDl">${esc(t('corrupt_download'))}</button></div>`);
  $('#corruptDl', body).onclick = () => downloadFile(`moneyflow-damaged-${todayIso()}.txt`, loadProblem.raw, 'text/plain');
}

/* ---------- start ---------- */

async function start() {
  const migrated = await migrateFromOldApp();
  setLang(db.settings.lang);
  applyTheme();
  window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { applyTheme(); renderChrome(); });
  $$('.bottom-nav [data-icon]').forEach(el => { el.innerHTML = ICON[el.dataset.icon]; });
  $('#fab').innerHTML = ICON.plus;
  if (db.settings.pin) await showLock();
  const added = runAutoRecurring();
  window.addEventListener('hashchange', () => { closeSheet(true); render(); window.scrollTo(0, 0); });
  render();
  if (loadProblem) showCorruptNotice();
  if (migrated) toast(t('migrated'));
  else if (added) toast(num(added, 0) + ' ' + t('auto_added'));
}

/* Two tabs/windows open at once: when the other one saves, take its newest data so this one never overwrites it with old data. */
window.addEventListener('storage', e => {
  if (e.key !== STORAGE_KEY || !e.newValue) return;
  try {
    db = normalizeDb(JSON.parse(e.newValue));
    closeSheet(true); setLang(db.settings.lang); applyTheme(); render();
    toast(t('tab_synced'));
  } catch (err) { console.warn('Could not read the other tab\'s data', err); }
});

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.deferredInstall = e; });

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) toast(t('app_updated'), { label: t('reload'), run: () => location.reload() }); });   // a new version took over
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

start();
// Ask the browser not to wipe our data when the phone is low on space (it may say no; nothing breaks).
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* ignore */ }
