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
- **Settings** — language, theme, Bangla digits, week start, hide balance, PIN lock, JSON backup / restore, CSV export, printable statement (PDF)

Money rules: transfers, loans and balance fixes are never counted as income or expense. Balances are always recalculated from records.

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
| `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | App icons for installing on Android |
| `import.js` | CSV import (other apps / spreadsheets), duplicate check |
| `cashew.js` | Import from a Cashew backup (built-in SQLite reader, works offline) |
| `ui.js` | Formatting, bottom sheets, toasts, SVG charts, icons |
| `forms.js` | Add / edit forms |
| `pages.js` | Every screen |
| `app.js` | Start-up, routing, buttons, backup, PIN lock |
| `style.css` | Theme (matches ahshohag67.blogspot.com) |


## v2.10
One ledger card per person with a small Dilam/Nilam sheet; account types (Card, Crypto) and per-account hide on Home; per-place hide balances; currency list; English default with language in Settings; optional time on transactions; suggested categories and emoji picker; budget card on Home; import column fixing; 3-step delete; Reports: week, custom range, comparison.

## v2.11
`*` and `/` in the amount box; optional sounds (off by default, made by the browser, no files); in the Android app (Capacitor) Backup and CSV go through the phone's Share sheet; cleaner Bangla/English wording. build-apk.yml (separate file) goes to .github/workflows/ in the repo root.

## v2.14 (was called v2.12)
Reports: By account (in/out) and Balance at month end (last 6 months).
