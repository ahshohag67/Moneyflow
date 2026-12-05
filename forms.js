/* MoneyFlow — all add / edit forms (they open as bottom sheets) */

const MAX_AMOUNT = 999999999.99;

/** Read an amount. Allowed: a number, or a simple sum like "120+35-10", with * and / too ("12*5", "900/3"; × and ÷ also work).
 *  * and / are done before + and -. Bangla digits OK. No brackets, no code is ever run (own tiny reader, not eval).
 *  Anything else (1++2, 5-, 1.2.3, letters, divide by zero, huge numbers) returns NaN. */
function parseAmount(raw) {
  const s = String(raw == null ? '' : raw).trim()
    .replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/,/g, '').replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/');
  const NUM = '(?:\\d+\\.?\\d*|\\.\\d+)';
  if (!new RegExp('^-?' + NUM + '(?:[-+*/]' + NUM + ')*$').test(s)) return NaN;
  const tokens = s.match(new RegExp(NUM + '|[-+*/]', 'g'));
  let i = 0, sign = 1;
  if (tokens[0] === '-') { sign = -1; i = 1; }
  const terms = [];                                   // each term = numbers joined by * and /; terms are added or subtracted
  let cur = sign * Number(tokens[i++]), op = '+';
  const ok = v => Number.isFinite(v) && Math.abs(v) <= MAX_AMOUNT * 1000;
  while (i < tokens.length) {
    const o = tokens[i++], n = Number(tokens[i++]);
    if (o === '*') cur *= n;
    else if (o === '/') { if (n === 0) return NaN; cur /= n; }
    else { terms.push(cur); op = o; cur = o === '-' ? -n : n; }
    if (!ok(cur)) return NaN;
  }
  terms.push(cur);
  const total = terms.reduce((x, y) => x + y, 0);
  if (!Number.isFinite(total) || Math.abs(total) > MAX_AMOUNT) return NaN;
  return Math.round(total * 100) / 100;
}

function chips(name, items, selected, extraClass) {
  return `<div class="chips ${extraClass || ''}">` + items.map(it => `
    <label class="chip-opt"><input type="radio" name="${name}" value="${esc(it.value)}" ${it.value === selected ? 'checked' : ''}>
      <span>${it.icon ? `<i>${it.icon}</i>` : ''}${esc(it.label)}</span></label>`).join('') + '</div>';
}

const accountChipItems = list => list.map(a => ({ value: a.id, label: a.name, icon: ACCOUNT_ICONS[a.type] }));
const categoryChipItems = kind => activeCategories(kind).map(c => ({ value: c.id, label: catName(c), icon: c.icon }));

function afterChange(msg) {
  const ok = saveDb();
  render();
  if (!ok) toast(t('save_failed'));   // never say "saved" when it was not
  else if (msg) toast(msg);
}

/** Remove an item from a list, with an Undo toast. */
function removeWithUndo(listName, item, extra) {
  const list = db[listName];
  const index = list.indexOf(item);
  if (index < 0) return;
  list.splice(index, 1);
  const removedExtra = extra ? extra() : null; // e.g. related records
  afterChange();
  toast(t('deleted'), {
    label: t('undo'),
    run: () => {
      list.splice(index, 0, item);
      if (removedExtra) removedExtra.restore();
      afterChange();
    }
  });
}

/* ---------- transaction ---------- */

const nowHm = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

