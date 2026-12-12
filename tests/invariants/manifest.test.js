// Cross-file manifest invariants: the table list, the server mirror, the SQL
// schema and the transaction/report catalogs must all agree with the source.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { TABLES } from '../../src/data/tables.js';
import { TXN_TYPES, TXN_GROUPS, TXN_CATEGORIES } from '../../src/data/domain.js';
import { REPORTS, GROUPS } from '../../src/reports/registry.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');

const KNOWN_TABLES = [
  'company',
  'users',
  'parties',
  'projects',
  'cost_codes',
  'bank_accounts',
  'transactions',
  'tasks',
  'progress_entries',
  'measurements',
  'materials',
  'material_requests',
  'purchase_orders',
  'material_receipts',
  'material_usage',
  'attendance',
  'inspections',
  'payment_requests',
  'work_orders',
  'library_items',
  'delete_logs',
];

test('TABLES is the exact 21-name table set', () => {
  assert.equal(TABLES.length, 21);
  assert.equal(new Set(TABLES).size, 21);
  assert.deepEqual([...TABLES].sort(), [...KNOWN_TABLES].sort());
});

test('catalog sizes: 16 transaction types, 51 reports, 10 groups', () => {
  assert.equal(TXN_TYPES.length, 16);
  assert.equal(REPORTS.length, 51);
  assert.equal(GROUPS.length, 10);
});

// ---------------------------------------------------------------------------
// Server table mirror (server/index.js `new Set([...])`)
// ---------------------------------------------------------------------------
test('server table set equals TABLES', () => {
  const source = readFileSync(path.join(ROOT, 'server', 'index.js'), 'utf8');
  const match = /const\s+TABLES\s*=\s*new\s+Set\s*\(\s*\[([\s\S]*?)\]\s*\)/.exec(source);
  assert.ok(match, 'found the TABLES set literal in server/index.js');
  const serverTables = new Set([...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
  assert.deepEqual([...serverTables].sort(), [...TABLES].sort());
});

// ---------------------------------------------------------------------------
// SQL schema (supabase/schema.sql) is a superset of TABLES
// ---------------------------------------------------------------------------
test('schema.sql covers every app table (and may keep legacy tables)', () => {
  const sql = readFileSync(path.join(ROOT, 'supabase', 'schema.sql'), 'utf8');
  const schemaTables = new Set();
  for (const m of sql.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([a-zA-Z_][a-zA-Z0-9_]*)/gi)) {
    schemaTables.add(m[1].toLowerCase());
  }
  assert.ok(schemaTables.size >= TABLES.length, 'schema has at least as many tables as TABLES');
  for (const table of TABLES) {
    assert.ok(schemaTables.has(table), `schema.sql defines "${table}"`);
  }
  // Legacy tables still present in the schema (informational invariant).
  assert.ok(schemaTables.has('todos'), 'legacy todos table is still declared');
  assert.ok(schemaTables.has('leads'), 'legacy leads table is still declared');
});

// ---------------------------------------------------------------------------
// Report table dependencies
// ---------------------------------------------------------------------------
test('every report only reads tables that exist in TABLES', () => {
  for (const r of REPORTS) {
    assert.ok(Array.isArray(r.tables), `${r.id}: tables is an array`);
    for (const table of r.tables) {
      assert.ok(TABLES.includes(table), `${r.id}: unknown table "${table}"`);
    }
  }
});

// ---------------------------------------------------------------------------
// Transaction type catalog
// ---------------------------------------------------------------------------
test('transaction types and prefixes are unique with valid category/group', () => {
  const types = TXN_TYPES.map((t) => t.type);
  const prefixes = TXN_TYPES.map((t) => t.prefix);
  assert.equal(new Set(types).size, TXN_TYPES.length, 'transaction types are unique');
  assert.equal(new Set(prefixes).size, TXN_TYPES.length, 'transaction prefixes are unique');

  for (const t of TXN_TYPES) {
    assert.equal(typeof t.type, 'string');
    assert.ok(t.type.length > 0, 'type is non-empty');
    assert.equal(typeof t.prefix, 'string');
    assert.ok(t.prefix.length > 0, `${t.type}: prefix is non-empty`);
    assert.ok(TXN_CATEGORIES.includes(t.category), `${t.type}: category "${t.category}" is valid`);
    assert.ok(TXN_GROUPS.includes(t.group), `${t.type}: group "${t.group}" is valid`);
  }
});
