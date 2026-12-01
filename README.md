# MoneyFlow

Offline-first personal finance tracker (PWA) — টাকার শান্ত হিসাব.
Bangla / English, dark / light theme, made for Bangladesh (৳, bKash, Nagad, Rocket, Upay).

## Features
- **Home** — total balance (cash / bank / mobile banking / savings), income vs expense by period, savings rate, alerts, spending donut, recent transactions
- **Transactions** — income, expense, transfer (with bKash/Nagad charge), edit, duplicate, delete with undo, search, filters, sort. Amount box accepts sums like `120+35`
- **দেনা-পাওনা ledger** — per person: lent, borrowed, got back, paid back; partial payments, due dates, overdue status, running balance
- **Accounts** — cash, bank, bKash, Nagad, Rocket, Upay, savings; statement with running balance; fix balance; archive
- **Budget** — overall + per-category monthly limits, 80% / 100% alerts, last-month comparison
- **Savings goals**, **recurring transactions** (auto-record or reminder), **calendar**, **reports & insights**, **custom categories**
- **Smart (on-device, no AI service)** — auto category from the description, title autocomplete, alert when an expense is far above usual, expected month-end balance, habit insights
- **Google Drive backup** — sign in with Google; changes are backed up automatically to your own Drive (latest + last 10 days), restore on any phone
- **Settings** — language, theme, Bangla digits, week start, hide balance, PIN lock, JSON backup / restore, CSV export, printable statement (PDF)

Money rules: transfers, loans and balance fixes are never counted as income or expense. Balances are always recalculated from records.

## Google Drive auto backup — one-time setup (≈10 min)

1. Open https://console.cloud.google.com and sign in with your Gmail.
2. Top bar → project list → **New project** → name `MoneyFlow` → Create (make sure it is selected).
3. Search **Google Drive API** → **Enable**.
4. Menu → **Google Auth Platform** (older UI: *APIs & Services → OAuth consent screen*) → **Get started**:
   app name `MoneyFlow`, support email = your Gmail, Audience = **External**, contact email → Create.
5. **Audience → Test users → Add users** → add your own Gmail. (The app can stay in "Testing" — fine for personal use.)
6. **Clients → Create client** → type **Web application** → under **Authorized JavaScript origins** add
   `https://ahshohag67.github.io` (no slash at the end, no `/Moneyflow`) → Create → copy the **Client ID**.
7. In the app: আরও → সেটিংস → Google Drive ব্যাকআপ → paste the Client ID → সেভ → **Google দিয়ে লগইন**.
   If Google says "Google hasn't verified this app", tap **Continue** — it is your own app.

Tip: put the Client ID in `GOOGLE_CLIENT_ID` at the top of `drive.js` so it survives a data reset.
The Client ID is not a secret; it only works from the origin you allowed.

## Run
Open `index.html`, or serve the folder with any static server (needed for offline / install):

```
python3 -m http.server 8000
```

On GitHub: Settings → Pages → deploy from `main` branch.

Data from the old MoneyFlow (v0.1) is imported automatically on the same site, and old backup files can be restored from Settings.

## Code
| File | What it does |
|---|---|
| `i18n.js` | Bangla & English text |
| `store.js` | Data, saving, all money calculations, old-data import |
| `smart.js` | Auto category, unusual-expense alert, month-end forecast, habit insights |
| `drive.js` | Google sign-in + automatic Drive backup / restore |
| `ui.js` | Formatting, bottom sheets, toasts, SVG charts, icons |
| `forms.js` | Add / edit forms |
| `pages.js` | Every screen |
| `app.js` | Start-up, routing, buttons, backup, PIN lock |
| `style.css` | Theme (matches ahshohag67.blogspot.com) |
