// Definition-level tests for all report definitions and the registry.
// These do not touch the UI or the datastore: they build every report against a
// hand-written empty fixture and against the deterministic demo seed.
import test from 'node:test';
import assert from 'node:assert/strict';

import { paymentReports } from '../../src/reports/defs/payments.js';
import { partyReports } from '../../src/reports/defs/parties.js';
import { salesReports } from '../../src/reports/defs/sales.js';
import { expenseReports } from '../../src/reports/defs/expense.js';
import { progressReports } from '../../src/reports/defs/progress.js';
import { materialReports } from '../../src/reports/defs/materials.js';
import { extraReports } from '../../src/reports/defs/extra.js';
import { REPORTS, GROUPS } from '../../src/reports/registry.js';
import { TABLES } from '../../src/data/tables.js';
import { summarize } from '../../src/reports/engine.js';
import { buildSeedData } from '../../src/data/seed.js';
import { emptyData, withLookups } from '../helpers/fixtures.js';
import { freezeDate } from '../helpers/clock.js';

// Module order matters: it mirrors the spread order in src/reports/registry.js.
const MODULES = [
  ['payments', paymentReports, 6],
  ['parties', partyReports, 3],
  ['sales', salesReports, 4],
  ['expense', expenseReports, 4],
  ['progress', progressReports, 10],
  ['materials', materialReports, 8],
  ['extra', extraReports, 16],
];

const COLUMN_TYPES = ['text', 'money', 'number', 'percent', 'date', 'status', 'progress'];
const CHART_KINDS = ['bars', 'columns', 'pair', 'diverging'];
const NUMERIC_TYPES = ['money', 'number', 'percent', 'progress'];

const CORE_REPORTS = [
  'company-transactions',
  'company-sales',
  'company-expense',
  'party-ledger',
  'task-report',
  'material-stock',
];

