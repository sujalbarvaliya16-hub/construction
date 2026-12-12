// Unit tests for the generic report engine (src/reports/engine.js).
// Everything here is pure; date logic is pinned with the shared clock helper.
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DATE_PRESETS,
  presetRange,
  emptyFilterState,
  filterOptions,
  applyFilters,
  activeFilterCount,
  sortRows,
  totals,
  sum,
  groupSum,
  groupPair,
  byMonth,
  summarize,
  daysBetween,
} from '../../src/reports/engine.js';
import { freezeDate } from '../helpers/clock.js';

// ---------------------------------------------------------------------------
// DATE_PRESETS
// ---------------------------------------------------------------------------
test('DATE_PRESETS exposes the ten expected ids in order', () => {
  const ids = DATE_PRESETS.map((p) => p.id);
  assert.deepEqual(ids, [
    'all',
    'today',
    'last7',
    'last30',
    'this_month',
    'last_month',
    'last3m',
    'last6m',
    'this_fy',
    'custom',
  ]);
  assert.equal(new Set(ids).size, 10);
  for (const p of DATE_PRESETS) assert.equal(typeof p.label, 'string');
});

// ---------------------------------------------------------------------------
// presetRange
// ---------------------------------------------------------------------------
test('presetRange before the April FY boundary (frozen 2026-03-15)', (t) => {
  freezeDate(t, '2026-03-15');
  assert.deepEqual(presetRange('all'), [null, null]);
  assert.deepEqual(presetRange('today'), ['2026-03-15', '2026-03-15']);
  assert.deepEqual(presetRange('last7'), ['2026-03-09', '2026-03-15']);
  assert.deepEqual(presetRange('last30'), ['2026-02-14', '2026-03-15']);
  assert.deepEqual(presetRange('this_month'), ['2026-03-01', '2026-03-15']);
  assert.deepEqual(presetRange('last_month'), ['2026-02-01', '2026-02-28']);
  assert.deepEqual(presetRange('last3m'), ['2025-12-15', '2026-03-15']);
  assert.deepEqual(presetRange('last6m'), ['2025-09-15', '2026-03-15']);
  // March is before April, so "this FY" is the one that started April 2025.
  assert.deepEqual(presetRange('this_fy'), ['2025-04-01', '2026-03-15']);
});

test('presetRange after the April FY boundary (frozen 2026-06-15)', (t) => {
  freezeDate(t, '2026-06-15');
  assert.deepEqual(presetRange('today'), ['2026-06-15', '2026-06-15']);
  assert.deepEqual(presetRange('last7'), ['2026-06-09', '2026-06-15']);
  assert.deepEqual(presetRange('last30'), ['2026-05-17', '2026-06-15']);
  assert.deepEqual(presetRange('this_month'), ['2026-06-01', '2026-06-15']);
  assert.deepEqual(presetRange('last_month'), ['2026-05-01', '2026-05-31']);
  assert.deepEqual(presetRange('last3m'), ['2026-03-15', '2026-06-15']);
  assert.deepEqual(presetRange('last6m'), ['2025-12-15', '2026-06-15']);
  // June is after April, so "this FY" started April 2026.
  assert.deepEqual(presetRange('this_fy'), ['2026-04-01', '2026-06-15']);
});

test('presetRange custom passes through and unknown falls back to all-time', () => {
  assert.deepEqual(presetRange('custom', '2026-01-01', '2026-01-31'), ['2026-01-01', '2026-01-31']);
  assert.deepEqual(presetRange('custom'), [null, null]);
  assert.deepEqual(presetRange('custom', '2026-02-01'), ['2026-02-01', null]);
  assert.deepEqual(presetRange('does-not-exist'), [null, null]);
});

// ---------------------------------------------------------------------------
// emptyFilterState / filterOptions / applyFilters / activeFilterCount
// ---------------------------------------------------------------------------
test('emptyFilterState seeds dates with a preset and selects with an empty array', () => {
  const def = {
    filters: [
      { key: 'date', type: 'date' },
      { key: 'start', type: 'date', defaultPreset: 'last30' },
      { key: 'status', type: 'select' },
    ],
  };
  assert.deepEqual(emptyFilterState(def), {
    date: { preset: 'all', from: '', to: '' },
    start: { preset: 'last30', from: '', to: '' },
    status: [],
  });
});

test('filterOptions dedupes, sorts and ignores blanks for select filters only', () => {
  const rows = [
    { status: 'B' },
    { status: 'A' },
    { status: 'A' },
    { status: 'C' },
    { status: '' },
    { status: null },
    { status: undefined },
  ];
  const def = { filters: [{ key: 'status', type: 'select' }, { key: 'date', type: 'date' }] };
  assert.deepEqual(filterOptions(rows, def), { status: ['A', 'B', 'C'] });
});

