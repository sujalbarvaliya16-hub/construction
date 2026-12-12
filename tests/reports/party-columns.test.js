// Regression tests for the "Party name" + "Expense type" (txn_type) columns that were
// added across the party-bearing reports (plan Chunk 5). These are definition-level
// checks: they assert the columns exist in the registry AND that their keys actually
// match the keys produced by build() on the deterministic demo seed, so a column whose
// key does not exist in the built rows (i.e. a blank column) is caught.
import test from 'node:test';
import assert from 'node:assert/strict';

import { getReport } from '../../src/reports/registry.js';
import { ENTRY_COLUMNS, entryRows } from '../../src/reports/entries.js';
import { summarize } from '../../src/reports/engine.js';
import { buildSeedData } from '../../src/data/seed.js';
import { withLookups } from '../helpers/fixtures.js';
import { freezeDate } from '../helpers/clock.js';

// Report id -> added detail columns and the label each one must carry.
const DETAIL_EXPECT = {
  'cost-code-expense': { party: 'Party name', txn_type: 'Expense type' },
  'project-wise-expense-summary': { party: 'Party name', txn_type: 'Expense type' },
  'project-wise-sales-summary': { party: 'Client', txn_type: 'Type' },
  'po-summary': { vendor: 'Vendor' },
  'expense-deduction-retention': { party: 'Vendor', txn_type: 'Expense type' },
};

// Report id -> added summary columns and their labels.
const SUMMARY_EXPECT = {
  'cost-code-expense': { party: 'Party name', txn_type: 'Expense type' },
  'project-wise-expense-summary': { party: 'Party name' },
  'project-wise-sales-summary': { client: 'Client' },
};

const isFilled = (v) => v !== undefined && v !== null && v !== '';

// ---------------------------------------------------------------------------
// Registry: the added columns exist, are visible and keep unique keys.
// ---------------------------------------------------------------------------
test('registry: added party/txn_type columns are present, labelled and visible', async (t) => {
  for (const [id, expected] of Object.entries(DETAIL_EXPECT)) {
    await t.test(id, () => {
      const r = getReport(id);
      assert.ok(r, `${id} is in the registry`);

      const keys = r.columns.map((c) => c.key);
      assert.equal(new Set(keys).size, keys.length, `${id}: detail column keys are unique`);
      for (const [key, label] of Object.entries(expected)) {
        const c = r.columns.find((x) => x.key === key);
        assert.ok(c, `${id}: detail column "${key}" exists`);
        assert.equal(c.label, label, `${id}: detail column "${key}" label`);
        assert.ok(!c.hidden, `${id}: detail column "${key}" is visible`);
      }

      if (r.summary) {
        const sKeys = r.summary.columns.map((c) => c.key);
        assert.equal(new Set(sKeys).size, sKeys.length, `${id}: summary column keys are unique`);
        for (const [key, label] of Object.entries(SUMMARY_EXPECT[id] || {})) {
          const c = r.summary.columns.find((x) => x.key === key);
          assert.ok(c, `${id}: summary column "${key}" exists`);
          assert.equal(c.label, label, `${id}: summary column "${key}" label`);
          assert.ok(!c.hidden, `${id}: summary column "${key}" is visible`);
        }
      }
    });
  }
});

// ---------------------------------------------------------------------------
// Registry: the default sort keys of the touched reports are still valid.
// ---------------------------------------------------------------------------
test('registry: touched reports still have a default sort key in their columns', async (t) => {
  for (const id of Object.keys(DETAIL_EXPECT)) {
    await t.test(id, () => {
      const r = getReport(id);
      const sort = r.defaultSort || r.summary?.defaultSort;
      assert.ok(sort && typeof sort.key === 'string', `${id}: has a default sort`);
      const cols = r.defaultSort ? r.columns : r.summary.columns;
      assert.ok(cols.some((c) => c.key === sort.key), `${id}: sort key "${sort.key}" exists in its columns`);
    });
  }
});

// ---------------------------------------------------------------------------
// Key-match: the added keys are actually produced by build()/summarize() on the seed.
// ---------------------------------------------------------------------------
test('seed: added detail + summary columns match the built row keys', async (t) => {
  freezeDate(t, '2026-06-15');
  const seed = withLookups(buildSeedData());

  for (const [id, expected] of Object.entries(DETAIL_EXPECT)) {
    await t.test(id, () => {
      const r = getReport(id);
      const rows = r.build(seed);
      assert.ok(Array.isArray(rows) && rows.length > 0, `${id}: build() returns rows on seed data`);
      for (const key of Object.keys(expected)) {
        assert.ok(
          rows.some((row) => isFilled(row[key])),
          `${id}: at least one built row exposes "${key}"`
        );
      }

      if (r.summary && SUMMARY_EXPECT[id]) {
        const summaryRows = summarize(rows, r.summary.group, r.summary.fields);
        assert.ok(summaryRows.length > 0, `${id}: summarize() returns rows on seed data`);
        for (const key of Object.keys(SUMMARY_EXPECT[id])) {
          assert.ok(
            summaryRows.some((row) => isFilled(row[key])),
            `${id}: at least one summary row exposes "${key}"`
          );
        }
      }
    });
  }
});

// ---------------------------------------------------------------------------
// All entries view.
// ---------------------------------------------------------------------------
test('entries: Party name / Party type / Type columns are present and populated', async (t) => {
  freezeDate(t, '2026-06-15');
  const seed = withLookups(buildSeedData());

  const keys = ENTRY_COLUMNS.map((c) => c.key);
  assert.equal(new Set(keys).size, keys.length, 'ENTRY_COLUMNS keys are unique');

  for (const [key, label] of Object.entries({ party: 'Party name', party_type: 'Party type', txn_type: 'Type' })) {
    const c = ENTRY_COLUMNS.find((x) => x.key === key);
    assert.ok(c, `ENTRY_COLUMNS has "${key}"`);
    assert.equal(c.label, label, `ENTRY_COLUMNS "${key}" label`);
    assert.ok(!c.hidden, `ENTRY_COLUMNS "${key}" is visible`);
  }

  const rows = entryRows(seed, seed.transactions);
  assert.ok(rows.length > 0, 'entryRows() returns rows on seed data');
  for (const key of ['party', 'party_type', 'txn_type']) {
    assert.ok(
      rows.some((row) => isFilled(row[key])),
      `entryRows() exposes "${key}"`
    );
  }
});
