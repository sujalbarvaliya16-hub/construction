import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { X, Search, ArrowUp, ArrowDown, ChevronsUpDown, Pencil, Trash2, ArrowLeft, Inbox, Plus } from 'lucide-react';
import { Cell } from './Cells.jsx';
import { sortRows } from '../reports/engine.js';

// ---------- page frame ----------
export function PageHeader({ title, subtitle, actions, back, meta }) {
  return (
    <div className="page-head">
      <div>
        {back && <Link to={back.to} className="btn btn-ghost btn-sm" style={{ marginLeft: -10, marginBottom: 6 }}><ArrowLeft /> {back.label}</Link>}
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
        {meta && <div className="report-meta">{meta}</div>}
      </div>
      {actions && <div className="report-actions">{actions}</div>}
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={active === t.id} className={'tab' + (active === t.id ? ' on' : '')} onClick={() => onChange(t.id)}>
          {t.label}
          {t.count !== undefined && <span className="tab-count">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Section({ title, subtitle, actions, children, flush }) {
  return (
    <section className="card section">
      {(title || actions) && (
        <div className="section-head">
          <div>
            {title && <h3>{title}</h3>}
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions && <div className="section-actions">{actions}</div>}
        </div>
      )}
      <div className={flush ? '' : 'section-body'}>{children}</div>
    </section>
  );
}

export function Empty({ title, text, action }) {
  return (
    <div className="empty">
      <Inbox />
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  );
}

export function Loading() {
  return <div className="loading"><div className="spinner" /></div>;
}

// ---------- drawer & forms ----------
export function Drawer({ open, title, subtitle, onClose, children, footer, width = 520, actions, accent }) {
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" style={{ width }} role="dialog" aria-modal="true" aria-label={title}>
        <header className={'drawer-head' + (accent ? ' accent' : '')}>
          {accent && <button className="btn btn-ghost icon-btn" onClick={onClose} aria-label="Close"><X /></button>}
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {actions}
          {!accent && <button className="btn btn-ghost icon-btn" onClick={onClose} aria-label="Close"><X /></button>}
        </header>
        <div className="drawer-body">{children}</div>
        {footer && <footer className="drawer-foot">{footer}</footer>}
      </aside>
    </div>
  );
}

// Centered dialog, used above a drawer (e.g. the measurement book).
export function Modal({ open, title, subtitle, onClose, children, footer, width = 760, actions }) {
  useEffect(() => {
    if (!open) return;
    const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', k, true);
    return () => document.removeEventListener('keydown', k, true);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width }} role="dialog" aria-modal="true" aria-label={title}>
        <header className="drawer-head">
          <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
          <div className="inline-form">{actions}<button className="btn btn-ghost icon-btn" onClick={onClose} aria-label="Close"><X /></button></div>
        </header>
        <div className="drawer-body">{children}</div>
        {footer && <footer className="drawer-foot">{footer}</footer>}
      </div>
    </div>
  );
}

const opts = (o) => (o || []).map((x) => (typeof x === 'string' ? { value: x, label: x } : x));

export function Field({ field, value, onChange, error }) {
  if (field.type === 'section') return <div className="form-section">{field.label}</div>;
  const id = 'f_' + field.key;
  let input;
  if (field.type === 'select') {
    input = (
      <select id={id} className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">{field.placeholder || 'Select…'}</option>
        {opts(field.options).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  } else if (field.type === 'textarea') {
    input = <textarea id={id} className="input textarea" rows={3} value={value ?? ''} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />;
  } else if (field.type === 'checkbox') {
    return (
      <label className="check-field">
        <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /> {field.label}
      </label>
    );
  } else {
    const numeric = field.type === 'number' || field.type === 'money';
    input = (
      <div className={field.type === 'money' ? 'money-input' : ''}>
        {field.type === 'money' && <span>₹</span>}
        <input
          id={id}
          className="input"
          type={numeric ? 'number' : field.type || 'text'}
          step={numeric ? 'any' : undefined}
          min={field.min}
          value={value ?? ''}
          placeholder={field.placeholder}
          onChange={(e) => onChange(numeric ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)}
        />
      </div>
    );
  }
  return (
    <div className={'field' + (field.half ? ' half' : '')}>
      <label htmlFor={id}>{field.label}{field.required && <span className="req">*</span>}</label>
      {input}
      {error ? <div className="field-error">{error}</div> : field.help && <div className="field-help">{field.help}</div>}
    </div>
  );
}

export function validate(fields, values) {
  const errs = {};
  fields.forEach((f) => {
    if (f.required && (values[f.key] === '' || values[f.key] === null || values[f.key] === undefined)) errs[f.key] = `${f.label} is required`;
  });
  return errs;
}

// "+ Add new …" under a select box: a name (and phone) saved on the spot, then picked in the box.
function AddNewOption({ spec, onAdded }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function add() {
    if (!name.trim()) return setErr('Enter a name');
    setBusy(true); setErr('');
    try { const row = await spec.create({ name: name.trim(), phone: phone.trim() }); onAdded(row); setOpen(false); setName(''); setPhone(''); }
    catch (e) { setErr(e.message || 'Could not save'); }
    finally { setBusy(false); }
  }
  const link = <div className="add-new-row"><button type="button" className="link-btn" onClick={() => setOpen(true)}><Plus size={14} /> {spec.label}</button></div>;
  // With a full form (spec.fields), the whole form opens in its own drawer on top of this one.
  if (spec.fields) return (
    <>
      {link}
      {open && createPortal(
        <div className="stacked-drawer">
          <FormDrawer open title={spec.title || spec.label} fields={spec.fields} initial={spec.initial || {}} submitLabel="Save"
            onClose={() => setOpen(false)} onSubmit={async (x) => onAdded(await spec.create(x))} />
        </div>, document.body)}
    </>
  );
  if (!open) return link;
  return (
    <div className="add-new-box">
      <input className="input" autoFocus placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
      <input className="input" placeholder="Phone (optional)" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
      <button type="button" className="btn btn-primary btn-sm" onClick={add} disabled={busy}>{busy ? 'Saving…' : 'Add'}</button>
      <button type="button" className="btn btn-sm" onClick={() => { setOpen(false); setErr(''); }}>Cancel</button>
      {err && <div className="field-error" style={{ gridColumn: '1 / -1' }}>{err}</div>}
    </div>
  );
}

export function FormDrawer({ open, title, subtitle, fields, initial, onSubmit, onClose, submitLabel = 'Save', onDelete }) {
  const [values, setValues] = useState(initial || {});
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) { setValues(initial || {}); setErrors({}); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e) {
    e?.preventDefault();
    const errs = validate(fields, values);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try { await onSubmit(values); onClose(); } finally { setSaving(false); }
  }

  return (
    <Drawer
      open={open}
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      footer={
        <>
          {onDelete && <button className="btn btn-danger-ghost" onClick={async () => { if (confirm('Delete this? This cannot be undone.')) { await onDelete(); onClose(); } }}><Trash2 /> Delete</button>}
          <div style={{ flex: 1 }} />
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={submit} disabled={saving}>{submitLabel}</button>
        </>
      }
    >
      <form className="form-grid" onSubmit={submit}>
        {fields.map((f) => (
          <Fragment key={f.key}>
            <Field field={f} value={values[f.key]} error={errors[f.key]} onChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))} />
            {f.addNew && <AddNewOption spec={f.addNew} onAdded={(row) => { setValues((s) => ({ ...s, [f.key]: row.id })); setErrors((e) => ({ ...e, [f.key]: undefined })); }} />}
          </Fragment>
        ))}
        <button type="submit" hidden />
      </form>
    </Drawer>
  );
}

