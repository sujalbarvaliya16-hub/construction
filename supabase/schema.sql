-- Supabase / Postgres schema for the construction app.
-- The app's localStorage store uses exactly these table and column names,
-- so switching VITE_DATA_SOURCE to "supabase" needs no code changes.
-- Run this in the Supabase SQL editor, then load data the same shape as src/data/seed.js.

create extension if not exists "pgcrypto";

create table company (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  phone text,
  gstin text
);

create table users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  role text
);

create table parties (
  id uuid primary key default gen_random_uuid(),
  pid text unique,                 -- e.g. PID-42
  name text not null,
  type text not null,              -- Client | Staff | Worker | Investor | Labour Contractor | Contractor | Material Supplier | Equipment Supplier | Other Vendor
  phone text,
  opening_balance numeric default 0
);

create table projects (
  id uuid primary key default gen_random_uuid(),
  code text unique,
  name text not null,
  client_id uuid references parties(id),
  location text,
  status text default 'Ongoing',   -- Ongoing | Completed | On Hold
  start_date date,
  end_date date,
  budget numeric default 0,
  worker_ids jsonb
);

create table cost_codes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  parent_id uuid references cost_codes(id)
);

create table bank_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text                        -- Cash | Bank
);

create table transactions (
  id uuid primary key default gen_random_uuid(),
  txn_no text,
  type text not null,              -- Payment In | Payment Out | Sales Invoice | Material Sales | Material Purchase | Material Return | Sub Con Bill | Other Expense | Equipment Expense | Debit Note | Credit Note | Journal Entry
  category text not null,          -- Payment | Sales | Expense | Adjustment
  date date not null,
  project_id uuid references projects(id),
  party_id uuid references parties(id),
  cost_code_id uuid references cost_codes(id),
  sub_cost_code_id uuid references cost_codes(id),
  bank_account_id uuid references bank_accounts(id),
  created_by uuid references users(id),
  created_at timestamptz default now(),
  description text,
  document_no text,
  reference_no text,
  payment_method text,             -- Cash | Bank Transfer | Cheque | UPI
  items jsonb default '[]',        -- [{name, qty, unit, rate, amount, task_id}]
  subtotal numeric default 0,
  tax numeric default 0,
  discount numeric default 0,
  deduction numeric default 0,
  retention numeric default 0,
  amount numeric not null,         -- net amount
  settled_amount numeric default 0,
  status text                      -- Paid | Unpaid | Partly Paid
);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id),
  name text not null,
  unit text,
  boq_qty numeric default 0,
  rate numeric default 0,
  done_qty numeric default 0,
  billed_qty numeric default 0,
  start_date date,
  end_date date,
  actual_end_date date,
  status text,                     -- Not Started | In Progress | Completed
  budget_labour numeric default 0,
  budget_material numeric default 0,
  actual_labour numeric default 0,
  actual_material numeric default 0
);

create table progress_entries (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id),
  task_id uuid references tasks(id),
  date date not null,
  qty numeric default 0,
  workers int default 0,
  remarks text,
  created_by uuid references users(id)
);

create table measurements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id),
  task_id uuid references tasks(id),
  date date not null,
  description text,
  location text,
  nos numeric default 1,
  length numeric, width numeric, height numeric,
  qty numeric not null,
  unit text
);

create table materials (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  unit text,
  category text
);

create table material_requests (
  id uuid primary key default gen_random_uuid(),
  mr_no text,
  project_id uuid references projects(id),
  date date not null,
  requested_by uuid references users(id),
  status text,                     -- Pending | Approved | Rejected | Ordered
  items jsonb default '[]'         -- [{material_id, qty, approved_qty}]
);

create table purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_no text,
  project_id uuid references projects(id),
  vendor_id uuid references parties(id),
  date date not null,
  status text,                     -- Open | Partly Received | Received | Cancelled
  items jsonb default '[]'         -- [{material_id, qty, rate, received_qty}]
);

create table material_receipts (
  id uuid primary key default gen_random_uuid(),
  grn_no text,
  project_id uuid references projects(id),
  vendor_id uuid references parties(id),
  po_id uuid references purchase_orders(id),
  date date not null,
  billed boolean default false,
  items jsonb default '[]'         -- [{material_id, qty, rate}]
);

create table material_usage (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id),
  task_id uuid references tasks(id),
  material_id uuid references materials(id),
  date date not null,
  qty numeric not null
);

create table attendance (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id),
  task_id uuid references tasks(id),
  worker_id uuid references parties(id),
  date date not null,
  status text,                     -- Present | Half Day | Absent
  hours numeric,
  wage numeric,
  note text
);

