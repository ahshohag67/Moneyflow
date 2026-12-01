/* MoneyFlow — Google login + automatic backup to your own Google Drive
 *
 * Backups go to Drive's hidden "app data" folder: only MoneyFlow can see them,
 * they don't clutter your Drive, and no server of ours is involved.
 *
 * Files kept in Drive:
 *   moneyflow-backup.json        → always the latest copy
 *   moneyflow-YYYY-MM-DD.json    → one copy per day, the last 10 days are kept
 *
 * How "automatic" works in a website without a server:
 *   - After you log in, every change is backed up ~10 seconds later, while the app is open.
 *   - Google's login lasts about 1 hour. After that, if there are unsaved changes,
 *     Home shows "Back up to Drive" — one tap and it's done.
 *
 * Setup (one time): create an OAuth Client ID (type "Web application") in Google Cloud
 * with the origin https://ahshohag67.github.io and paste it in Settings → Google Drive.
 * Or put it below so it survives a data reset.
 */
const GOOGLE_CLIENT_ID = '';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const DRIVE_MAIN = 'moneyflow-backup.json';
const DRIVE_KEEP_DAILY = 10;
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

const drive = { token: null, expires: 0, busy: false, timer: null, again: false, error: null };

function driveClientId() { return (db.settings.googleClientId || GOOGLE_CLIENT_ID || '').trim(); }
function driveInfo() { return db.settings.drive || null; }
function driveConnected() { return !!(driveInfo() && driveInfo().email); }
function driveTokenValid() { return !!drive.token && Date.now() < drive.expires - 60000; }
function drivePending() { const d = driveInfo(); return driveConnected() && (d.changed || 0) > (d.last || 0); }

/* ---------- Google sign-in (Google Identity Services) ---------- */

let gisPromise = null;
function loadGis() {
  if (window.google && google.accounts && google.accounts.oauth2) return Promise.resolve();
  if (!gisPromise) {
    gisPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { gisPromise = null; reject(new Error('offline')); };
      document.head.appendChild(s);
    });
  }
  return gisPromise;
}

/** Load Google's script early, so the login popup opens straight from a tap (browsers block late popups). */
function preloadGis() { if (driveClientId() && navigator.onLine) loadGis().catch(() => {}); }

/** Get an access token. Must be called from a tap/click. */
function driveSignIn() {
  if (driveTokenValid()) return Promise.resolve(drive.token);
  const id = driveClientId();
  if (!id) return Promise.reject(new Error('no_client_id'));
  return loadGis().then(() => new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: id,
      scope: DRIVE_SCOPE,
      login_hint: driveInfo() && driveInfo().email ? driveInfo().email : undefined,
      callback: r => {
        if (r.error) return reject(new Error(r.error));
        drive.token = r.access_token;
        drive.expires = Date.now() + (Number(r.expires_in) || 3600) * 1000;
        resolve(drive.token);
      },
      error_callback: e => reject(new Error((e && e.type) || 'popup_failed'))
    });
    client.requestAccessToken({ prompt: driveConnected() ? '' : 'consent' });
  }));
}

/* ---------- Drive REST calls ---------- */