// ---------- tables ----------
const RIGHT = ['money', 'number', 'percent'];

export function ListTable({ columns, rows, onRowClick, onEdit, onDelete, onShown, toolbar, searchPlaceholder = 'Search…', defaultSort, pageSize = 25, empty, compact }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState(defaultSort || null);
  const [page, setPage] = useState(0);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const f = s ? rows.filter((r) => columns.some((c) => String(c.text ? c.text(r) : r[c.key] ?? '').toLowerCase().includes(s))) : rows;
    return sortRows(f, sort, columns);
  }, [rows, q, sort, columns]);

  useEffect(() => setPage(0), [q, rows.length]);
  // Tell the page which rows are on screen (after search and sort), so exports match what the user sees.
  useEffect(() => { onShown?.(shown, q.trim()); });
  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const slice = shown.slice(page * pageSize, page * pageSize + pageSize);
  const actions = onEdit || onDelete;

  return (
    <div className={'card table-card' + (compact ? ' compact' : '')}>
      <div className="table-toolbar">
        <label className="search" style={{ flex: '0 1 280px' }}>
          <Search />
          <input className="input" placeholder={searchPlaceholder} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <span className="count">{shown.length.toLocaleString('en-IN')} {shown.length === 1 ? 'row' : 'rows'}</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>{toolbar}</div>
      </div>
      {shown.length === 0 ? (
        empty || <Empty title={q ? 'Nothing matches your search' : 'Nothing here yet'} />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {columns.map((c) => {
                  const on = sort?.key === c.key;
                  return (
                    <th key={c.key} className={(RIGHT.includes(c.type) ? 'right ' : '') + (on ? 'sorted' : '')}
                      onClick={() => c.sortable !== false && setSort({ key: c.key, dir: on && sort.dir === 'asc' ? 'desc' : 'asc' })}>
                      {c.label}
                      {c.sortable !== false && <span className="sort">{on ? (sort.dir === 'asc' ? <ArrowUp /> : <ArrowDown />) : <ChevronsUpDown />}</span>}
                    </th>
                  );
                })}
                {actions && <th className="right" style={{ cursor: 'default' }} />}
              </tr>
            </thead>
            <tbody>
              {slice.map((r, i) => (
                <tr key={r.id || i} className={onRowClick ? 'clickable' : ''} onClick={() => onRowClick?.(r)}>
                  {columns.map((c) => (
                    <td key={c.key} className={(RIGHT.includes(c.type) ? 'right num ' : '') + (c.wrap ? 'wrap' : 'nowrap')}>
                      {c.render ? c.render(r) : <Cell col={c} value={r[c.key]} />}
                    </td>
                  ))}
                  {actions && (
                    <td className="right nowrap row-actions" onClick={(e) => e.stopPropagation()}>
                      {onEdit && <button className="btn btn-ghost icon-btn btn-sm" onClick={() => onEdit(r)} aria-label="Edit"><Pencil /></button>}
                      {onDelete && <button className="btn btn-ghost icon-btn btn-sm" onClick={() => confirm('Delete this row? This cannot be undone.') && onDelete(r)} aria-label="Delete"><Trash2 /></button>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <div className="pager">
          <span>Rows {page * pageSize + 1}–{Math.min(shown.length, (page + 1) * pageSize)} of {shown.length}</span>
          <div className="btns">
            <button className="btn btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
            <span style={{ alignSelf: 'center' }}>Page {page + 1} of {pages}</span>
            <button className="btn btn-sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ProgressBar({ value, tone }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="progress">
      <div className="bar"><i style={{ width: `${v}%`, background: tone === 'bad' ? 'var(--bad)' : undefined }} /></div>
      <span>{Math.round(Number(value) || 0)}%</span>
    </div>
  );
}