function openTxForm(existing, preset) {
  if (!activeAccounts().length) { toast(t('need_account')); openAccountForm(); return; }
  const tx = existing || Object.assign({ type: 'expense', date: todayIso() }, preset || {});
  let type = tx.type === 'adjust' ? 'expense' : tx.type;
  const isEdit = !!existing;
  const lastAcc = getAccount(db.settings.lastAccount) && !getAccount(db.settings.lastAccount).archived ? db.settings.lastAccount : activeAccounts()[0].id;

  const body = openSheet(isEdit ? t('edit_tx') : t('new_tx'), `
    <form class="form" id="txForm" autocomplete="off">
      <div class="seg" id="txType">
        ${['expense', 'income', 'transfer'].map(k => `<button type="button" data-type="${esc(k)}" class="${k === type ? 'on' : ''}">${t(k)}</button>`).join('')}
      </div>
      <label class="amount-field"><span>${esc(db.settings.currency)}</span>
        <input name="amount" inputmode="decimal" placeholder="0" value="${esc(tx.amount ?? '')}" autofocus aria-label="${t('amount')}"></label>
      <div class="field"><label>${t('title')}</label><input name="title" value="${esc(tx.title || '')}" maxlength="80" list="titleList" autocomplete="off">
        <datalist id="titleList"></datalist><small class="suggest-note" id="suggestNote" hidden></small></div>
      <div id="txParts"></div>
      <div class="field-row">
        <div class="field"><label>${t('date')}</label><input type="date" name="date" value="${esc(tx.date || todayIso())}" required></div>
        <div class="field"><label>${t('time')} <em>(${t('optional')})</em></label><input type="time" name="time" value="${esc(isEdit ? (tx.time || '') : (tx.time || nowHm()))}"></div>
      </div>
      <div class="field"><label>${t('note')}</label><textarea name="note" rows="2" placeholder="${t('note_ph')}">${esc(tx.note || '')}</textarea></div>
      <div class="form-actions">
        ${isEdit ? `<button type="button" class="btn ghost danger" id="txDelete">${ICON.trash}${t('delete')}</button><button type="button" class="btn ghost" id="txDup">${t('duplicate')}</button>` : `<button type="button" class="btn ghost" id="txMore">${t('save_more')}</button>`}
        <button class="btn primary" type="submit">${t('save')}</button>
      </div>
    </form>`);

  const form = $('#txForm', body);

  function drawParts() {
    const accs = activeAccounts();
    // keep an archived account visible when editing an old transaction
    const accList = acc => (acc && getAccount(acc) && getAccount(acc).archived) ? accs.concat(getAccount(acc)) : accs;
    let html;
    if (type === 'transfer') {
      const from = tx.accountId || lastAcc;
      const to = tx.toAccountId || (accs.find(a => a.id !== from) || accs[0]).id;
      html = `<div class="field"><label>${t('from')}</label>${chips('accountId', accountChipItems(accList(tx.accountId)), from)}</div>
        <div class="field"><label>${t('to')}</label>${chips('toAccountId', accountChipItems(accList(tx.toAccountId)), to)}</div>
        <div class="fee-card"><label for="txFee">${t('fee')}</label><input id="txFee" name="fee" inputmode="decimal" placeholder="0" value="${esc(tx.fee || '')}"><small>${t('fee_hint')}</small></div>`;
    } else {
      const cats = categoryChipItems(type);
      const cat = (tx.type === type && tx.categoryId) || (cats[0] && cats[0].value);
      if (tx.categoryId && tx.type === type && !cats.some(c => c.value === tx.categoryId) && getCategory(tx.categoryId)) {
        const c = getCategory(tx.categoryId); cats.push({ value: c.id, label: catName(c), icon: c.icon });
      }
      html = `<div class="field"><label>${t('category')}</label>${chips('categoryId', cats, cat, 'cat-chips')}</div>
        <div class="field"><label>${t('account')}</label>${chips('accountId', accountChipItems(accList(tx.accountId)), tx.accountId || lastAcc)}</div>`;
    }
    $('#txParts', form).innerHTML = html;
    form.title.placeholder = type === 'income' ? t('title_ph_income') : type === 'transfer' ? t('transfer') : t('title_ph_expense');
    $('#titleList', form).innerHTML = titleSuggestions(type).map(s => `<option value="${esc(s)}">`).join('');
    applySuggestion();
  }

  // Smart category: follow what's typed in the title, until the user picks a category by hand
  let userPicked = isEdit;
  function applySuggestion() {
    const note = $('#suggestNote', form);
    note.hidden = true;
    if (userPicked || type === 'transfer') return;
    const s = suggestCategory(form.title.value, type);
    if (!s) return;
    const radio = $(`input[name="categoryId"][value="${esc(s.categoryId)}"]`, form);
    if (!radio) return;
    radio.checked = true;
    radio.closest('.chip-opt').scrollIntoView({ block: 'nearest' });
    if (s.accountId) { const acc = $(`input[name="accountId"][value="${esc(s.accountId)}"]`, form); if (acc) acc.checked = true; }
    const c = getCategory(s.categoryId);
    note.textContent = '✨ ' + t('suggested') + ': ' + c.icon + ' ' + catName(c);
    note.hidden = false;
  }
  form.addEventListener('input', e => { if (e.target.name === 'title') applySuggestion(); });
  form.addEventListener('change', e => { if (e.isTrusted && e.target.name === 'categoryId') { userPicked = true; $('#suggestNote', form).hidden = true; } });
  /* Transfer: the same account can never be both "from" and "to". Pick one that the other side already has
   * and the other side moves to a different account by itself (the one you just left). */
  let lastFrom = '', lastTo = '';
  function syncTransfer(changed) {
    if (type !== 'transfer') return;
    const radios = n => $$(`input[name="${n}"]`, form), val = n => { const r = $(`input[name="${n}"]:checked`, form); return r ? r.value : ''; };
    let from = val('accountId'), to = val('toAccountId');
    if (from && from === to) {
      const fix = changed === 'toAccountId' ? 'accountId' : 'toAccountId';
      const prev = fix === 'accountId' ? lastFrom : lastTo;
      const pick = radios(fix).find(r => r.value === prev && r.value !== (fix === 'accountId' ? to : from)) || radios(fix).find(r => r.value !== (fix === 'accountId' ? to : from));
      if (pick) pick.checked = true;
      from = val('accountId'); to = val('toAccountId');
    }
    lastFrom = from; lastTo = to;
    radios('toAccountId').forEach(r => r.closest('.chip-opt').classList.toggle('same', r.value === from));   // greyed: this is the "from" account
    radios('accountId').forEach(r => r.closest('.chip-opt').classList.toggle('same', r.value === to));
  }
  form.addEventListener('change', e => { if (e.target.name === 'accountId' || e.target.name === 'toAccountId') syncTransfer(e.target.name); });
  drawParts(); syncTransfer();

  $('#txType', form).addEventListener('click', e => {
    const b = e.target.closest('button[data-type]');
    if (!b) return;
    // remember current choices before redrawing
    const fd = new FormData(form);
    tx.accountId = fd.get('accountId') || tx.accountId;
    type = b.dataset.type;
    $$('#txType button', form).forEach(x => x.classList.toggle('on', x === b));
    drawParts(); syncTransfer();
  });

  function collect() {
    const fd = new FormData(form);
    const amount = parseAmount(fd.get('amount'));
    if (!(amount > 0)) { toast(t('invalid_amount')); form.amount.focus(); return null; }
    const out = {
      id: isEdit ? tx.id : uid(), type, amount,
      title: fd.get('title').trim(), date: fd.get('date') || todayIso(), note: fd.get('note').trim(),
      accountId: fd.get('accountId'), created: isEdit ? tx.created : Date.now()
    };
    if (type === 'transfer') {
      out.toAccountId = fd.get('toAccountId');
      const feeRaw = String(fd.get('fee') || '').trim();
      out.fee = 0;
      if (feeRaw) {
        const f = parseAmount(feeRaw);
        if (!(f >= 0)) { toast(t('invalid_fee')); form.fee.focus(); return null; }  // no negative or garbage charge
        out.fee = f;
      }
      if (out.accountId === out.toAccountId) { toast(t('same_account')); return null; }
    } else {
      out.categoryId = fd.get('categoryId');
    }
    const tm = String(fd.get('time') || '');
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(tm)) out.time = tm;
    if (tx.recurringId) out.recurringId = tx.recurringId;
    return out;
  }

  function save(again) {
    const data = collect();
    if (!data) return;
    if (isEdit) db.transactions[db.transactions.indexOf(existing)] = data;
    else db.transactions.push(data);
    db.settings.lastAccount = data.accountId;
    const unusual = unusualExpense(data);
    afterChange(unusual ? t('unusual_alert', { x: num(unusual, 0) }) : t('saved'));
    if (again) openTxForm(null, { type: data.type, accountId: data.accountId, date: data.date });
    else closeSheet();
  }

  form.addEventListener('submit', e => { e.preventDefault(); save(false); });
  if ($('#txMore', form)) $('#txMore', form).onclick = () => save(true);
  if (isEdit) {
    $('#txDelete', form).onclick = () => { closeSheet(); removeWithUndo('transactions', existing); };
    $('#txDup', form).onclick = () => {
      const copy = Object.assign({}, existing, { id: uid(), date: todayIso(), created: Date.now() });
      delete copy.recurringId;
      closeSheet();
      openTxForm(null, copy);
    };
  }
}

