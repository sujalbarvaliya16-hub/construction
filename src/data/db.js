// Picks the data store from VITE_DATA_SOURCE:
//   local    → this browser's localStorage (default, for demos)
//   api      → the backend on Render, which saves to Supabase (production)
//   supabase → straight to Supabase from the browser (needs Row Level Security policies)
import { localStore } from './storage/localStore.js';
import { supabaseStore } from './storage/supabaseStore.js';
import { apiStore } from './storage/apiStore.js';
import { cachedStore } from './storage/cachedStore.js';
import { TABLES } from './tables.js';
import { buildSeedData } from './seed.js';

const SOURCE = import.meta.env.VITE_DATA_SOURCE;
// Server stores sit behind a cache on this device: changes show at once and are sent in the background.
export const db = SOURCE === 'api' ? cachedStore(apiStore) : SOURCE === 'supabase' ? cachedStore(supabaseStore) : localStore;

// Loads the demo data the first time the app opens on this browser.
// On the server, a brand-new database also gets the demo data once, so every page has something to show.
// Use Settings → Backup / Restore to load your real data instead.
export async function ensureData() {
  if (await db.isEmpty()) await resetDemoData();
}

export async function resetDemoData() {
  const data = buildSeedData();
  for (const t of TABLES) await db.replaceAll(t, data[t] || []);
  notifyChange('*');
}

// Every screen listens for this event and reloads, so a change on one page shows everywhere.
export function notifyChange(table) {
  window.dispatchEvent(new CustomEvent('bl:data', { detail: { table } }));
}

// Use these (not db.* directly) when changing data from a page.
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
      table_name: table, row_id: id, label: key ? String(row[key]) : id, data: row,
      deleted_at: new Date().toISOString(), deleted_by: currentUserName(),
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
  try { return JSON.parse(localStorage.getItem('bl.user'))?.name || 'Rakesh Sathvara'; } catch { return 'Rakesh Sathvara'; }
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
