// Browser localStorage implementation of the data store.
// Same async interface as supabaseStore.js, so the rest of the app does not care which one runs.
import { TABLES } from '../tables.js';

const PREFIX = 'bl.db.';

function read(table) {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + table)) || [];
  } catch {
    return [];
  }
}

function write(table, rows) {
  localStorage.setItem(PREFIX + table, JSON.stringify(rows));
}

function newId() {
  return crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export const localStore = {
  name: 'local',

  async list(table) {
    return read(table);
  },

  async get(table, id) {
    return read(table).find((r) => r.id === id) || null;
  },

  async insert(table, row) {
    const rows = read(table);
    const created = { id: newId(), ...row };
    rows.push(created);
    write(table, rows);
    return created;
  },

  async update(table, id, patch) {
    const rows = read(table);
    const i = rows.findIndex((r) => r.id === id);
    if (i === -1) return null;
    rows[i] = { ...rows[i], ...patch };
    write(table, rows);
    return rows[i];
  },

  async remove(table, id) {
    write(table, read(table).filter((r) => r.id !== id));
  },

  // Bulk replace, used by the demo-data seeder.
  async replaceAll(table, rows) {
    write(table, rows);
  },

  async isEmpty() {
    return read('projects').length === 0;
  },

  async clear() {
    TABLES.forEach((t) => localStorage.removeItem(PREFIX + t));
  },
};