/** Read-only detail of an adjustment (edit = delete & redo). */
function openAdjustDetail(tx) {
  const body = openSheet(t('adjust'), `
    <div class="detail-big ${tx.amount < 0 ? 'neg' : 'pos'}">${money(tx.amount, { sign: true })}</div>
    <p class="hint">${esc(getAccount(tx.accountId)?.name || '')} · ${fmtDate(tx.date, true)}</p>
    <p class="hint">${t('adjust_hint')}</p>
    <div class="form-actions"><button class="btn ghost danger" id="adjDel">${ICON.trash}${t('delete')}</button></div>`);
  $('#adjDel', body).onclick = () => { closeSheet(); removeWithUndo('transactions', tx); };
}

/* ---------- account ---------- */

function openAccountForm(existing) {
  const a = existing || { type: 'cash', opening: 0, color: COLORS[db.accounts.length % COLORS.length] };
  const isEdit = !!existing;
  const body = openSheet(isEdit ? t('edit_account') : t('add_account'), `
    <form class="form" id="accForm" autocomplete="off">
      <div class="field"><label>${t('account_name')}</label><input name="name" required maxlength="40" value="${esc(a.name || '')}" placeholder="bKash, DBBL, ..." ${isEdit ? '' : 'autofocus'}></div>
      <div class="field"><label>${t('account_type')}</label>${chips('type', ACCOUNT_TYPES.map(k => ({ value: k, label: t('t_' + k), icon: ACCOUNT_ICONS[k] })), a.type)}</div>
      <div class="field"><label>${t('opening_balance')}</label><input name="opening" inputmode="decimal" value="${esc(a.opening || '')}" placeholder="0"></div>
      <div class="field"><label>${t('color')}</label><div class="swatches">${COLORS.map(c => `<label><input type="radio" name="color" value="${esc(c)}" ${c === a.color ? 'checked' : ''}><span style="background:${c}"></span></label>`).join('')}</div></div>
      <div class="field"><label>${t('note')} <em>(${t('optional')})</em></label><input name="note" value="${esc(a.note || '')}" maxlength="120"></div>
      <label class="set-row switch-row"><span>${t('hide_on_home')}</span><input type="checkbox" name="hideHome" ${a.hideHome ? 'checked' : ''}><i></i></label>
      <div class="form-actions">
        ${isEdit ? `<button type="button" class="btn ghost danger" id="accDel">${ICON.trash}${t('delete')}</button><button type="button" class="btn ghost" id="accArch">${a.archived ? t('unarchive') : t('archive')}</button>` : ''}
        <button class="btn primary" type="submit">${t('save')}</button>
      </div>
    </form>`);
  const form = $('#accForm', body);
  form.addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(form);
    const opening = fd.get('opening') ? parseAmount(fd.get('opening')) : 0;
    if (isNaN(opening)) { toast(t('invalid_amount')); return; }
    const data = { id: a.id || uid(), name: fd.get('name').trim(), type: fd.get('type'), opening, color: fd.get('color') || COLORS[0], note: fd.get('note').trim(), hideHome: fd.get('hideHome') === 'on', archived: !!a.archived, created: a.created || Date.now() };
    if (isEdit) Object.assign(existing, data); else db.accounts.push(data);
    closeSheet();
    afterChange(t('saved'));
  });
  if (isEdit) {
    $('#accArch', form).onclick = () => { existing.archived = !existing.archived; closeSheet(); afterChange(t('saved')); };
    $('#accDel', form).onclick = () => {
      const used = db.transactions.some(x => x.accountId === a.id || x.toAccountId === a.id) || db.debts.some(d => d.accountId === a.id);
      closeSheet();
      if (used) { existing.archived = true; afterChange(); toast(t('account_has_tx')); }
      else { removeWithUndo('accounts', existing); location.hash = '#accounts'; }
    };
  }
}