async function driveApi(url, opts = {}) {
  const res = await fetch(url, Object.assign({}, opts, { headers: Object.assign({ Authorization: 'Bearer ' + drive.token }, opts.headers || {}) }));
  if (res.status === 401) { drive.token = null; throw new Error('auth'); }
  if (!res.ok) throw new Error('http_' + res.status);
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function driveList() {
  const q = encodeURIComponent("name contains 'moneyflow-' and trashed = false");
  const r = await driveApi(`${DRIVE_API}/files?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime,size)&orderBy=modifiedTime%20desc&pageSize=100`);
  return (r && r.files) || [];
}

function driveUpload(name, content, existingId) {
  const boundary = 'moneyflow' + Date.now();
  const meta = existingId ? {} : { name, parents: ['appDataFolder'], mimeType: 'application/json' };
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n` +
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${content}\r\n--${boundary}--`;
  const url = existingId ? `${DRIVE_UPLOAD}/files/${existingId}?uploadType=multipart` : `${DRIVE_UPLOAD}/files?uploadType=multipart`;
  return driveApi(url, { method: existingId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body });
}

const driveDownload = id => driveApi(`${DRIVE_API}/files/${id}?alt=media`);
const driveDelete = id => driveApi(`${DRIVE_API}/files/${id}`, { method: 'DELETE' });
const driveUser = () => driveApi(`${DRIVE_API}/about?fields=user(displayName,emailAddress)`);

/* ---------- backup ---------- */

function backupPayload() {
  return JSON.stringify(Object.assign({ app: 'MoneyFlow', exportedAt: new Date().toISOString() }, db));
}

async function driveBackupNow() {
  if (drive.busy) { drive.again = true; return; }
  drive.busy = true; drive.again = false;
  const startedAt = Date.now();
  try {
    const content = backupPayload();
    const files = await driveList();
    const main = files.find(f => f.name === DRIVE_MAIN);
    await driveUpload(DRIVE_MAIN, content, main && main.id);
    const dailyName = 'moneyflow-' + todayIso() + '.json';
    const daily = files.find(f => f.name === dailyName);
    await driveUpload(dailyName, content, daily && daily.id);
    const old = files.filter(f => /^moneyflow-\d{4}-\d{2}-\d{2}\.json$/.test(f.name) && f.name !== dailyName)
      .sort((a, b) => b.name.localeCompare(a.name)).slice(DRIVE_KEEP_DAILY - 1);
    for (const f of old) await driveDelete(f.id).catch(() => {});
    db.settings.drive.last = startedAt;
    drive.error = null;
    saveDb(true);
  } catch (e) {
    drive.error = e.message;
    throw e;
  } finally {
    drive.busy = false;
    if (drive.again) scheduleDriveBackup();
  }
}

/** Called after every data change (see saveDb in store.js). */
function scheduleDriveBackup() {
  if (!driveConnected()) return;
  clearTimeout(drive.timer);
  drive.timer = setTimeout(() => {
    if (driveTokenValid() && navigator.onLine) driveBackupNow().then(refreshDriveUi).catch(refreshDriveUi);
    else refreshDriveUi();
  }, 10000);
}

/** Back up right away from a tap (logs in again if Google's login expired). */
async function driveSyncTap() {
  try {
    await driveSignIn();
    await driveBackupNow();
    toast(t('drive_done'));
  } catch (e) {
    toast(driveErrorText(e));
  }
  refreshDriveUi();
}

function refreshDriveUi() {
  const { name } = currentRoute();
  if (name === 'home' || name === 'settings') render();
}

function driveErrorText(e) {
  const m = (e && e.message) || '';
  if (m === 'no_client_id') return t('drive_need_id');
  if (m === 'offline' || !navigator.onLine) return t('drive_offline');
  if (/popup|access_denied/.test(m)) return t('drive_cancelled');
  return t('drive_failed');
}

/* ---------- connect / restore / disconnect ---------- */

async function driveConnect() {
  try {
    await driveSignIn();
    const about = await driveUser();
    const u = (about && about.user) || {};
    db.settings.drive = { email: u.emailAddress || 'Google', name: u.displayName || '', last: 0, changed: Date.now() };
    saveDb(true);
    // A backup may already exist (e.g. new phone). Offer it before overwriting anything.
    const files = await driveList();
    const main = files.find(f => f.name === DRIVE_MAIN);
    if (main) {
      const when = new Date(main.modifiedTime);
      const localEmpty = !db.transactions.length && !db.debts.length;
      if (confirm(t(localEmpty ? 'drive_found_restore' : 'drive_found_choice', { d: when.toLocaleString(LANG === 'bn' ? 'bn-BD' : 'en-GB') }))) {
        await driveRestore(main.id, true);
        return;
      }
    }
    await driveBackupNow();
    toast(t('drive_connected'));
  } catch (e) {
    toast(driveErrorText(e));
  }
  render();
}

async function driveRestore(fileId, skipConfirm) {
  try {
    await driveSignIn();
    if (!skipConfirm && !confirm(t('restore_confirm'))) return;
    const data = await driveDownload(fileId);
    applyRestoredData(data);
    db.settings.drive.last = Date.now();
    db.settings.drive.changed = db.settings.drive.last;
    saveDb(true);
    closeSheet();
    toast(t('restored'));
  } catch (e) {
    toast(driveErrorText(e));
  }
  render();
}

async function openDriveBackups() {
  try {
    await driveSignIn();
    const files = (await driveList()).sort((a, b) => b.modifiedTime.localeCompare(a.modifiedTime));
    const body = openSheet(t('drive_restore'), files.length ? `
      <p class="hint">${t('drive_restore_hint')}</p>
      <div class="card list">${files.map(f => `<button class="row" data-drive-file="${esc(f.id)}">
        <span class="bubble">${ICON.download}</span>
        <span class="row-main"><b>${f.name === DRIVE_MAIN ? t('drive_latest') : fmtDate(f.name.slice(10, 20), true)}</b>
        <small>${esc(new Date(f.modifiedTime).toLocaleString(LANG === 'bn' ? 'bn-BD' : 'en-GB'))} · ${num(Math.round((Number(f.size) || 0) / 1024), 0)} KB</small></span></button>`).join('')}</div>`
      : emptyState(t('nothing_yet')));
    body.addEventListener('click', e => { const b = e.target.closest('[data-drive-file]'); if (b) driveRestore(b.dataset.driveFile); });
  } catch (e) {
    toast(driveErrorText(e));
  }
}

function driveDisconnect() {
  if (drive.token && window.google && google.accounts && google.accounts.oauth2) {
    try { google.accounts.oauth2.revoke(drive.token, () => {}); } catch (e) { /* ignore */ }
  }
  drive.token = null; drive.expires = 0;
  db.settings.drive = null;
  afterChange(t('saved'));
}

/* Try a last backup when the app goes to the background. */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && drivePending() && driveTokenValid() && navigator.onLine) {
    clearTimeout(drive.timer);
    driveBackupNow().catch(() => {});
  }
});
