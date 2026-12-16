// Generic report engine: every report is "rows + columns + filters + cards + charts".
// Filtering, search, sorting, totals and summary tables all happen here, the same way for every report.
import { todayISO } from '../utils/format.js';

// ---------- date ranges ----------
export const DATE_PRESETS = [
  { id: 'all', label: 'All time' },
  { id: 'today', label: 'Today' },
  { id: 'last7', label: 'Last 7 days' },
  { id: 'last30', label: 'Last 30 days' },
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'last3m', label: 'Last 3 months' },
  { id: 'last6m', label: 'Last 6 months' },
  { id: 'this_fy', label: 'This financial year' },
  { id: 'custom', label: 'Custom range' },
];

const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export function presetRange(id, from, to) {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  const back = (days) => iso(new Date(t.getFullYear(), t.getMonth(), t.getDate() - days));
  switch (id) {
    case 'today': return [todayISO(), todayISO()];
    case 'last7': return [back(6), todayISO()];
    case 'last30': return [back(29), todayISO()];
    case 'this_month': return [iso(new Date(t.getFullYear(), t.getMonth(), 1)), todayISO()];
    case 'last_month': return [iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)), iso(new Date(t.getFullYear(), t.getMonth(), 0))];
    case 'last3m': return [iso(new Date(t.getFullYear(), t.getMonth() - 3, t.getDate())), todayISO()];
    case 'last6m': return [iso(new Date(t.getFullYear(), t.getMonth() - 6, t.getDate())), todayISO()];
    case 'this_fy': {
      const y = t.getMonth() >= 3 ? t.getFullYear() : t.getFullYear() - 1; // Indian FY starts 1 April
      return [`${y}-04-01`, todayISO()];
    }
    case 'custom': return [from || null, to || null];
    default: return [null, null];
  }
}

// ---------- filters ----------
// Summary reports add entries together, so their Date / Project filter has to act on the entries
// before the totals are made. Those filters are marked `source`.
export const SOURCE_DATE = { key: 'date', label: 'Date', type: 'date', source: true };
export const SOURCE_PROJECT = { key: 'project', label: 'Project', type: 'select', source: true };

// The data a report is built from, with its source filters applied.
export function scopeData(data, def, state) {
  let { transactions = [], attendance = [] } = data;
  let scoped = false;
  def.filters.filter((f) => f.source).forEach((f) => {
    const v = state[f.key];
    if (f.type === 'date') {
      const [from, to] = presetRange(v?.preset, v?.from, v?.to);
      if (!from && !to) return;
      const inRange = (r) => { const d = String(r.date || '').slice(0, 10); return (!from || d >= from) && (!to || d <= to); };
      transactions = transactions.filter(inRange);
      attendance = attendance.filter(inRange);
    } else {
      if (!v?.length) return;
      const ids = new Set((data.projects || []).filter((p) => v.includes(p.name)).map((p) => p.id));
      transactions = transactions.filter((t) => ids.has(t.project_id));
      attendance = attendance.filter((a) => ids.has(a.project_id));
    }
    scoped = true;
  });
  return scoped ? { ...data, transactions, attendance, scoped } : data;
}

// filterState: { [key]: string[] }  for select filters
//              { [key]: { preset, from, to } } for date filters
export function emptyFilterState(def) {
  const s = {};
  def.filters.forEach((f) => {
    s[f.key] = f.type === 'date' ? { preset: f.defaultPreset || 'all', from: '', to: '' } : [];
  });
  return s;
}

export function filterOptions(rows, def) {
  const out = {};
  def.filters.forEach((f) => {
    if (f.type !== 'select') return;
    const set = new Set();
    rows.forEach((r) => {
      const v = r[f.key];
      if (v !== null && v !== undefined && v !== '') set.add(String(v));
    });
    out[f.key] = [...set].sort((a, b) => a.localeCompare(b));
  });
  return out;
}

export function applyFilters(rows, def, state, search, searchColumns) {
  const q = (search || '').trim().toLowerCase();
  return rows.filter((r) => {
    for (const f of def.filters) {
      if (f.source) continue; // already applied to the data the rows were built from
      const v = state[f.key];
      if (f.type === 'date') {
        const [from, to] = presetRange(v?.preset, v?.from, v?.to);
        const d = r[f.key] ? String(r[f.key]).slice(0, 10) : null;
        if ((from || to) && !d) return false;
        if (from && d < from) return false;
        if (to && d > to) return false;
      } else if (v && v.length && !v.includes(String(r[f.key] ?? ''))) {
        return false;
      }
    }
    if (q) {
      return searchColumns.some((c) => {
        const val = r[c.key];
        return val !== null && val !== undefined && String(val).toLowerCase().includes(q);
      });
    }
    return true;
  });
}

