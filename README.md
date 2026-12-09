# Shriji Construction – site & accounts app

React + Vite app for a construction company. Pages:

| Page | What you can do |
|---|---|
| Dashboard | Cash, to receive / to pay, this year's sales & expense, ongoing projects, items needing attention |
| Projects | Project cards; each project has Overview, Transactions (balance & margin cards), Sub-con (work orders, measurement book, bills), BOQ & Tasks, Daily progress, Materials, Attendance, Parties |
| Finance | Advance Paid / To Pay / To Receive / Advance Received cards, parties with status and statements, auto-adjust advance to bills, all transactions, payment requests (approve → pay), bank & cash accounts |
| Materials | Stock, requests → purchase orders → deliveries (GRN) → vendor bill |
| Team & Payroll | Weekly attendance sheet, monthly wages, pay workers |
| Reports | 50 reports (incl. advance & settlement, sub-con, GSTR-1/2, P&L, muster roll) with filters, charts and Excel / CSV / PDF export |
| Library | Master lists: parties, materials, cost codes, team, rate / sub-con rate / deduction / retention / charges lists |
| + Transaction | 16 types: Payment In/Out, Debit/Credit Note, Party to Party, Sales Invoice (pick BOQ items), Material Sales/Purchase/Return/Transfer, Sub Con Bill (from work order), Other/Equipment Expense, Journal Entry, I Paid/I Received. Measurement book per line, GST, discount, charges, deductions, retention, round off |
| Bill detail | Settled payments, balance due, adjust advance, edit, delete (restorable), download PDF / Excel / RA Bill / Proforma |
| Settings | Company details, backup / restore, reset demo data, how to move to Supabase |

## Run

```
npm install
npm run dev
```

Open http://localhost:5180

## Data

- **Now:** data is saved in the browser (localStorage). Demo data loads on first open; "Reset demo data" in the top bar reloads it.
- **Later (Supabase):**
  1. Run `supabase/schema.sql` in the Supabase SQL editor.
  2. Copy `.env.example` to `.env`, set `VITE_DATA_SOURCE=supabase` and your Supabase URL and anon key.
  No other code changes: both stores (`src/data/storage/`) have the same functions and table names.

## Where things are

| Path | What |
|---|---|
| `src/data/` | Data store (localStorage / Supabase), table list, demo data |
| `src/reports/engine.js` | Filters, date ranges, search, sort, totals, grouping (shared by every report) |
| `src/reports/defs/*.js` | One file per report group; each report = rows + columns + filters + cards + charts |
| `src/reports/registry.js` | Report groups and the full report list |
| `src/pages/` | One file per page (Dashboard, Projects, ProjectDetail, Finance, …) |
| `src/components/` | Shared UI (`ui.jsx`: page header, tabs, drawer forms, tables), transaction form, attendance sheet, report filters/charts |
| `src/data/domain.js` | Business rules: transaction types, money summary, stock, progress |
| `src/utils/export.js` | Excel and CSV export (PDF uses the browser's print → Save as PDF) |

## Adding a report

Add an object to one of `src/reports/defs/*.js` with `id, group, title, description, tables, build, columns, filters, cards, charts`
(optionally `summary` for a grouped table). It appears on the Reports page automatically.

## Going live

Frontend on **Vercel**, backend (`server/`) on **Render**, data in **Supabase**.
See [DEPLOY.md](DEPLOY.md) for every setting and environment variable.