// Walk a plain-data value and fail on any non-finite number.
function assertFiniteDeep(value, ctx, seen = new Set()) {
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${ctx}: non-finite number ${value}`);
    return;
  }
  if (value === null || typeof value !== 'object') return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertFiniteDeep(v, `${ctx}[${i}]`, seen));
    return;
  }
  for (const [k, v] of Object.entries(value)) assertFiniteDeep(v, `${ctx}.${k}`, seen);
}

// Validate one built report against the report contract, on any fixture.
function validateOutput(report, rows, label) {
  assert.ok(Array.isArray(rows), `${report.id}: build() must return an array on ${label}`);
  rows.forEach((row, i) => assertFiniteDeep(row, `${report.id} row ${i} (${label})`));

  const cards = typeof report.cards === 'function' ? report.cards(rows) : [];
  assert.ok(Array.isArray(cards), `${report.id}: cards() must return an array on ${label}`);
  cards.forEach((card, i) => {
    assert.equal(typeof card.format, 'string', `${report.id}: card ${i} has a format`);
    assert.ok(card.value === null || Number.isFinite(card.value), `${report.id}: card ${i} value must be null or finite on ${label}`);
  });

  const charts = typeof report.charts === 'function' ? report.charts(rows) : [];
  assert.ok(Array.isArray(charts), `${report.id}: charts() must return an array on ${label}`);
  charts.forEach((chart, ci) => {
    assert.equal(typeof chart.title, 'string', `${report.id}: chart ${ci} has a title`);
    assert.ok(CHART_KINDS.includes(chart.kind), `${report.id}: chart ${ci} kind "${chart.kind}" is valid`);
    assert.ok(Array.isArray(chart.items), `${report.id}: chart ${ci} items must be an array`);
    chart.items.forEach((item, ii) => {
      assert.ok('label' in item || 'ym' in item, `${report.id}: chart ${ci} item ${ii} has label|ym`);
      const numeric = ['value', 'a', 'b'].filter((k) => k in item);
      assert.ok(numeric.length > 0, `${report.id}: chart ${ci} item ${ii} has value|a|b`);
      for (const k of numeric) {
        assert.ok(Number.isFinite(item[k]), `${report.id}: chart ${ci} item ${ii}.${k} must be finite`);
      }
    });
  });

  if (report.summary) {
    const summaryRows = summarize(rows, report.summary.group, report.summary.fields);
    assert.ok(Array.isArray(summaryRows), `${report.id}: summary produced rows`);
    summaryRows.forEach((sr, i) => {
      assertFiniteDeep(sr, `${report.id} summary row ${i} (${label})`);
      for (const col of report.summary.columns) {
        if (NUMERIC_TYPES.includes(col.type)) {
          assert.ok(Number.isFinite(sr[col.key]), `${report.id}: summary cell ${col.key} finite on ${label}`);
        }
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Registry invariants
// ---------------------------------------------------------------------------
test('registry: 51 unique reports across 10 non-empty groups', () => {
  const ids = REPORTS.map((r) => r.id);
  assert.equal(REPORTS.length, 51);
  assert.equal(new Set(ids).size, 51, 'report ids are unique');

  const groupIds = GROUPS.map((g) => g.id);
  assert.equal(GROUPS.length, 10);
  assert.equal(new Set(groupIds).size, 10, 'group ids are unique');

  const counts = Object.fromEntries(groupIds.map((id) => [id, 0]));
  for (const r of REPORTS) {
    assert.ok(groupIds.includes(r.group), `${r.id} has a known group (${r.group})`);
    counts[r.group] += 1;
  }
  for (const id of groupIds) assert.ok(counts[id] > 0, `group ${id} has at least one report`);
  assert.equal(Object.values(counts).reduce((a, b) => a + b, 0), 51);
});

test('registry: the seven def modules cover every report with the expected counts', () => {
  assert.deepEqual(
    MODULES.map(([, reports]) => reports.length),
    [6, 3, 4, 4, 10, 8, 16]
  );
  for (const [name, reports] of MODULES) {
    for (const r of reports) assert.equal(typeof r, 'object', `${name} exports report objects`);
  }

  const moduleIds = MODULES.flatMap(([, reports]) => reports.map((r) => r.id));
  assert.deepEqual(moduleIds, REPORTS.map((r) => r.id), 'registry order matches module exports');
  assert.deepEqual(
    [...new Set(moduleIds)].sort(),
    [...new Set(REPORTS.map((r) => r.id))].sort(),
    'module union equals registry ids'
  );
});

// ---------------------------------------------------------------------------
// Per-report shape
// ---------------------------------------------------------------------------
test('every report has a valid shape', () => {
  for (const r of REPORTS) {
    assert.equal(typeof r.id, 'string', 'id is a string');
    assert.ok(r.id.length > 0, 'id is non-empty');
    assert.equal(typeof r.group, 'string', `${r.id}: group is a string`);
    assert.equal(typeof r.title, 'string', `${r.id}: title is a string`);
    assert.ok(r.title.length > 0, `${r.id}: title is non-empty`);
    assert.equal(typeof r.build, 'function', `${r.id}: build is a function`);

    assert.ok(Array.isArray(r.columns) && r.columns.length > 0, `${r.id}: columns is a non-empty array`);
    const colKeys = r.columns.map((c) => c.key);
    assert.equal(new Set(colKeys).size, colKeys.length, `${r.id}: column keys are unique`);
    for (const c of r.columns) {
      assert.equal(typeof c.key, 'string', `${r.id}: column key is a string`);
      assert.equal(typeof c.label, 'string', `${r.id}: column label is a string`);
      assert.ok(COLUMN_TYPES.includes(c.type), `${r.id}: column ${c.key} type "${c.type}" is valid`);
    }

    assert.ok(Array.isArray(r.filters), `${r.id}: filters is an array`);
    const filterKeys = r.filters.map((f) => f.key);
    assert.equal(new Set(filterKeys).size, filterKeys.length, `${r.id}: filter keys are unique`);
    for (const f of r.filters) {
      assert.equal(typeof f.key, 'string', `${r.id}: filter key is a string`);
      assert.ok(f.type === 'date' || f.type === 'select', `${r.id}: filter ${f.key} type is date|select`);
    }

    assert.ok(Array.isArray(r.tables) && r.tables.length > 0, `${r.id}: tables is a non-empty array`);
    for (const table of r.tables) {
      assert.ok(TABLES.includes(table), `${r.id}: table "${table}" is in TABLES`);
    }

    const sort = r.defaultSort || r.summary?.defaultSort;
    assert.ok(sort && typeof sort.key === 'string', `${r.id}: has a default sort`);
    const sortColumns = r.defaultSort ? r.columns : r.summary.columns;
    assert.ok(
      sortColumns.some((c) => c.key === sort.key),
      `${r.id}: sort key "${sort.key}" exists in the relevant columns`
    );

    if (r.summary) {
      assert.ok(Array.isArray(r.summary.columns) && r.summary.columns.length > 0, `${r.id}: summary columns exist`);
      for (const c of r.summary.columns) {
        assert.ok(COLUMN_TYPES.includes(c.type), `${r.id}: summary column ${c.key} type "${c.type}" is valid`);
      }
      if (r.summary.defaultSort) {
        const s = r.summary.defaultSort;
        assert.ok(
          r.summary.columns.some((c) => c.key === s.key),
          `${r.id}: summary sort key "${s.key}" exists in summary columns`
        );
      }
    }
  }
});

// ---------------------------------------------------------------------------
// Build on empty fixture
// ---------------------------------------------------------------------------
test('every report builds on an empty fixture', async (t) => {
  const empty = withLookups(emptyData());
  for (const r of REPORTS) {
    await t.test(r.id, () => {
      let rows;
      try {
        rows = r.build(empty);
      } catch (err) {
        assert.fail(`${r.id} threw on empty fixture: ${err && err.message}`);
      }
      validateOutput(r, rows, 'empty');
    });
  }
});

// ---------------------------------------------------------------------------
// Build on the real demo seed
// ---------------------------------------------------------------------------
test('every report builds on the demo seed data', async (t) => {
  freezeDate(t, '2026-06-15');
  const seed = withLookups(buildSeedData());

  const outputs = new Map();
  for (const r of REPORTS) {
    try {
      outputs.set(r.id, r.build(seed));
    } catch (err) {
      outputs.set(r.id, err instanceof Error ? err : new Error(String(err)));
    }
  }

  for (const r of REPORTS) {
    await t.test(r.id, () => {
      const rows = outputs.get(r.id);
      assert.ok(!(rows instanceof Error), `${r.id} threw on seed: ${rows && rows.message}`);
      validateOutput(r, rows, 'seed');
    });
  }

  await t.test('core reports produce rows on seed data', () => {
    for (const id of CORE_REPORTS) {
      const rows = outputs.get(id);
      assert.ok(Array.isArray(rows), `${id} built`);
      assert.ok(rows.length > 0, `${id} has at least one row on seed data`);
    }
  });
});