test('applyFilters filters by select, by date preset and by search', (t) => {
  freezeDate(t, '2026-06-15');
  const def = {
    filters: [
      { key: 'status', type: 'select' },
      { key: 'date', type: 'date' },
    ],
  };
  const rows = [
    { status: 'Paid', date: '2026-06-10', name: 'Alpha' },
    { status: 'Due', date: '2026-06-01', name: 'Beta' },
    { status: 'Paid', date: '2026-01-01', name: 'Gamma' },
  ];

  const paid = applyFilters(rows, def, { status: ['Paid'], date: { preset: 'all' } }, '', [{ key: 'name' }]);
  assert.deepEqual(paid.map((r) => r.name), ['Alpha', 'Gamma']);

  const recent = applyFilters(rows, def, { status: [], date: { preset: 'last7' } }, '', [{ key: 'name' }]);
  assert.deepEqual(recent.map((r) => r.name), ['Alpha']);

  const searched = applyFilters(rows, def, { status: [], date: { preset: 'all' } }, 'beta', [{ key: 'name' }]);
  assert.deepEqual(searched.map((r) => r.name), ['Beta']);

  const searchedAcross = applyFilters(rows, def, { status: [], date: { preset: 'all' } }, 'paid', [
    { key: 'name' },
    { key: 'status' },
  ]);
  assert.deepEqual(searchedAcross.map((r) => r.name), ['Alpha', 'Gamma']);

  const all = applyFilters(rows, def, { status: [], date: { preset: 'all' } }, '   ', [{ key: 'name' }]);
  assert.equal(all.length, 3);
});

test('applyFilters date range excludes rows with no date but keeps rows in range', () => {
  const def = { filters: [{ key: 'date', type: 'date' }] };
  const rows = [
    { date: '2026-06-10' },
    { date: null },
    { date: '2026-07-01' },
  ];
  const out = applyFilters(rows, def, { date: { preset: 'custom', from: '2026-06-01', to: '2026-06-30' } }, '', []);
  assert.deepEqual(out, [{ date: '2026-06-10' }]);
});

test('activeFilterCount counts non-default date presets and non-empty selects', () => {
  const def = {
    filters: [
      { key: 'd', type: 'date' },
      { key: 's', type: 'select' },
      { key: 't', type: 'select' },
    ],
  };
  assert.equal(activeFilterCount(def, { d: { preset: 'all' }, s: [], t: [] }), 0);
  assert.equal(activeFilterCount(def, { d: { preset: 'last30' }, s: ['a'], t: [] }), 2);
  assert.equal(activeFilterCount(def, { d: { preset: 'all' }, s: ['a', 'b'], t: ['x'] }), 2);
});

// ---------------------------------------------------------------------------
// sortRows
// ---------------------------------------------------------------------------
test('sortRows sorts numeric columns numerically and keeps nulls last both ways', () => {
  const cols = [
    { key: 'amount', type: 'money' },
    { key: 'name', type: 'text' },
  ];
  const rows = [
    { amount: 10, name: 'b' },
    { amount: 2, name: 'A' },
    { amount: null, name: 'c' },
    { amount: 5, name: 'd' },
  ];
  const asc = sortRows(rows, { key: 'amount', dir: 'asc' }, cols).map((r) => r.amount);
  assert.deepEqual(asc, [2, 5, 10, null]);
  const desc = sortRows(rows, { key: 'amount', dir: 'desc' }, cols).map((r) => r.amount);
  assert.deepEqual(desc, [10, 5, 2, null]);
});

test('sortRows sorts text with numeric awareness and returns input for unknown keys', () => {
  const cols = [{ key: 'name', type: 'text' }];
  const rows = [{ name: 'Item 10' }, { name: 'Item 2' }, { name: 'A' }];
  const sorted = sortRows(rows, { key: 'name', dir: 'asc' }, cols).map((r) => r.name);
  assert.deepEqual(sorted, ['A', 'Item 2', 'Item 10']);

  // An unknown sort key has no column, so every value compares equal: the order
  // is preserved (a new array is returned), unlike the no-sort passthrough.
  const unknown = sortRows(rows, { key: 'missing', dir: 'asc' }, cols);
  assert.deepEqual(unknown.map((r) => r.name), rows.map((r) => r.name));

  const noSort = sortRows(rows, null, cols);
  assert.equal(noSort, rows);
});

// ---------------------------------------------------------------------------
// totals / sum
// ---------------------------------------------------------------------------
test('totals only sums columns flagged total', () => {
  const rows = [{ a: 1, b: 2 }, { a: 3, b: 4 }];
  const cols = [
    { key: 'a', total: true },
    { key: 'b' },
    { key: 'c', total: true },
  ];
  assert.deepEqual(totals(rows, cols), { a: 4, c: 0 });
});

