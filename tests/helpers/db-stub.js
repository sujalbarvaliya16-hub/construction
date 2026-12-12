// In-memory replacement for src/data/db.js, injected by tests/helpers/loader.js.
// It mirrors the full public export surface of the real module so code that is
// written against the browser store (txnLogic.js, reports, pages) runs under Node
// without touching localStorage, Supabase or the API.
//
// The store is Map-backed and deterministic: inserts get stable ids (t-1, t-2, ...)
// instead of randomUUID, so assertions and snapshots stay stable.
import { TABLES } from '../../src/data/tables.js';
import { buildSeedData } from '../../src/data/seed.js';

// Structured clone of plain JSON data. Mirrors what localStore gets back from
// localStorage (a fresh object graph on every read), which keeps callers from
// accidentally mutating the stored rows.
const clone = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

// table name -> array of rows
const store = new Map();
const resetStore = () => {
  store.clear();
  for (const table of TABLES) store.set(table, []);
};
resetStore();

let idCounter = 0;
const nextId = () => `t-${++idCounter}`;

function bucket(table) {
  if (!store.has(table)) store.set(table, []);
  return store.get(table);
}

export const db = {
  name: 'test',

  async list(table) {
    return clone(bucket(table));
  },

  async get(table, id) {
    const row = bucket(table).find((r) => r.id === id);
    return row ? clone(row) : null;
  },

  async insert(table, row) {
    const rows = bucket(table);
    // Same shape as localStore: an explicit row.id wins, otherwise we mint one.
    const created = { id: nextId(), ...clone(row) };
    rows.push(created);
    return clone(created);
  },

  async update(table, id, patch) {
    const rows = bucket(table);
    const i = rows.findIndex((r) => r.id === id);
    if (i === -1) return null;
    // A new object (like localStore), never a mutation of the stored row.
    rows[i] = { ...rows[i], ...clone(patch) };
    return clone(rows[i]);
  },

  async remove(table, id) {
    store.set(table, bucket(table).filter((r) => r.id !== id));
  },

  // Bulk replace, used by the seeder / test setup.
  async replaceAll(table, rows) {
    store.set(table, clone(Array.isArray(rows) ? rows : []));
  },

  // No argument -> "is the whole database empty" (checked via projects, exactly
  // like localStore). With a table -> that table is empty.
  async isEmpty(table) {
    if (table) return bucket(table).length === 0;
    return bucket('projects').length === 0;
  },

  async clear() {
    resetStore();
    idCounter = 0;
  },
};

// A brand-new database starts clean, exactly like the real module.
export function buildStarterData() {
  const seed = buildSeedData();
  return {
    company: seed.company,
    users: seed.users.slice(0, 1),
    cost_codes: seed.cost_codes,
    bank_accounts: seed.bank_accounts.filter((b) => b.type === 'Cash'),
  };
}

export async function ensureData() {
  if (!(await db.isEmpty())) return;
  const data = buildStarterData();
  for (const t of TABLES) await db.replaceAll(t, data[t] || []);
  notifyChange('*');
}

export async function resetDemoData() {
  const data = buildSeedData();
  for (const t of TABLES) await db.replaceAll(t, data[t] || []);
  notifyChange('*');
}

// Guarded so the same module works under Node (no window) and in the browser.
export function notifyChange(table) {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('bl:data', { detail: { table } }));
  }
}

export async function createRow(table, row) {
  const r = await db.insert(table, row);
  notifyChange(table);
  return r;
}

export async function updateRow(table, id, patch) {
  const r = await db.update(table, id, patch);
  notifyChange(table);
  return r;
}

// Deleting keeps a copy in delete_logs, so it can be restored from the Delete Logs page.
const LABEL_KEYS = ['txn_no', 'wo_no', 'mom_no', 'name', 'title', 'mr_no', 'po_no', 'grn_no', 'req_no', 'date'];

export async function deleteRow(table, id, { log = true } = {}) {
  const row = log && table !== 'delete_logs' ? await db.get(table, id) : null;
  await db.remove(table, id);
  if (row) {
    const key = LABEL_KEYS.find((k) => row[k]);
    await db.insert('delete_logs', {
      table_name: table,
      row_id: id,
      label: key ? String(row[key]) : id,
      data: row,
      deleted_at: new Date().toISOString(),
      deleted_by: currentUserName(),
    });
    notifyChange('delete_logs');
  }
  notifyChange(table);
}

export async function restoreDeleted(log) {
  await db.insert(log.table_name, log.data);
  await db.remove('delete_logs', log.id);
  notifyChange(log.table_name);
  notifyChange('delete_logs');
}

export function currentUserName() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('bl.user') : null;
    return JSON.parse(raw)?.name || 'Rakesh Sathvara';
  } catch {
    return 'Rakesh Sathvara';
  }
}

// Whole database as one object (backup / restore in Settings).
export async function exportAll() {
  const out = {};
  for (const t of TABLES) out[t] = await db.list(t);
  return out;
}

export async function importAll(data) {
  for (const t of TABLES) await db.replaceAll(t, Array.isArray(data[t]) ? data[t] : []);
  notifyChange('*');
}

// Loads several tables at once and builds id lookups, for the reports.
export async function loadTables(names) {
  const lists = await Promise.all(names.map((n) => db.list(n)));
  const out = {};
  names.forEach((n, i) => {
    out[n] = lists[i];
    out[n + 'ById'] = Object.fromEntries(lists[i].map((r) => [r.id, r]));
  });
  return out;
}

// ---------------------------------------------------------------------------
// Test-only helpers (not exported by the real db.js).
// ---------------------------------------------------------------------------

// Clear every table and restart the deterministic id counter.
export function reset() {
  resetStore();
  idCounter = 0;
}

// Replace the whole database with `{ table: rows }` and restart counters so the
// first insert after seeding is always t-1.
export function seed(tables = {}) {
  reset();
  for (const [table, rows] of Object.entries(tables)) {
    store.set(table, clone(Array.isArray(rows) ? rows : []));
  }
}
