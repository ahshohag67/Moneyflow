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
| `style.css` | ClayFlow design (claymorphism) + the 3 themes |


## v2.10
One ledger card per person with a small Dilam/Nilam sheet; account types (Card, Crypto) and per-account hide on Home; per-place hide balances; currency list; English default with language in Settings; optional time on transactions; suggested categories and emoji picker; budget card on Home; import column fixing; 3-step delete; Reports: week, custom range, comparison.


## v2.11
ClayFlow design from the Design Notebook: soft raised/sunken clay look on every screen. Sepia (default) and Night are the Notebook themes; Black keeps its own colours with the same design. The top header bar is gone (each screen starts with its big title); theme is changed in Settings.


## v2.12
Themes: only Sepia, Night and Black are kept (older saved themes move to the nearest one). Clearer names: Transactions, Dena-Paona, Goals, Savings rate, Net dues, Adjust balance, New account / New recurring; BN: ক্যাশ (not নগদ), বকেয়া, অবশিষ্ট, ক্যাটাগরি everywhere. The Categories screen shows "Quick add" again (it was hidden by a duplicate text key). Tuition and Salami income categories say what they are; some suggested categories got their own icons.


## v2.13
Usability and fixes: "Wrong PIN" now stays until you type again; bigger tap areas (44px) for buttons, period chips and the ⓘ button; period chips fade at the edge when more are hidden; better text contrast in all three themes; first-run guide to set the starting balance (so the first expense does not show a negative Cash); every empty screen has its own text and a button; Settings grouped into Look, Money and dates, Privacy, Data & backup; more careful escaping in the printed statement and lock screen; unused text removed.