export function activeFilterCount(def, state) {
  return def.filters.reduce((n, f) => {
    const v = state[f.key];
    if (f.type === 'date') return n + (v && v.preset !== 'all' ? 1 : 0);
    return n + (v && v.length ? 1 : 0);
  }, 0);
}

// ---------- sorting ----------
export function sortRows(rows, sort, columns) {
  if (!sort?.key) return rows;
  const col = columns.find((c) => c.key === sort.key);
  const numeric = col && ['money', 'number', 'percent'].includes(col.type);
  const dir = sort.dir === 'desc' ? -1 : 1;
  return [...rows].sort((a, b) => {
    const x = a[sort.key], y = b[sort.key];
    if (x === y) return 0;
    if (x === null || x === undefined || x === '') return 1;
    if (y === null || y === undefined || y === '') return -1;
    if (numeric) return (Number(x) - Number(y)) * dir;
    return String(x).localeCompare(String(y), 'en', { numeric: true }) * dir;
  });
}

// ---------- totals ----------
export function totals(rows, columns) {
  const t = {};
  columns.forEach((c) => {
    if (!c.total) return;
    // total: 'sameUnit' — adding up quantities only makes sense for one unit (not bricks + bags of cement).
    if (c.total === 'sameUnit' && new Set(rows.map((r) => r.unit)).size > 1) return;
    t[c.key] = rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0);
  });
  return t;
}

// ---------- helpers used by report definitions ----------
export const sum = (rows, key) => rows.reduce((s, r) => s + (Number(typeof key === 'function' ? key(r) : r[key]) || 0), 0);

// Group rows and add up a value, largest first. Extra groups fold into "Other".
export function groupSum(rows, groupKey, valueKey, limit = 8) {
  const m = new Map();
  rows.forEach((r) => {
    const g = (typeof groupKey === 'function' ? groupKey(r) : r[groupKey]) ?? '—';
    const v = valueKey ? Number(typeof valueKey === 'function' ? valueKey(r) : r[valueKey]) || 0 : 1;
    m.set(g, (m.get(g) || 0) + v);
  });
  let items = [...m].map(([label, value]) => ({ label, value })).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
  if (items.length > limit) {
    const rest = items.slice(limit - 1);
    items = items.slice(0, limit - 1);
    items.push({ label: `Other (${rest.length})`, value: rest.reduce((s, i) => s + i.value, 0), other: true });
  }
  return items;
}

// Two values per group (e.g. In vs Out).
export function groupPair(rows, groupKey, aKey, bKey, limit = 8) {
  const m = new Map();
  rows.forEach((r) => {
    const g = (typeof groupKey === 'function' ? groupKey(r) : r[groupKey]) ?? '—';
    const cur = m.get(g) || { label: g, a: 0, b: 0 };
    cur.a += Number(typeof aKey === 'function' ? aKey(r) : r[aKey]) || 0;
    cur.b += Number(typeof bKey === 'function' ? bKey(r) : r[bKey]) || 0;
    m.set(g, cur);
  });
  return [...m.values()].sort((x, y) => y.a + y.b - (x.a + x.b)).slice(0, limit);
}

// Totals per month, oldest first, for column charts.
export function byMonth(rows, dateKey, valueKey, months = 12) {
  const m = new Map();
  rows.forEach((r) => {
    const d = r[dateKey];
    if (!d) return;
    const ym = String(d).slice(0, 7);
    m.set(ym, (m.get(ym) || 0) + (valueKey ? Number(typeof valueKey === 'function' ? valueKey(r) : r[valueKey]) || 0 : 1));
  });
  return [...m].sort((a, b) => a[0].localeCompare(b[0])).slice(-months).map(([ym, value]) => ({ ym, value }));
}

// Group detail rows into summary rows. `fieldsFn(groupRows, allRows)` returns one summary row.
export function summarize(rows, keyFn, fieldsFn, all = rows) {
  const m = new Map();
  rows.forEach((r) => {
    const k = keyFn(r);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  });
  return [...m.values()].map((g) => fieldsFn(g, all));
}

export const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
