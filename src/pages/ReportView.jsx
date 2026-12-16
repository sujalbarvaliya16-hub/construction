import Pop from '../components/Pop.jsx';
import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Download, FileSpreadsheet, FileText, Printer, Columns3, X, Info, ArrowLeft, SlidersHorizontal, Search, RotateCcw, Table2, LayoutList } from 'lucide-react';
import { getReport, getGroup } from '../reports/registry.js';
import { applyFilters, emptyFilterState, filterOptions, scopeData, sortRows, totals as calcTotals, summarize, activeFilterCount } from '../reports/engine.js';
import { loadTables } from '../data/db.js';
import { DateFilter, SelectFilter, dateLabel, selectLabel } from '../components/Filters.jsx';
import { Chart } from '../components/Charts.jsx';
import { KpiCards } from '../components/Cells.jsx';
import DataTable from '../components/DataTable.jsx';
import { exportExcel, exportCSV, exportPDF } from '../utils/export.js';
import { ENTRY_COLUMNS, entryRows } from '../reports/entries.js';
import { date as fmtDate, todayISO } from '../utils/format.js';
import { useClickOutside } from '../utils/theme.js';

const PAGE = 50;
const VISIBLE_FILTERS = 4;

function loadSaved(id) {
  try {
    return JSON.parse(sessionStorage.getItem('bl.report.' + id)) || null;
  } catch {
    return null;
  }
}

export default function ReportView() {
  const { id } = useParams();
  const def = getReport(id);
  if (!def) {
    return (
      <div className="page empty">
        <h3>Report not found</h3>
        <p><Link to="/reports" className="btn" style={{ marginTop: 12 }}>Back to reports</Link></p>
      </div>
    );
  }
  return <Report key={def.id} def={def} />;
}