function openAdjustForm(account) {
  const current = accountBalance(account.id);
  const body = openSheet(t('adjust_balance'), `
    <form class="form" id="adjForm">
      <p class="hint">${esc(account.name)} · ${money(current)}</p>
      <div class="field"><label>${t('actual_balance')}</label><input name="actual" inputmode="decimal" autofocus value="${esc(current)}"></div>
      <p class="hint">${t('adjust_hint')}</p>
      <div class="form-actions"><button class="btn primary" type="submit">${t('save')}</button></div>
    </form>`);
  $('#adjForm', body).addEventListener('submit', e => {
    e.preventDefault();
    const actual = parseAmount(e.target.actual.value);
    if (isNaN(actual)) { toast(t('invalid_amount')); return; }
    const diff = Math.round((actual - current) * 100) / 100;
    if (diff !== 0) db.transactions.push({ id: uid(), type: 'adjust', amount: diff, title: t('adjust'), accountId: account.id, date: todayIso(), note: '', created: Date.now() });
    closeSheet();
    afterChange(t('saved'));
  });
}

/* ---------- ledger ---------- */

function openPersonForm(existing) {
  const p = existing || {};
  const body = openSheet(existing ? t('edit') : t('add_person'), `
    <form class="form" id="personForm" autocomplete="off">
      <div class="field"><label>${t('person_name')}</label><input name="name" required maxlength="40" value="${esc(p.name || '')}" autofocus></div>
      <div class="field"><label>${t('phone')}</label><input name="phone" type="tel" value="${esc(p.phone || '')}" maxlength="20"></div>
      <div class="field"><label>${t('note')} <em>(${t('optional')})</em></label><input name="note" value="${esc(p.note || '')}" maxlength="120"></div>
      <div class="field"><label>${t('priority')}</label>${chips('priority', ['high', 'normal', 'low'].map(k => ({ value: k, label: t('prio_' + k) })), p.priority || 'normal')}</div>
      <div class="form-actions">
        ${existing ? `<button type="button" class="btn ghost danger" id="pDel">${ICON.trash}${t('delete')}</button>` : ''}
        <button class="btn primary" type="submit">${t('save')}</button>
      </div>
    </form>`);
  const form = $('#personForm', body);
  form.addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(form);
    const data = { name: fd.get('name').trim(), phone: fd.get('phone').trim(), note: fd.get('note').trim(), priority: fd.get('priority') || 'normal' };
    if (existing) Object.assign(existing, data);
    else db.people.push(Object.assign({ id: uid(), created: Date.now() }, data));
    closeSheet();
    afterChange(t('saved'));
  });
  if (existing) $('#pDel', form).onclick = () => {
    if (!confirm(t('delete_person_confirm'))) return;
    closeSheet();
    location.hash = '#ledger';
    removeWithUndo('people', existing, () => {
      const removed = db.debts.filter(d => d.personId === existing.id);
      db.debts = db.debts.filter(d => d.personId !== existing.id);
      return { restore: () => { db.debts.push(...removed); } };
    });
  };
}

/** One small sheet per person: total, two buttons (I gave / I took), amount, account, date, short history.
 *  The app itself decides if it is a new loan or a repayment, so partial amounts in any order just work. */