test('sum supports a key or a function and treats non-numbers as zero', () => {
  const rows = [{ v: 2 }, { v: '3' }, { v: null }, { v: 5 }];
  assert.equal(sum(rows, 'v'), 10);
  assert.equal(sum(rows, (r) => Number(r.v) * 2), 20);
  assert.equal(sum([], 'v'), 0);
});

// ---------------------------------------------------------------------------
// groupSum / groupPair
// ---------------------------------------------------------------------------
test('groupSum sums by group, sorts by magnitude and folds the overflow into "Other"', () => {
  const rows = [
    { g: 'A', v: 10 },
    { g: 'A', v: 5 },
    { g: 'B', v: 30 },
    { g: 'C', v: 20 },
    { g: 'D', v: 25 },
    { g: 'E', v: 1 },
  ];
  const items = groupSum(rows, 'g', 'v', 3);
  assert.equal(items.length, 3);
  assert.deepEqual(items.map((i) => i.label), ['B', 'D', 'Other (3)']);
  assert.deepEqual(items.map((i) => i.value), [30, 25, 36]);
  assert.equal(items[2].other, true);
});

test('groupSum without a value key counts rows and maps null groups to the dash label', () => {
  const rows = [{ g: 'A' }, { g: 'A' }, { g: null }];
  const items = groupSum(rows, 'g');
  const byLabel = Object.fromEntries(items.map((i) => [i.label, i.value]));
  assert.equal(byLabel.A, 2);
  assert.equal(byLabel['—'], 1);
});

test('groupPair sums two values per group and keeps the top groups by combined total', () => {
  const rows = [
    { g: 'A', a: 1, b: 0 },
    { g: 'B', a: 5, b: 0 },
    { g: 'C', a: 0, b: 3 },
    { g: 'D', a: 1, b: 1 },
  ];
  const items = groupPair(rows, 'g', 'a', 'b', 2);
  assert.deepEqual(items.map((i) => i.label), ['B', 'C']);
  assert.deepEqual(items[0], { label: 'B', a: 5, b: 0 });
  assert.deepEqual(items[1], { label: 'C', a: 0, b: 3 });
});

test('groupPair accepts key functions for both values', () => {
  const rows = [
    { g: 'A', x: 2, y: 5 },
    { g: 'A', x: 3, y: 5 },
  ];
  const items = groupPair(rows, 'g', (r) => r.x, (r) => r.y);
  assert.deepEqual(items, [{ label: 'A', a: 5, b: 10 }]);
});

// ---------------------------------------------------------------------------
// byMonth / summarize / daysBetween
// ---------------------------------------------------------------------------
test('byMonth buckets by YYYY-MM, keeps months ascending and takes the last N', () => {
  const rows = [
    { date: '2026-01-05', v: 10 },
    { date: '2026-02-10', v: 20 },
    { date: '2026-03-15', v: 30 },
    { date: '2026-04-20', v: 40 },
    { date: '2026-04-25', v: 5 },
  ];
  const items = byMonth(rows, 'date', 'v', 2);
  assert.deepEqual(items, [
    { ym: '2026-03', value: 30 },
    { ym: '2026-04', value: 45 },
  ]);
  // Chart items are { ym, value }, not { label, value }.
  assert.deepEqual(Object.keys(items[0]).sort(), ['value', 'ym']);

  const counted = byMonth(rows, 'date', null, 12);
  assert.deepEqual(counted.map((i) => i.value), [1, 1, 1, 2]);

  const staged = byMonth(rows, 'date', (r) => r.v * 2, 12);
  assert.deepEqual(staged.map((i) => i.value), [20, 40, 60, 90]);
});

test('summarize groups rows and builds one summary row per group', () => {
  const rows = [
    { g: 'x', v: 1 },
    { g: 'x', v: 2 },
    { g: 'y', v: 5 },
  ];
  const out = summarize(rows, (r) => r.g, (group, all) => ({
    g: group[0].g,
    n: group.length,
    total: group.reduce((s, r) => s + r.v, 0),
    allN: all.length,
  }));
  assert.deepEqual(out, [
    { g: 'x', n: 2, total: 3, allN: 3 },
    { g: 'y', n: 1, total: 5, allN: 3 },
  ]);
});

test('daysBetween returns whole day differences', () => {
  assert.equal(daysBetween('2026-01-01', '2026-01-31'), 30);
  assert.equal(daysBetween('2026-01-01', '2026-01-01'), 0);
  assert.equal(daysBetween('2026-01-31', '2026-01-01'), -30);
});