function Report({ def }) {
  const saved = loadSaved(def.id);
  const entryColumns = def.entryColumns || ENTRY_COLUMNS;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState(() => ({ ...emptyFilterState(def), ...(saved?.filters || {}) }));
  const [search, setSearch] = useState(saved?.search || '');
  const [view, setView] = useState(def.summary ? 'summary' : 'details');
  const [sorts, setSorts] = useState({ details: def.defaultSort || null, summary: def.summary?.defaultSort || null, entries: { key: 'date', dir: 'desc' } });
  const [hidden, setHidden] = useState(() => ({
    details: def.columns.filter((c) => c.hidden).map((c) => c.key),
    summary: (def.summary?.columns || []).filter((c) => c.hidden).map((c) => c.key),
    entries: entryColumns.filter((c) => c.hidden).map((c) => c.key),
  }));
  const [page, setPage] = useState(0);
  const [moreFilters, setMoreFilters] = useState(false);
  const [includeSummary, setIncludeSummary] = useState(false); // summary cards + summary table in the PDF / Excel / CSV

  useEffect(() => {
    loadTables(['company', ...def.tables]).then(setData).catch((e) => setError(e.message));
  }, [def]);

  useEffect(() => {
    sessionStorage.setItem('bl.report.' + def.id, JSON.stringify({ filters, search }));
    setPage(0);
  }, [filters, search, def.id]);


  const scoped = useMemo(() => (data ? scopeData(data, def, filters) : null), [data, def, filters]);
  const baseRows = useMemo(() => (scoped ? def.build(scoped) : []), [scoped, def]);
  // Choices come from all the data, so picking a date range doesn't empty the other filters.
  const options = useMemo(() => {
    if (!data) return {};
    const o = filterOptions(def.build(data), def);
    if (def.filters.some((f) => f.source && f.key === 'project')) o.project = (data.projects || []).map((p) => p.name).filter(Boolean).sort((a, b) => a.localeCompare(b));
    return o;
  }, [data, def]);
  const filtered = useMemo(() => applyFilters(baseRows, def, filters, search, def.columns), [baseRows, def, filters, search]);
  const cards = useMemo(() => def.cards(filtered), [def, filtered]);
  const charts = useMemo(() => def.charts(filtered), [def, filtered]);

  // The added Note column only shows when at least one row has a note.
  const noteKeys = useMemo(() => new Set(def.columns.filter((c) => c.autoNote && baseRows.some((r) => r[c.key])).map((c) => c.key)), [def, baseRows]);
  // Reports that add entries together can also list the entries behind the rows on screen.
  const entries = useMemo(() => (def.entries && scoped ? entryRows(scoped, def.entries(scoped, filtered)) : null), [def, scoped, filtered]);
  const allColumns = view === 'summary' ? def.summary.columns : view === 'entries' ? entryColumns : def.columns.filter((c) => !c.autoNote || noteKeys.has(c.key));
  const columns = allColumns.filter((c) => !hidden[view].includes(c.key));
  const sort = sorts[view];

  const tableRows = useMemo(() => {
    if (view === 'entries') return sortRows(entries || [], sort, entryColumns);
    if (view !== 'summary') return sortRows(filtered, sort, def.columns);
    const s = def.summary;
    const rows = summarize(filtered, s.group, s.fields, filtered);
    if (s.order && (!sort || sort === s.defaultSort)) return [...rows].sort(s.order);
    return sortRows(rows, sort, s.columns);
  }, [view, filtered, sort, def, entries]);

  const totals = useMemo(() => calcTotals(tableRows, columns), [tableRows, columns]);

  // Reports with a summary view export both tables together: the summary, then every entry behind it
  // (for the filters chosen, e.g. one material), whichever view is on screen.
  const both = useMemo(() => {
    if (entries) {
      // The report table, then every entry behind it.
      const rcols = def.columns.filter((c) => (!c.autoNote || noteKeys.has(c.key)) && !hidden.details.includes(c.key));
      const rrows = sortRows(filtered, sorts.details, def.columns);
      const ecols = entryColumns.filter((c) => !hidden.entries.includes(c.key));
      const erows = sortRows(entries, sorts.entries, entryColumns);
      return [{ title: def.title, rows: rrows, columns: rcols, totals: calcTotals(rrows, rcols) }, { title: 'All entries', rows: erows, columns: ecols, totals: calcTotals(erows, ecols) }];
    }
    if (!def.summary) return null;
    const s = def.summary;
    const ss = sorts.summary;
    const raw = summarize(filtered, s.group, s.fields, filtered);
    const srows = s.order && (!ss || ss === s.defaultSort) ? [...raw].sort(s.order) : sortRows(raw, ss, s.columns);
    const scols = s.columns.filter((c) => !hidden.summary.includes(c.key));
    const dcols = def.columns.filter((c) => (!c.autoNote || noteKeys.has(c.key)) && !hidden.details.includes(c.key));
    const drows = sortRows(filtered, sorts.details, def.columns);
    const all = { title: 'All entries', rows: drows, columns: dcols, totals: calcTotals(drows, dcols) };
    return includeSummary ? [{ title: `Summary · ${s.label}`, rows: srows, columns: scols, totals: calcTotals(srows, scols) }, all] : [all];
  }, [def, filtered, sorts, hidden, noteKeys, includeSummary, entries]);
  const pageCount = Math.max(1, Math.ceil(tableRows.length / PAGE));
  const pageRows = tableRows.slice(page * PAGE, page * PAGE + PAGE);

  const nActive = activeFilterCount(def, filters);
  const company = data?.company?.[0]?.name || 'Company';
  const logo = data?.company?.[0]?.logo;
  const filterSummary = def.filters
    .map((f) => {
      const l = f.type === 'date' ? dateLabel(filters[f.key]) : selectLabel(filters[f.key]);
      return l ? `${f.label}: ${f.type === 'select' && filters[f.key].length > 1 ? filters[f.key].join(', ') : l}` : null;
    })
    .filter(Boolean)
    .concat(search ? [`Search: “${search}”`] : [])
    .join(' · ');

  const setFilter = (key, v) => setFilters((s) => ({ ...s, [key]: v }));
  const resetFilters = () => { setFilters(emptyFilterState(def)); setSearch(''); };
  const onSort = (key) =>
    setSorts((s) => {
      const cur = s[view];
      const dir = cur?.key === key && cur.dir === 'asc' ? 'desc' : 'asc';
      return { ...s, [view]: { key, dir } };
    });

  const exportOpts = { company, title: def.title, filterText: filterSummary, rowCount: tableRows.length, rows: tableRows, columns, totals, cards, includeSummary, sections: both };

  if (error) return <div className="page empty"><h3>Could not load this report</h3><p>{error}</p></div>;
  if (!data) return <div className="loading"><div className="spinner" /></div>;

  const shownFilters = moreFilters ? def.filters : def.filters.slice(0, VISIBLE_FILTERS);
  const hiddenSet = def.filters.slice(VISIBLE_FILTERS).filter((f) => (f.type === 'date' ? filters[f.key]?.preset !== 'all' : filters[f.key]?.length)).length;
  const group = getGroup(def.group);

  return (
    <div className={'page' + (includeSummary ? '' : ' hide-summary-print')}>
      <div className="print-head">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {logo && <img src={logo} alt="" className="print-logo" />}
          <div>
            <h2>{company}</h2>
            <div className="small">{def.title}</div>
          </div>
        </div>
        <div className="small" style={{ textAlign: 'right' }}>
          Generated {fmtDate(todayISO())} · {both ? `${both[both.length - 1].rows.length} entries` : `${tableRows.length} rows`}
          <br />
          {filterSummary || 'No filters'}
        </div>
      </div>

      <div className="report-head">
        <div>
          <Link to="/reports" className="btn btn-ghost btn-sm no-print" style={{ marginLeft: -10, marginBottom: 6 }}><ArrowLeft /> All reports</Link>
          <h1>{def.title}</h1>
          <p className="desc">{def.description}</p>
          <div className="report-meta">
            <span className="pill">{group.title}</span>
            <span className="pill">{filtered.length.toLocaleString('en-IN')} of {baseRows.length.toLocaleString('en-IN')} entries</span>
            <span className="pill">Updated {fmtDate(todayISO())}</span>
          </div>
        </div>
        <div className="report-actions">
          {def.allAction && <button className="btn" disabled={!filtered.length} onClick={() => def.allAction.run(scoped, sortRows(filtered, sorts.details, def.columns))}><Printer /> {def.allAction.label}</button>}
          <ExportMenu
            includeSummary={includeSummary}
            setIncludeSummary={setIncludeSummary}
            onExcel={() => exportExcel(exportOpts)}
            onCSV={() => exportCSV(exportOpts)}
            onPrint={() => exportPDF({ ...exportOpts, logo })}
          />
        </div>
      </div>

      <div className="card filterbar">
        <label className="search">
          <Search />
          <input className="input" placeholder="Search in this report…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {shownFilters.map((f) =>
          f.type === 'date' ? (
            <DateFilter key={f.key} filter={f} value={filters[f.key]} onChange={(v) => setFilter(f.key, v)} />
          ) : (
            <SelectFilter key={f.key} filter={f} value={filters[f.key]} options={options[f.key] || []} onChange={(v) => setFilter(f.key, v)} />
          )
        )}
        {def.filters.length > VISIBLE_FILTERS && (
          <button className="btn btn-ghost btn-sm" onClick={() => setMoreFilters(!moreFilters)}>
            <SlidersHorizontal /> {moreFilters ? 'Fewer filters' : `More filters (${def.filters.length - VISIBLE_FILTERS})`}
            {!moreFilters && hiddenSet > 0 && <span className="pill" style={{ padding: '0 6px' }}>{hiddenSet} on</span>}
          </button>
        )}
        <div className="spacer" />
        {(nActive > 0 || search) && (
          <button className="btn btn-ghost btn-sm" onClick={resetFilters}><RotateCcw /> Reset</button>
        )}
      </div>

      {(nActive > 0 || search) && (
        <div className="active-filters">
          Showing:
          {def.filters.map((f) => {
            const l = f.type === 'date' ? dateLabel(filters[f.key]) : selectLabel(filters[f.key]);
            if (!l) return null;
            return (
              <span key={f.key} className="afchip">
                {f.label}: <b>{l}</b>
                <button aria-label={`Remove ${f.label} filter`} onClick={() => setFilter(f.key, f.type === 'date' ? { preset: 'all', from: '', to: '' } : [])}><X /></button>
              </span>
            );
          })}
          {search && (
            <span className="afchip">Search: <b>“{search}”</b><button aria-label="Clear search" onClick={() => setSearch('')}><X /></button></span>
          )}
        </div>
      )}

      {def.note && <div className="note"><Info />{def.note}</div>}

      <KpiCards cards={cards} />

      {charts.length > 0 && (
        <div className="charts">
          {charts.map((c) => <Chart key={c.title} chart={c} />)}
        </div>
      )}

      <div className="card table-card">
        <div className="table-toolbar">
          {entries && (
            <div className="segmented">
              <button className={view === 'details' ? 'on' : ''} onClick={() => { setView('details'); setPage(0); }}><LayoutList /> Report</button>
              <button className={view === 'entries' ? 'on' : ''} onClick={() => { setView('entries'); setPage(0); }}><Table2 /> All entries ({entries.length})</button>
            </div>
          )}
          {def.summary && (
            <div className="segmented">
              <button className={view === 'summary' ? 'on' : ''} onClick={() => { setView('summary'); setPage(0); }}><LayoutList /> {def.summary.label}</button>
              <button className={view === 'details' ? 'on' : ''} onClick={() => { setView('details'); setPage(0); }}><Table2 /> All entries</button>
            </div>
          )}
          <span className="count">{tableRows.length.toLocaleString('en-IN')} rows · {columns.length} of {allColumns.length} columns</span>
          <div style={{ marginLeft: 'auto' }}>
            <ColumnPicker
              columns={allColumns}
              hidden={hidden[view]}
              onChange={(h) => setHidden((s) => ({ ...s, [view]: h }))}
            />
          </div>
        </div>
        {tableRows.length === 0 ? (
          <div className="empty">
            <h3>No entries match these filters</h3>
            <p>Try a wider date range or remove a filter.</p>
            {(nActive > 0 || search) && <button className="btn" style={{ marginTop: 12 }} onClick={resetFilters}><RotateCcw /> Reset filters</button>}
          </div>
        ) : (
          <DataTable rows={pageRows} columns={columns} action={def.rowAction && view === 'details' ? { label: def.rowAction.label, run: (r) => def.rowAction.run(scoped, r) } : null} sort={sort} onSort={onSort} totals={totals} startIndex={page * PAGE} />
        )}
        {tableRows.length > PAGE && (
          <div className="pager">
            <span>Rows {page * PAGE + 1}–{Math.min(tableRows.length, (page + 1) * PAGE)} of {tableRows.length.toLocaleString('en-IN')}</span>
            <div className="btns">
              <button className="btn btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
              <span style={{ alignSelf: 'center' }}>Page {page + 1} of {pageCount}</span>
              <button className="btn btn-sm" disabled={page >= pageCount - 1} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function usePop() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close, open);
  return { open, setOpen, ref, close };
}