function openPersonSheet(pid) {
  const p = getPerson(pid);
  if (!p) return;
  const s = personSummary(pid);
  const accItems = [{ value: '', label: t('no_account') }].concat(accountChipItems(activeAccounts()));
  const defaultAccount = activeAccounts()[0] ? activeAccounts()[0].id : '';
  const hist = s.entries.slice().reverse().slice(0, 6);
  const body = openSheet(p.name, `
    <form class="form" id="personSheet" autocomplete="off">
      <div class="person-total">
        <small>${s.net === 0 ? t('settled') : s.net > 0 ? t('they_owe') : t('i_owe')}</small>
        <div class="big-num ${s.net > 0 ? 'pos' : s.net < 0 ? 'neg' : ''}">${money(Math.abs(s.net))}</div>
        ${s.due ? `<small>${t('due_on')} ${fmtDate(s.due, true)}</small>` : ''}
        ${p.phone ? `<a href="tel:${esc(p.phone)}" class="link">${ICON.phone}${esc(p.phone)}</a>` : ''}
      </div>
      <label class="amount-field"><span>${esc(db.settings.currency)}</span><input name="amount" inputmode="decimal" placeholder="0" autofocus aria-label="${t('amount')}"></label>
      <div class="two-btn">
        <button class="btn primary" type="submit" value="gave">${t('gave')}</button>
        <button class="btn primary" type="submit" value="took">${t('took')}</button>
      </div>
      <div class="field"><label>${t('account_optional')}</label>${chips('accountId', accItems, defaultAccount)}</div>
      <div class="field"><label>${t('date')}</label><input type="date" name="date" value="${todayIso()}"></div>
      <details class="more-opts"><summary>${t('due_new_only')}</summary>
        <div class="field"><label>${t('due_date')}</label><input type="date" name="due"></div>
        <div class="field"><label>${t('remind_me')}</label><select name="remind">${[['', t('remind_default')], ['0', t('remind_same_day')], ['1', t('remind_1')], ['3', t('remind_3')], ['7', t('remind_7')]].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>
      </details>
      <div class="field"><label>${t('note')} <em>(${t('optional')})</em></label><input name="note" maxlength="120"></div>
      ${hist.length ? `<div class="block-head"><h2>${t('entries')}</h2></div><div class="card list mini-hist">${hist.map(e => `
        <button type="button" class="row" data-debt="${esc(e.id)}">
          <span class="row-main"><b>${(e.type === 'gave' || e.type === 'paid_back') ? t('gave') : t('took')}</b><small>${fmtDate(e.date, true)}${e.note ? ' · ' + esc(e.note) : ''}</small></span>
          <span class="row-end"><b class="amt ${['gave', 'paid_back'].includes(e.type) ? 'expense' : 'income'}">${money(e.amount)}</b></span>
        </button>`).join('')}</div>` : ''}
      <div class="form-actions"><button type="button" class="btn ghost" id="pEdit">${t('edit')} · ${esc(p.name)}</button></div>
    </form>`);
  const form = $('#personSheet', body);
  $('#pEdit', form).onclick = () => { closeSheet(); setTimeout(() => openPersonForm(getPerson(pid)), 0); };
  form.addEventListener('submit', e => {
    e.preventDefault();
    const dir = (e.submitter && e.submitter.value) || 'gave';
    const fd = new FormData(form);
    const amount = parseAmount(fd.get('amount'));
    if (!(amount > 0)) { toast(t('invalid_amount')); return; }
    const type = resolveDebtType(pid, dir);
    if (type === 'got_back' || type === 'paid_back') {
      const out = personOutstanding(pid);
      const limit = type === 'got_back' ? out.receivable : out.payable;
      if (amount > limit + 0.004 && !confirm(t('debt_over_confirm', { x: money(r2(amount - limit)), l: money(limit) }))) return;
    }
    const loan = type === 'gave' || type === 'took';
    db.debts.push({ id: uid(), personId: pid, type, amount, date: fd.get('date') || todayIso(), due: loan ? (fd.get('due') || '') : '', remind: loan ? (fd.get('remind') || '') : '', accountId: fd.get('accountId') || null, note: String(fd.get('note') || '').trim(), created: Date.now() });
    closeSheet();
    afterChange(t('saved'));
  });
}

