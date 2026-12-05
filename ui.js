/* MoneyFlow — small UI helpers: formatting, sheets, toasts, charts, icons */

const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

/** Escape text before putting it into HTML. Always use for user-typed text. */
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------- numbers & dates ---------- */

function numLocale() { return db.settings.digits === 'bn' ? 'bn-BD' : 'en-IN'; } // en-IN = lakh/crore grouping

function num(n, decimals) {
  return new Intl.NumberFormat(numLocale(), { maximumFractionDigits: decimals ?? 2, minimumFractionDigits: 0 }).format(n || 0);
}

const HIDE_ROUTE = { home: 'home', accounts: 'accounts', account: 'accounts', more: 'accounts', ledger: 'ledger', person: 'ledger', tx: 'history', reports: 'reports' };
const placeHidden = p => !!(db.settings.hide && db.settings.hide[p]);

/** Money text. opts.sign adds +/−, opts.hide respects "hide balance". */
function money(n, opts = {}) {
  const v = Number(n) || 0;
  const place = HIDE_ROUTE[(location.hash.slice(1) || 'home').split('/')[0]] || '';
  // opts.hide = "this is a balance". History / Ledger / Reports hide every amount when their switch is on (unless opts.hide === false).
  if (opts.hide !== false && placeHidden(place) && (opts.hide || place === 'history' || place === 'ledger' || place === 'reports')) return db.settings.currency + ' ••••';
  const sign = v < 0 ? '−' : (opts.sign && v > 0 ? '+' : '');
  return sign + db.settings.currency + num(Math.abs(v));
}

function shortMoney(n) {
  const v = Math.abs(n), s = n < 0 ? '−' : '';
  if (v >= 1e7) return s + num(v / 1e7, 1) + (LANG === 'bn' ? ' কো' : 'cr');
  if (v >= 1e5) return s + num(v / 1e5, 1) + (LANG === 'bn' ? ' লা' : 'L');
  if (v >= 1e3) return s + num(v / 1e3, 1) + 'k';
  return s + num(v, 0);
}

function monthName(i) { return t('months_short').split(',')[i]; }
function dayName(i) { return t('days_short').split(',')[i]; }

function fmtDate(iso, withYear) {
  if (!iso) return '';
  const d = parseIso(iso);
  const today = todayIso();
  if (iso === today) return t('today');
  let s = num(d.getDate(), 0) + ' ' + monthName(d.getMonth());
  if (withYear || d.getFullYear() !== new Date().getFullYear()) s += ' ' + new Intl.NumberFormat(numLocale(), { useGrouping: false }).format(d.getFullYear());
  return s;
}

function fmtMonth(key) {
  const [y, m] = key.split('-').map(Number);
  return monthName(m - 1) + ' ' + new Intl.NumberFormat(numLocale(), { useGrouping: false }).format(y);
}

/* ---------- bottom sheet (modal) ---------- */

let sheetOnClose = null;

let sheetReturnFocus = null;
function openSheet(title, bodyHtml, onClose) {
  closeSheet(true);
  sheetOnClose = onClose || null;
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `
    <div class="sheet-backdrop" data-close></div>
    <section class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-grip"></div>
      <header class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="${t('close')}">${ICON.x}</button></header>
      <div class="sheet-body">${bodyHtml}</div>
    </section>`;
  document.body.appendChild(wrap);
  document.body.classList.add('no-scroll');
  sheetReturnFocus = document.activeElement;
  ['.topbar', '#main', '.bottom-nav'].forEach(sel => { const n = $(sel); if (n) n.setAttribute('inert', ''); });   // keyboard/screen reader stay inside the popup
  wrap.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
    if (e.key !== 'Tab') return;
    const items = [...wrap.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(n => !n.disabled && n.offsetParent !== null);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    else if (!wrap.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  });
  wrap.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeSheet(); });
  requestAnimationFrame(() => wrap.classList.add('open'));
  const first = wrap.querySelector('[autofocus]');
  if (first) setTimeout(() => first.focus(), 250);
  return wrap.querySelector('.sheet-body');
}