create table todos (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id),
  title text not null,
  assignee_id uuid references users(id),
  priority text,                   -- Low | Medium | High
  status text,                     -- Open | In Progress | Done
  due_date date,
  created_at timestamptz default now(),
  completed_at timestamptz
);

create table inspections (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references projects(id),
  date date not null,
  inspector_id uuid references users(id),
  area text,
  checks_total int,
  checks_passed int,
  result text,                     -- Passed | Failed | Needs Rework
  remarks text
);

create table leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  location text,
  source text,
  status text,                     -- New | Contacted | Site Visit | Quotation Sent | Negotiation | Won | Lost
  value numeric default 0,
  converted boolean default false,  -- true once turned into a client + project
  assignee_id uuid references users(id),
  created_at timestamptz default now()
);

create table payment_requests (
  id uuid primary key default gen_random_uuid(),
  req_no text,
  project_id uuid references projects(id),
  party_id uuid references parties(id),
  requested_by uuid references users(id),
  date date not null,
  amount numeric not null,
  purpose text,
  status text                      -- Pending | Approved | Paid | Rejected
);

-- ---------------------------------------------------------------
-- Added for: all transaction types, advance settlement, sub-contractor
-- work orders, measurement book, library lists and delete logs.
-- ---------------------------------------------------------------
alter table company add column if not exists logo text;            -- small image as data URL
alter table company add column if not exists terms text;           -- default invoice terms
alter table company add column if not exists bank_details text;
alter table parties add column if not exists address text;
alter table parties add column if not exists email text;
alter table parties add column if not exists bank_name text;
alter table parties add column if not exists account_no text;
alter table parties add column if not exists ifsc text;
alter table parties add column if not exists salary_type text default 'Daily';       -- Monthly | Daily | Hourly
alter table parties add column if not exists salary_amount numeric default 0;
alter table parties add column if not exists shift_start text;
alter table parties add column if not exists shift_end text;
alter table parties add column if not exists shift_hours numeric default 8;
alter table parties add column if not exists overtime_basis text default 'Fixed';    -- Fixed | Salary Based
alter table parties add column if not exists overtime_rate numeric default 0;
alter table parties add column if not exists designation text;
alter table parties add column if not exists employee_id text;
alter table parties add column if not exists leave_template text;
alter table parties add column if not exists cost_code_id uuid references cost_codes(id);
alter table projects add column if not exists pinned boolean default false;
alter table projects add column if not exists worker_ids jsonb;  -- explicit site roster; null = legacy (show all), [] = no workers
alter table transactions add column if not exists to_party_id uuid references parties(id);    -- party-to-party payment, journal entry
alter table transactions add column if not exists to_project_id uuid references projects(id); -- material transfer
alter table transactions add column if not exists work_order_id uuid;                          -- sub con bill
alter table transactions add column if not exists task_id uuid;                                -- tagged task
alter table transactions add column if not exists adjustments jsonb default '[]';              -- [{kind, name, amount}]
alter table transactions add column if not exists additional_charges numeric default 0;
alter table transactions add column if not exists round_off numeric default 0;
alter table transactions add column if not exists terms text;
alter table transactions add column if not exists gst_pct numeric default 0;
alter table transactions add column if not exists bill_id uuid references transactions(id);     -- payment settles this bill (null = advance)
alter table transactions add column if not exists split_from uuid;                               -- part of an advance adjusted to a bill
alter table transactions add column if not exists transfer_refs jsonb;                           -- material transfer: usage + receipt ids
alter table payment_requests add column if not exists work_order_id uuid;
alter table measurements add column if not exists work_order_id uuid;
alter table measurements add column if not exists wo_item_id text;
alter table measurements add column if not exists deduct boolean default false;
alter table attendance add column if not exists note text;  -- reason when Absent

create table if not exists work_orders (
  id uuid primary key default gen_random_uuid(),
  wo_no text, project_id uuid references projects(id), vendor_id uuid references parties(id),
  title text, date date, status text default 'Pending',   -- Pending / Approved
  gst numeric default 0, retention_pct numeric default 0, note text,
  items jsonb default '[]',        -- [{id, name, unit, qty, rate, task_id}]
  milestones jsonb default '[]',   -- [{id, name, percent, due_date, done}]
  created_at timestamptz default now()
);
create table if not exists library_items (
  id uuid primary key default gen_random_uuid(),
  kind text,      -- deduction, additional_charge, retention, rate, subcon_rate, material_category, workforce, progress
  name text, unit text, rate numeric, mode text, value numeric, hsn text, notes text
);
create table if not exists delete_logs (
  id uuid primary key default gen_random_uuid(),
  table_name text, row_id text, label text, data jsonb, deleted_at timestamptz default now(), deleted_by text
);