function openDebtForm(existing, personId, forcedType) {
  const d = existing || {};
  let pid = d.personId || personId || '';
  let defaultType = 'gave';
  if (!existing && pid) {
    const net = personSummary(pid).net;
    if (net > 0) defaultType = 'got_back'; else if (net < 0) defaultType = 'paid_back';
  }
  const type = d.type || forcedType || defaultType;
  const lockType = !existing && (forcedType === 'gave' || forcedType === 'took');   // opened from "I lent" / "I borrowed": no type choice
  const person = getPerson(pid);
  const accItems = [{ value: '', label: t('no_account') }].concat(accountChipItems(activeAccounts()));
  const defaultAccount = existing ? (d.accountId || '') : (activeAccounts()[0] ? activeAccounts()[0].id : '');
  const body = openSheet(existing ? t('edit') : (lockType ? t(forcedType) : t('new_entry')), `
    <form class="form" id="debtForm" autocomplete="off">
      ${person ? `<p class="person-line"><span class="avatar">${esc(person.name.slice(0, 1).toUpperCase())}</span>${esc(person.name)}</p>`
        : `<div class="field"><label>${t('person_name')}</label><input name="person" required list="peopleList" maxlength="40" autofocus>
           <datalist id="peopleList">${db.people.map(p => `<option value="${esc(p.name)}">`).join('')}</datalist></div>
           <div class="field"><label>${t('phone')}</label><input name="phone" type="tel" maxlength="20"></div>`}
      ${lockType ? `<input type="radio" name="type" value="${esc(type)}" checked hidden>` : `<div class="field"><label>${t('type')}</label>${chips('type', ['gave', 'took', 'got_back', 'paid_back'].map(k => ({ value: k, label: t(k) })), type, 'two-col')}</div>`}
      <label class="amount-field"><span>${esc(db.settings.currency)}</span><input name="amount" inputmode="decimal" placeholder="0" value="${esc(d.amount || '')}" ${person ? 'autofocus' : ''}></label>
      <div class="field-row">
        <div class="field"><label>${t('date')}</label><input type="date" name="date" value="${esc(d.date || todayIso())}"></div>
        <div class="field" id="dueField"><label>${t('due_date')}</label><input type="date" name="due" value="${esc(d.due || '')}"></div>
      </div>
      <div class="field"><label id="accLabel">${t('account_optional')}</label>${chips('accountId', accItems, defaultAccount)}</div>
      <div class="field" id="remindField"><label>${t('remind_me')}</label><select name="remind">${[['', t('remind_default')], ['0', t('remind_same_day')], ['1', t('remind_1')], ['3', t('remind_3')], ['7', t('remind_7')]].map(([v, l]) => `<option value="${v}" ${String(d.remind ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="field"><label>${t('note')}</label><input name="note" value="${esc(d.note || '')}" maxlength="120"></div>
      <div class="form-actions">
        ${existing ? `<button type="button" class="btn ghost danger" id="dDel">${ICON.trash}${t('delete')}</button>` : ''}
        <button class="btn primary" type="submit">${t('save')}</button>
      </div>
    </form>`);
  const form = $('#debtForm', body);
  const syncDue = () => {
    const ty = new FormData(form).get('type'), isLoan = ['gave', 'took'].includes(ty);
    $('#dueField', form).style.display = isLoan ? '' : 'none'; $('#remindField', form).style.display = isLoan ? '' : 'none';
    $('#accLabel', form).textContent = (ty === 'gave' || ty === 'paid_back') ? t('acc_from') : t('acc_to');
  };
  form.addEventListener('change', syncDue); syncDue();
  form.addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(form);
    const amount = parseAmount(fd.get('amount'));
    if (!(amount > 0)) { toast(t('invalid_amount')); return; }
    let t2 = fd.get('type');
    let who = pid ? getPerson(pid) : db.people.find(x => nameKey(x.name) === nameKey(fd.get('person')));
    if (lockType && who) t2 = resolveDebtType(who.id, forcedType);   // known person: the app decides loan vs repayment
    // Paying back more than is owed flips the balance to the other side: ask first.
    if (t2 === 'got_back' || t2 === 'paid_back') {
      const out = who ? personOutstanding(who.id, existing && existing.id) : { receivable: 0, payable: 0 };
      const limit = t2 === 'got_back' ? out.receivable : out.payable;
      if (amount > limit + 0.004 && !confirm(t('debt_over_confirm', { x: money(r2(amount - limit)), l: money(limit) }))) return;
    }
    if (!pid) {
      const name = String(fd.get('person')).trim().replace(/\s+/g, ' ');
      let p = who;
      if (!p) { p = { id: uid(), name, phone: String(fd.get('phone') || '').trim(), note: '', priority: 'normal', created: Date.now() }; db.people.push(p); }
      pid = p.id;
    }
    const data = { id: d.id || uid(), personId: pid, type: t2, amount, date: fd.get('date') || todayIso(), due: ['gave', 'took'].includes(t2) ? fd.get('due') : '', remind: ['gave', 'took'].includes(t2) ? fd.get('remind') : '', accountId: fd.get('accountId') || null, note: fd.get('note').trim(), created: d.created || Date.now() };
    if (existing) Object.assign(existing, data); else db.debts.push(data);
    closeSheet();
    afterChange(t('saved'));
  });
  if (existing) $('#dDel', form).onclick = () => { closeSheet(); removeWithUndo('debts', existing); };
}

/* ---------- budget ---------- */

function openLimitForm(categoryId) {
  const isOverall = !categoryId;
  const current = isOverall ? db.budgets.overall : db.budgets.categories[categoryId];
  const cat = getCategory(categoryId);
  const body = openSheet(isOverall ? t('overall_limit') : `${cat.icon} ${catName(cat)}`, `
    <form class="form" id="limitForm">
      <label class="amount-field"><span>${esc(db.settings.currency)}</span><input name="limit" inputmode="decimal" placeholder="0" value="${esc(current || '')}" autofocus aria-label="${t('limit_amount')}"></label>
      <div class="form-actions">
        ${current ? `<button type="button" class="btn ghost danger" id="limDel">${t('remove_limit')}</button>` : ''}
        <button class="btn primary" type="submit">${t('save')}</button>
      </div>
    </form>`);
  const setLimit = v => { if (isOverall) db.budgets.overall = v; else if (v) db.budgets.categories[categoryId] = v; else delete db.budgets.categories[categoryId]; };
  $('#limitForm', body).addEventListener('submit', e => {
    e.preventDefault();
    const v = parseAmount(e.target.limit.value);
    if (!(v >= 0)) { toast(t('invalid_amount')); return; }
    setLimit(v || 0); closeSheet(); afterChange(t('saved'));
  });
  if (current) $('#limDel', body).onclick = () => { setLimit(0); closeSheet(); afterChange(t('saved')); };
}

/* ---------- goals ---------- */

function openGoalForm(existing) {
  const g = existing || { color: COLORS[db.goals.length % COLORS.length] };
  const body = openSheet(existing ? t('edit') : t('add_goal'), `
    <form class="form" id="goalForm" autocomplete="off">
      <div class="field"><label>${t('goal_name')}</label><input name="name" required maxlength="40" value="${esc(g.name || '')}" placeholder="Laptop, Eid, Emergency fund" autofocus></div>
      <label class="amount-field"><span>${esc(db.settings.currency)}</span><input name="target" inputmode="decimal" placeholder="${t('target')}" value="${esc(g.target || '')}"></label>
      <div class="field"><label>${t('deadline')}</label><input type="date" name="deadline" value="${esc(g.deadline || '')}"></div>
      <div class="field"><label>${t('color')}</label><div class="swatches">${COLORS.map(c => `<label><input type="radio" name="color" value="${esc(c)}" ${c === g.color ? 'checked' : ''}><span style="background:${c}"></span></label>`).join('')}</div></div>
      <p class="hint">${t('goal_hint')}</p>
      <div class="form-actions">
        ${existing ? `<button type="button" class="btn ghost danger" id="gDel">${ICON.trash}${t('delete')}</button>` : ''}
        <button class="btn primary" type="submit">${t('save')}</button>
      </div>
    </form>`);
  const form = $('#goalForm', body);
  form.addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(form);
    const target = parseAmount(fd.get('target'));
    if (!(target > 0)) { toast(t('invalid_amount')); return; }
    const data = { name: fd.get('name').trim(), target, deadline: fd.get('deadline'), color: fd.get('color') || g.color };
    if (existing) Object.assign(existing, data); else db.goals.push(Object.assign({ id: uid(), entries: [], created: Date.now() }, data));
    closeSheet(); afterChange(t('saved'));
  });
  if (existing) $('#gDel', form).onclick = () => { closeSheet(); removeWithUndo('goals', existing); };
}

function openGoalMoneyForm(goal, withdraw) {
  const body = openSheet(`${withdraw ? t('withdraw') : t('add_money')} · ${goal.name}`, `
    <form class="form" id="gmForm">
      <label class="amount-field"><span>${esc(db.settings.currency)}</span><input name="amount" inputmode="decimal" placeholder="0" autofocus></label>
      <div class="field-row"><div class="field"><label>${t('date')}</label><input type="date" name="date" value="${esc(todayIso())}"></div></div>
      <div class="field"><label>${t('note')}</label><input name="note" maxlength="80"></div>
      <div class="form-actions"><button class="btn primary" type="submit">${t('save')}</button></div>
    </form>`);
  $('#gmForm', body).addEventListener('submit', e => {
    e.preventDefault();
    const a = parseAmount(e.target.amount.value);
    if (!(a > 0)) { toast(t('invalid_amount')); return; }
    goal.entries.push({ id: uid(), amount: withdraw ? -a : a, date: e.target.date.value || todayIso(), note: e.target.note.value.trim() });
    closeSheet(); afterChange(t('saved'));
  });
}

/* ---------- recurring ---------- */

function openRecurringForm(existing) {
  const r = existing || { type: 'expense', freq: 'monthly', next: todayIso(), auto: false };
  let type = r.type;
  const body = openSheet(existing ? t('edit') : t('add_recurring'), `
    <form class="form" id="recForm" autocomplete="off">
      <div class="seg" id="recType">${['expense', 'income'].map(k => `<button type="button" data-type="${esc(k)}" class="${k === type ? 'on' : ''}">${t(k)}</button>`).join('')}</div>
      <label class="amount-field"><span>${esc(db.settings.currency)}</span><input name="amount" inputmode="decimal" placeholder="0" value="${esc(r.amount || '')}" autofocus></label>
      <div class="field"><label>${t('title')}</label><input name="title" required maxlength="60" value="${esc(r.title || '')}" placeholder="${t('recurring_ex')}"></div>
      <div class="field" id="recCats"></div>
      <div class="field"><label>${t('account')}</label>${chips('accountId', accountChipItems(activeAccounts()), r.accountId || activeAccounts()[0]?.id)}</div>
      <div class="field"><label>${t('frequency')}</label>${chips('freq', ['daily', 'weekly', 'monthly', 'yearly'].map(k => ({ value: k, label: t(k) })), r.freq)}</div>
      <div class="field-row">
        <div class="field"><label>${t('next_due')}</label><input type="date" name="next" value="${esc(r.next)}" required></div>
        <div class="field"><label>${t('end_date')}</label><input type="date" name="end" value="${esc(r.end || '')}"></div>
      </div>
      <label class="switch-row"><span><b>${t('auto_record')}</b><small>${t('auto_hint')}</small></span><input type="checkbox" name="auto" ${r.auto ? 'checked' : ''}><i></i></label>
      <div class="form-actions">
        ${existing ? `<button type="button" class="btn ghost danger" id="rDel">${ICON.trash}${t('delete')}</button>` : ''}
        <button class="btn primary" type="submit">${t('save')}</button>
      </div>
    </form>`);
  const form = $('#recForm', body);
  const drawCats = () => {
    const items = categoryChipItems(type);
    $('#recCats', form).innerHTML = `<label>${t('category')}</label>` + chips('categoryId', items, r.type === type && r.categoryId ? r.categoryId : items[0]?.value, 'cat-chips');
  };
  drawCats();
  $('#recType', form).addEventListener('click', e => {
    const b = e.target.closest('button[data-type]'); if (!b) return;
    type = b.dataset.type;
    $$('#recType button', form).forEach(x => x.classList.toggle('on', x === b));
    drawCats();
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!activeAccounts().length) { toast(t('need_account')); return; }
    const fd = new FormData(form);
    const amount = parseAmount(fd.get('amount'));
    if (!(amount > 0)) { toast(t('invalid_amount')); return; }
    const data = { type, amount, title: fd.get('title').trim(), categoryId: fd.get('categoryId'), accountId: fd.get('accountId'), freq: fd.get('freq'), next: fd.get('next'), end: fd.get('end'), auto: !!fd.get('auto'), paused: existing ? !!existing.paused : false };
    data.anchor = existing && existing.anchor && existing.next === data.next ? existing.anchor : data.next;   // remembers the real start day
    if (existing) Object.assign(existing, data); else db.recurring.push(Object.assign({ id: uid() }, data));
    const added = runAutoRecurring();
    closeSheet(); afterChange(t('saved'));
    if (added) toast(num(added, 0) + ' ' + t('auto_added'));
  });
  if (existing) $('#rDel', form).onclick = () => { closeSheet(); removeWithUndo('recurring', existing); };
}

/* ---------- categories ---------- */

const EMOJIS = ['🍛', '☕', '🍔', '🍕', '🍜', '🍎', '🥛', '🍰', '🛒', '🚌', '🚕', '🚗', '🏍️', '🚲', '⛽', '🚆', '✈️', '🏠', '🛋️', '🪑', '💡', '🔥', '🚰', '🌐', '📶', '📱', '💻', '🔌', '🖥️', '💊', '🩺', '🦷', '🏋️', '🧘', '📚', '📖', '✏️', '🎓', '🎒', '🛍️', '👕', '👟', '👜', '💄', '🧴', '💈', '🎬', '🎮', '🎵', '🎧', '⚽', '🏏', '🎨', '📷', '🌙', '🕌', '🤲', '🎁', '🎉', '🧧', '👨\u200d👩\u200d👧', '👶', '🐾', '🌱', '🔧', '🧾', '🛡️', '🏦', '💳', '💼', '🏪', '🧑\u200d🏫', '💰', '💵', '🪙', '📈', '📊', '✨', '📦', '❤️', '🤝', '💸', '🔁', '🧳', '🏖️', '⛪', '🛠️', '🧹', '🚿', '🪴', '💾', '📝'];

function openCategoryForm(existing, kind) {
  const c = existing || { kind: kind || 'expense', icon: '📦', color: COLORS[db.categories.length % COLORS.length] };
  const body = openSheet(existing ? t('edit') : t('add_category'), `
    <form class="form" id="catForm" autocomplete="off">
      ${existing ? '' : `<div class="field"><label>${t('type')}</label>${chips('kind', [{ value: 'expense', label: t('expense') }, { value: 'income', label: t('income') }], c.kind)}</div>`}
      <div class="field"><label>${t('category_name')}</label><input name="name" required maxlength="30" value="${esc(existing ? catName(c) : '')}" autofocus></div>
      <div class="field"><label>${t('icon')}</label><div class="emoji-grid">${EMOJIS.map(e => `<label><input type="radio" name="icon" value="${esc(e)}" ${e === c.icon ? 'checked' : ''}><span>${e}</span></label>`).join('')}</div>
        <input name="iconCustom" maxlength="4" placeholder="${t('own_emoji')}" aria-label="${t('own_emoji')}" class="short-input" style="margin-top:8px"></div>
      <div class="field"><label>${t('color')}</label><div class="swatches">${COLORS.map(col => `<label><input type="radio" name="color" value="${esc(col)}" ${col === c.color ? 'checked' : ''}><span style="background:${col}"></span></label>`).join('')}</div></div>
      <div class="form-actions">
        ${existing ? `<button type="button" class="btn ghost" id="cArch">${c.archived ? t('unarchive') : t('archive')}</button>` : ''}
        <button class="btn primary" type="submit">${t('save')}</button>
      </div>
    </form>`);
  const form = $('#catForm', body);
  form.addEventListener('submit', e => {
    e.preventDefault();
    const fd = new FormData(form);
    const name = fd.get('name').trim();
    if (existing) {
      if (LANG === 'bn') existing.nameBn = name; else existing.name = name;
      if (!existing.builtin) { existing.name = existing.name || name; existing.nameBn = existing.nameBn || name; }
      existing.icon = safeIcon(String(fd.get('iconCustom') || '').trim() || fd.get('icon'), existing.icon);
      existing.color = fd.get('color') || existing.color;
    } else {
      db.categories.push({ id: uid(), name, nameBn: name, icon: safeIcon(String(fd.get('iconCustom') || '').trim() || fd.get('icon'), '📦'), color: fd.get('color') || COLORS[0], kind: fd.get('kind') || c.kind, builtin: false, archived: false });
    }
    closeSheet(); afterChange(t('saved'));
  });
  if (existing) $('#cArch', form).onclick = () => { existing.archived = !existing.archived; closeSheet(); afterChange(t('saved')); };
}

/** Plain explanation of the words on Home and Ledger. */
function openExplain() {
  openSheet(t('explain_title'), `<div class="explain">${['net', 'rate', 'recv', 'pay', 'nw'].map(k => `<p><b>${t('ex_' + k + '_t')}</b><br>${t('ex_' + k)}</p>`).join('')}</div>`);
}