function closeSheet(instant) {
  const wrap = $('.sheet-wrap');
  if (!wrap) return;
  document.body.classList.remove('no-scroll');
  ['.topbar', '#main', '.bottom-nav'].forEach(sel => { const n = $(sel); if (n) n.removeAttribute('inert'); });
  const back = sheetReturnFocus; sheetReturnFocus = null;
  if (back && back.isConnected && typeof back.focus === 'function') setTimeout(() => { if (!$('.sheet-wrap:not(.closing)')) back.focus(); }, 0);
  const cb = sheetOnClose; sheetOnClose = null;
  if (instant) wrap.remove();
  else { wrap.classList.add('closing'); wrap.classList.remove('open'); setTimeout(() => wrap.remove(), 220); }
  if (cb) cb();
}

document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

/* While a sheet is sliding away, ignore taps / Enter on it, so a quick second Save cannot add the same entry twice. */
const inClosingSheet = e => e.target && e.target.closest && e.target.closest('.sheet-wrap.closing');
document.addEventListener('submit', e => { if (inClosingSheet(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
document.addEventListener('click', e => { if (inClosingSheet(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

/* ---------- "not saved" warning (stays until a save works) ---------- */
function showSaveError() {
  let el = $('#saveError');
  if (!el) { el = document.createElement('div'); el.id = 'saveError'; el.setAttribute('role', 'alert'); document.body.appendChild(el); }
  el.innerHTML = `<span>⚠ ${esc(t('not_saved'))}</span><button id="saveErrBackup">${esc(t('backup'))}</button>`;
}
function hideSaveError() { const el = $('#saveError'); if (el) el.remove(); }

/* ---------- toast ---------- */

let toastTimer;
/** Small UI sounds made by the browser itself (Web Audio): no audio files, so no licence problem.
 *  Off by default. Plays only as a reaction to something the person just did, never on load, never in a loop,
 *  and it has nothing to do with money. Any failure is silently ignored. */
let sfxCtx = null;
const SFX_NOTES = { save: [[660, 0], [880, 0.09]], delete: [[440, 0], [330, 0.09]], error: [[220, 0], [196, 0.1]], undo: [[523, 0], [392, 0.08]] };
function sfx(kind) {
  try {
    if (!db.settings.sound || !SFX_NOTES[kind]) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    sfxCtx = sfxCtx || new AC();
    if (sfxCtx.state === 'suspended') sfxCtx.resume();
    const vol = { low: 0.04, mid: 0.09, high: 0.18 }[db.settings.volume] || 0.09, t0 = sfxCtx.currentTime;
    SFX_NOTES[kind].forEach(([hz, at]) => {
      const o = sfxCtx.createOscillator(), g = sfxCtx.createGain();
      o.type = 'sine'; o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, t0 + at); g.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.16);
      o.connect(g); g.connect(sfxCtx.destination); o.start(t0 + at); o.stop(t0 + at + 0.18);
    });
  } catch (e) { /* sound is optional */ }
}

function toast(msg, action) {
  if (msg === t('invalid_amount') || msg === t('invalid_fee')) sfx('error');
  else if (msg === t('saved')) sfx('save');
  else if (msg === t('deleted')) sfx('delete');
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.innerHTML = `<span>${esc(msg)}</span>` + (action ? `<button>${esc(action.label)}</button>` : '');
  if (action) el.querySelector('button').onclick = () => { el.classList.remove('show'); action.run(); };
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), action ? 5000 : 2400);
}

/* ---------- charts (plain SVG, no library, works offline) ---------- */

/** Donut chart. items: [{value, color}] */
function donut(items, centerTop, centerBottom) {
  const total = items.reduce((s, i) => s + i.value, 0);
  const r = 42, c = 2 * Math.PI * r;
  let offset = 0;
  const arcs = total > 0 ? items.map(i => {
    const len = i.value / total * c;
    const seg = `<circle r="${r}" cx="60" cy="60" fill="none" stroke="${i.color}" stroke-width="14" stroke-dasharray="${Math.max(len - 1.5, 0.1)} ${c}" stroke-dashoffset="${-offset}" />`;
    offset += len;
    return seg;
  }).join('') : '';
  return `<svg class="donut" viewBox="0 0 120 120" role="img">
    <circle r="${r}" cx="60" cy="60" fill="none" stroke="var(--line)" stroke-width="14"/>
    <g transform="rotate(-90 60 60)">${arcs}</g>
    <text x="60" y="57" text-anchor="middle" class="donut-top">${esc(centerTop || '')}</text>
    <text x="60" y="73" text-anchor="middle" class="donut-bottom">${esc(centerBottom || '')}</text>
  </svg>`;
}

/** Paired bar chart. rows: [{label, a, b}] — a = income, b = expense */
function barChart(rows) {
  const max = Math.max(1, ...rows.flatMap(r => [r.a, r.b]));
  const w = 300, h = 140, pad = 18, gw = (w - 10) / rows.length;
  const bw = Math.min(14, gw / 3);
  const small = rows.length > 8;
  const bars = rows.map((r, i) => {
    const x = 5 + i * gw + gw / 2;
    const ha = r.a / max * (h - pad - 8), hb = r.b / max * (h - pad - 8);
    return `<rect x="${x - bw - 1}" y="${h - pad - ha}" width="${bw}" height="${Math.max(ha, 0)}" rx="3" fill="var(--income)"><title>${esc(r.label)}: ${money(r.a)}</title></rect>
      <rect x="${x + 1}" y="${h - pad - hb}" width="${bw}" height="${Math.max(hb, 0)}" rx="3" fill="var(--expense)"><title>${esc(r.label)}: ${money(r.b)}</title></rect>
      <text x="${x}" y="${h - 4}" text-anchor="middle" class="bar-label${small ? ' sm' : ''}">${esc(r.label)}</text>`;
  }).join('');
  return `<svg class="bars" viewBox="0 0 ${w} ${h}" role="img"><line x1="0" x2="${w}" y1="${h - pad}" y2="${h - pad}" stroke="var(--line)"/>${bars}</svg>`;
}

function progress(pct, color) {
  const cls = pct >= 100 ? 'over' : pct >= 80 ? 'warn' : '';
  return `<div class="progress ${cls}"><span style="width:${Math.min(pct, 100)}%;${color ? 'background:' + color : ''}"></span></div>`;
}

/* ---------- icons (simple line icons) ---------- */

const svg = p => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const ICON = {
  leaf: svg('<path d="M5 19c0-8 5-13 15-14-1 10-6 15-14 15"/><path d="M5 19 13 11"/>'),
  home: svg('<path d="M4 11 12 4l8 7"/><path d="M6 10v9h12v-9"/>'),
  list: svg('<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".6"/><circle cx="4" cy="12" r=".6"/><circle cx="4" cy="18" r=".6"/>'),
  people: svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.4 3-5 6-5s5.4 1.6 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14c2.6 0 4.4 1.4 5 4"/>'),
  grid: svg('<rect x="4" y="4" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  x: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  chevron: svg('<path d="M9 5l7 7-7 7"/>'),
  globe: svg('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.6 5.5 3.6 8.5s-1.1 5.9-3.6 8.5c-2.5-2.6-3.6-5.5-3.6-8.5S9.5 6.1 12 3.5"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>'),
  moon: svg('<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5Z"/>'),
  eye: svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>'),
  eyeOff: svg('<path d="M4 4l16 16"/><path d="M10 6c.6-.2 1.3-.3 2-.3 6 0 9.5 6.3 9.5 6.3a17 17 0 0 1-3 3.7M6.5 7.6A16 16 0 0 0 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1"/>'),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>'),
  wallet: svg('<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M16 14.5h2"/>'),
  target: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/>'),
  repeat: svg('<path d="M4 11V9a3 3 0 0 1 3-3h12l-3-3M20 13v2a3 3 0 0 1-3 3H5l3 3"/>'),
  cal: svg('<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  tag: svg('<path d="M3.5 12.5V4.5h8l9 9-8 8-9-9Z"/><circle cx="8" cy="9" r="1.3"/>'),
  chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>'),
  pie: svg('<path d="M12 3v9h9a9 9 0 1 1-9-9Z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15Z"/>'),
  arrowUp: svg('<path d="M7 17 17 7M9 7h8v8"/>'),
  arrowDown: svg('<path d="M17 7 7 17M15 17H7V9"/>'),
  swap: svg('<path d="M4 8h14l-3-3M20 16H6l3 3"/>'),
  bell: svg('<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15Z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  lock: svg('<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'),
  download: svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  upload: svg('<path d="M12 16V5M7 10l5-5 5 5M5 20h14"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  phone: svg('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/>')
};