function ExportMenu({ includeSummary, setIncludeSummary, onExcel, onCSV, onPrint }) {
  const p = usePop();
  const run = (fn) => { fn(); p.close(); };
  return (
    <div style={{ position: 'relative' }} ref={p.ref}>
      <button className="btn btn-primary" onClick={() => p.setOpen(!p.open)}><Download /> Export</button>
      {p.open && (
        <Pop className="right export-pop">
          <button className="menu-item" onClick={() => run(onExcel)}>
            <FileSpreadsheet /><span>Excel (.xlsx)<small>Open and edit in Excel</small></span>
          </button>
          <button className="menu-item" onClick={() => run(onCSV)}>
            <FileText /><span>CSV<small>For Tally, Google Sheets, other tools</small></span>
          </button>
          <button className="menu-item" onClick={() => run(onPrint)}>
            <Printer /><span>PDF<small>Downloads a .pdf of all entries for these filters (and the summary, if ticked below)</small></span>
          </button>
          <div className="menu-sep" />
          <label className="check-row">
            <input type="checkbox" checked={includeSummary} onChange={(e) => setIncludeSummary(e.target.checked)} />
            Include summary (cards and summary table)
          </label>
        </Pop>
      )}
    </div>
  );
}

function ColumnPicker({ columns, hidden, onChange }) {
  const p = usePop();
  const toggle = (k) => onChange(hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k]);
  return (
    <div style={{ position: 'relative' }} ref={p.ref}>
      <button className="btn btn-sm" onClick={() => p.setOpen(!p.open)}><Columns3 /> Columns</button>
      {p.open && (
        <Pop className="right cols-pop" style={{ width: 240 }}>
          <div className="opt-list">
            {columns.map((c) => (
              <label key={c.key} className="opt">
                <input type="checkbox" checked={!hidden.includes(c.key)} onChange={() => toggle(c.key)} disabled={!hidden.includes(c.key) && columns.length - hidden.length === 1} />
                <span className="label">{c.label}</span>
              </label>
            ))}
          </div>
          <div className="pop-foot">
            <button className="btn btn-ghost btn-sm" onClick={() => onChange([])}>Show all</button>
            <button className="btn btn-ghost btn-sm" onClick={() => onChange(columns.filter((c) => c.hidden).map((c) => c.key))}>Default</button>
          </div>
        </Pop>
      )}
    </div>
  );
}

