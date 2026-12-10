import { useEffect, useMemo, useState } from 'react';
import { Plus, ArrowLeft, Ruler, Pencil, Trash2, Check, FileText, Printer, HandCoins, ClipboardList } from 'lucide-react';
import { Drawer, Field, validate, ListTable, ProgressBar, Tabs, FormDrawer, Empty } from './ui.jsx';
import { StatusBadge } from './Cells.jsx';
import MeasurementBook from './MeasurementBook.jsx';
import TransactionForm from './TransactionForm.jsx';
import { TransactionDetail } from './Transactions.jsx';
import { createRow, updateRow, deleteRow } from '../data/db.js';
import { nextNumber } from '../data/hooks.js';
import { UNITS, mbTotal } from '../data/domain.js';
import { woSummary } from '../data/workOrders.js';
import { printTransaction } from '../utils/invoice.js';
import { nameOf } from '../reports/common.js';
import { money, date, todayISO } from '../utils/format.js';

const VENDOR_TYPES = ['Contractor', 'Labour Contractor'];
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));

// Sub-contractor work orders of one project.
export default function SubconTab({ data, projectId }) {
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null); // { wo } to edit, {} to create
  const wos = useMemo(
    () => (data.work_orders || []).filter((w) => w.project_id === projectId).map((w) => {
      const s = woSummary(w, data);
      return { ...w, vendor: nameOf(data.partiesById, w.vendor_id), value: s.value, billed: s.billed, progress: s.progress, ms: `${s.milestonesDone} / ${s.milestones}` };
    }),
    [data, projectId]
  );
  const open = openId && data.work_orders.find((w) => w.id === openId);

  return (
    <>
      {open ? (
        <WorkOrderView wo={open} data={data} onBack={() => setOpenId(null)} onEdit={() => setForm({ wo: open })} />
      ) : (
        <ListTable
          rows={wos}
          defaultSort={{ key: 'date', dir: 'desc' }}
          onRowClick={(r) => setOpenId(r.id)}
          searchPlaceholder="Search work orders…"
          empty={<Empty title="No work orders yet" text="Give work to a sub-contractor with a work order, then measure and bill against it." />}
          toolbar={<button className="btn btn-primary" onClick={() => setForm({})}><Plus /> Sub con work order</button>}
          columns={[
            { key: 'wo_no', label: 'S.No.' },
            { key: 'vendor', label: 'Sub contractor', wrap: true },
            { key: 'title', label: 'Work order title', wrap: true },
            { key: 'ms', label: 'Milestone' },
            { key: 'progress', label: 'Physical progress', render: (r) => <ProgressBar value={r.progress} /> },
            { key: 'value', label: 'Work order value', type: 'money' },
            { key: 'billed', label: 'Billed value', type: 'money' },
            { key: 'status', label: 'Approval status', type: 'status' },
          ]}
        />
      )}
      <WorkOrderForm open={!!form} wo={form?.wo} data={data} projectId={projectId} onClose={() => setForm(null)} onSaved={(w) => setOpenId(w.id)} />
    </>
  );
}

function WorkOrderView({ wo, data, onBack, onEdit }) {
  const [tab, setTab] = useState('items');
  const [measure, setMeasure] = useState(null); // item
  const [viewMb, setViewMb] = useState(null); // item whose order measurement is open for editing
  const [editMeas, setEditMeas] = useState(null); // one work-done measurement row being edited
  const [billing, setBilling] = useState(false);
  const [viewTxn, setViewTxn] = useState(null);
  const [paying, setPaying] = useState(null);
  const [editTxn, setEditTxn] = useState(null);
  const [request, setRequest] = useState(false);
  const s = woSummary(wo, data);
  const vendor = data.partiesById[wo.vendor_id] || {};
  const itemSub = s.items.reduce((a, i) => a + i.qty * i.rate, 0);
  const gst = (itemSub * (wo.gst || 0)) / 100;
  const measurements = s.items.flatMap((i) => i.measurements.map((m) => ({ ...m, item: i.name })));

  async function saveMeasurements(rows, total, day) {
    for (const r of rows) {
      await createRow('measurements', {
        project_id: wo.project_id, task_id: measure.task_id || null, work_order_id: wo.id, wo_item_id: measure.id, date: day,
        description: r.description || measure.name, location: r.location, nos: r.nos, length: r.length, width: r.width, height: r.height, deduct: !!r.deduct, qty: r.qty, unit: measure.unit,
      });
    }
    setMeasure(null);
  }

  // "1 Added" → change the item's order measurement; its total becomes the item's quantity again.
  async function saveOrderMb(rows, total, day) {
    const items = wo.items.map((x) => (x.id === viewMb.id ? { ...x, mb: rows, mb_date: day, ...(rows.length ? { qty: total } : {}) } : x));
    await updateRow('work_orders', wo.id, { items });
    setViewMb(null);
  }

  // Measurement book tab → change one work-done row (one row in, one row out; an emptied row is deleted).
  async function saveEditedMeas(rows, _total, day) {
    const r = rows[0];
    if (!r) await deleteRow('measurements', editMeas.id);
    else await updateRow('measurements', editMeas.id, { date: day, description: r.description || editMeas.item, location: r.location, nos: r.nos, length: r.length, width: r.width, height: r.height, deduct: !!r.deduct, qty: r.qty });
    setEditMeas(null);
  }

  function printWO() {
    printTransaction({
      id: wo.id, txn_no: wo.wo_no, type: 'Work Order', category: 'Order', date: wo.date, project_id: wo.project_id, party_id: wo.vendor_id, work_order_id: null,
      items: wo.items.map((i) => ({ ...i, amount: i.qty * i.rate, measurements: i.mb || [] })), subtotal: itemSub, tax: gst, gst_pct: wo.gst, amount: itemSub + gst, description: wo.note,
      terms: (wo.milestones || []).length ? 'Payment milestones: ' + wo.milestones.map((m) => `${m.name} (${m.percent}%)`).join(', ') : null,
    }, data);
  }

  async function remove() {
    if (s.bills.length) return alert('This work order has bills. Delete its bills first.');
    if (!confirm(`Delete work order ${wo.wo_no}? Its measurements are deleted too.`)) return;
    for (const m of measurements) await deleteRow('measurements', m.id, { log: false });
    await deleteRow('work_orders', wo.id);
    onBack();
  }

  return (
    <>
      <div className="wo-head">
        <button className="btn btn-ghost icon-btn" onClick={onBack} aria-label="Back to work orders"><ArrowLeft /></button>
        <div className="card"><small>Vendor</small><b style={{ fontSize: 15 }}>{vendor.name}</b></div>
        <div className="card"><small>Work order</small><b style={{ fontSize: 15 }}>{wo.wo_no}</b></div>
        <div className="card"><small>Date</small><b style={{ fontSize: 15 }}>{date(wo.date)}</b></div>
        <div className="card"><small>Order value</small><b>{money(s.value)}</b></div>
        <div className="card"><small>Work done ({Math.round(s.progress)}%)</small><b>{money(s.done)}</b></div>
        <div className="card"><small>Billed</small><b>{money(s.billed)}</b></div>
        <div className="card"><small>Paid · due</small><b>{money(s.paid)}</b><small>{money(s.due)} due</small></div>
      </div>
      <div className="row-between" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div className="inline-form"><StatusBadge value={wo.status} />{wo.title && <span className="muted">{wo.title}</span>}</div>
        <div className="inline-form">
          {wo.status !== 'Approved' && <button className="btn" onClick={() => updateRow('work_orders', wo.id, { status: 'Approved' })}><Check /> Approve</button>}
          <button className="btn" onClick={() => setRequest(true)}><HandCoins /> Payment request</button>
          <button className="btn" onClick={printWO} title="Print / save work order as PDF"><Printer /></button>
          <button className="btn" onClick={onEdit}><Pencil /> Edit</button>
          <button className="btn btn-danger-ghost" onClick={remove} aria-label="Delete work order"><Trash2 /></button>
          <button className="btn btn-primary" onClick={() => setBilling(true)} disabled={wo.status !== 'Approved'} title={wo.status !== 'Approved' ? 'Approve the work order first' : ''}><FileText /> New bill</button>
        </div>
      </div>
      <Tabs active={tab} onChange={setTab} tabs={[
        { id: 'items', label: 'Items', count: wo.items.length }, { id: 'milestones', label: 'Milestones', count: s.milestones },
        { id: 'bills', label: 'Bills', count: s.bills.length }, { id: 'measurements', label: 'Measurement book', count: measurements.length },
      ]} />

      {tab === 'items' && (
        <>
          <div className="card table-card">
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>S.No</th><th>Item</th><th>N x L x W x H</th><th className="right">Unit rate</th><th className="right">Order qty</th><th className="right">Work done</th><th>Progress</th><th className="right">Billed qty</th><th className="right">Un-billed</th><th className="right">Amount</th><th /></tr></thead>
                <tbody>
                  {s.items.map((i, k) => (
                    <tr key={i.id}>
                      <td>{k + 1}</td><td>{i.name}{i.task_id && <div className="muted" style={{ fontSize: 11.5 }}>BOQ: {nameOf(data.tasksById, i.task_id)}</div>}</td>
                      <td className="nowrap">
                        {i.mb?.length > 0 && <button className="mb-added" onClick={() => setViewMb(i)} title="See or change the order measurement">{i.mb.length} Added <ClipboardList size={14} /></button>}
                        {i.measurements.length > 0 && <button className="mb-added" onClick={() => setTab('measurements')} title="Work measured on site: open the Measurement book">{i.mb?.length ? <small>{i.measurements.length} measured</small> : <>{i.measurements.length} Added <ClipboardList size={14} /></>}</button>}
                        {!i.mb?.length && !i.measurements.length && <span className="muted">—</span>}
                      </td>
                      <td className="right num">{money(i.rate)}</td><td className="right num">{i.qty} {i.unit}</td><td className="right num">{i.measured} {i.unit}</td>
                      <td style={{ minWidth: 120 }}><ProgressBar value={i.qty ? (i.measured / i.qty) * 100 : 0} /></td>
                      <td className="right num">{i.billed}</td><td className="right num">{i.unbilled}</td><td className="right num">{money(i.qty * i.rate)}</td>
                      <td><button className="btn btn-sm" onClick={() => setMeasure(i)}><Ruler /> Measure</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="grid-2" style={{ marginTop: 16 }}>
            <div className="card" style={{ padding: 16 }}>
              <div className="form-section" style={{ marginTop: 0 }}>Bank details</div>
              <dl className="kv">
                <dt>Account holder</dt><dd>{vendor.name}</dd><dt>Bank</dt><dd>{vendor.bank_name || 'NA'}</dd>
                <dt>Account number</dt><dd>{vendor.account_no || 'NA'}</dd><dt>IFSC</dt><dd>{vendor.ifsc || 'NA'}</dd><dt>Note</dt><dd>{wo.note || 'NA'}</dd>
              </dl>
            </div>
            <div className="totals-box" style={{ margin: 0 }}>
              <div><span>Item sub total</span><span>{money(itemSub)}</span></div>
              <div><span>GST {wo.gst || 0}%</span><span>{money(gst)}</span></div>
              <div className="grand"><span>Total amount</span><span>{money(itemSub + gst)}</span></div>
            </div>
          </div>
        </>
      )}

      {tab === 'milestones' && (
        <div className="card" style={{ padding: 16 }}>
          {(wo.milestones || []).length === 0 && <p className="hint">No milestones. Add them with Edit.</p>}
          {(wo.milestones || []).map((m) => (
            <label key={m.id} className="list-row" style={{ cursor: 'pointer' }}>
              <input type="checkbox" checked={!!m.done} onChange={(e) => updateRow('work_orders', wo.id, { milestones: wo.milestones.map((x) => (x.id === m.id ? { ...x, done: e.target.checked } : x)) })} />
              <div className="grow"><div className="title">{m.name}</div><div className="meta">{m.percent}% of order · due {date(m.due_date)}</div></div>
              <StatusBadge value={m.done ? 'Completed' : m.due_date < todayISO() ? 'Overdue' : 'Pending'} />
            </label>
          ))}
        </div>
      )}

      {tab === 'bills' && (
        <ListTable rows={s.bills} defaultSort={{ key: 'date', dir: 'desc' }} onRowClick={(r) => setViewTxn(r.id)}
          empty={<Empty title="No bills yet" text="Measure the work done, then make a bill from the un-billed quantity." />}
          columns={[
            { key: 'date', label: 'Bill date', type: 'date' }, { key: 'txn_no', label: 'No.' }, { key: 'document_no', label: 'Vendor bill no.' },
            { key: 'subtotal', label: 'Sub total', type: 'money' }, { key: 'deduction', label: 'Deduction', type: 'money' },
            { key: 'amount', label: 'Net amount', type: 'money' }, { key: 'settled_amount', label: 'Paid', type: 'money' }, { key: 'status', label: 'Status', type: 'status' },
          ]} />
      )}

      {tab === 'measurements' && (
        <ListTable rows={measurements} defaultSort={{ key: 'date', dir: 'desc' }} onRowClick={setEditMeas} onEdit={setEditMeas} onDelete={(r) => deleteRow('measurements', r.id)}
          columns={[
            { key: 'date', label: 'Date', type: 'date' }, { key: 'item', label: 'Item', wrap: true }, { key: 'description', label: 'Description', wrap: true }, { key: 'location', label: 'Location' },
            { key: 'nos', label: 'Nos', type: 'number' }, { key: 'length', label: 'L', type: 'number' }, { key: 'width', label: 'W', type: 'number' }, { key: 'height', label: 'H', type: 'number' },
            { key: 'qty', label: 'Qty', type: 'number', render: (r) => <span className={r.deduct ? 'neg-val' : ''}>{r.qty} {r.unit}</span> },
          ]} />
      )}

      <MeasurementBook open={!!viewMb} title={viewMb ? `${viewMb.name} · ${wo.wo_no}` : ''} unit={viewMb?.unit} rows={viewMb?.mb} date={viewMb?.mb_date}
        onClose={() => setViewMb(null)} onSave={saveOrderMb} />
      <MeasurementBook open={!!editMeas} title={editMeas ? `${editMeas.item} · ${wo.wo_no}` : ''} unit={editMeas?.unit} date={editMeas?.date}
        rows={editMeas ? [{ description: editMeas.description, location: editMeas.location, nos: editMeas.nos ?? '', length: editMeas.length ?? '', width: editMeas.width ?? '', height: editMeas.height ?? '', deduct: !!editMeas.deduct }] : []}
        onClose={() => setEditMeas(null)} onSave={saveEditedMeas} />
      <MeasurementBook open={!!measure} title={measure ? `${measure.name} · ${wo.wo_no}` : ''} unit={measure?.unit} onClose={() => setMeasure(null)} onSave={saveMeasurements} />
      <TransactionForm open={billing} onClose={() => setBilling(false)} data={data} workOrderId={wo.id} />
      <TransactionForm open={!!paying} onClose={() => setPaying(null)} data={data} againstBill={paying} />
      <TransactionForm open={!!editTxn} onClose={() => setEditTxn(null)} data={data} editTxn={editTxn} />
      <TransactionDetail txn={viewTxn && data.transactionsById[viewTxn]} data={data} onClose={() => setViewTxn(null)} onOpen={setViewTxn}
        onPay={(t) => { setViewTxn(null); setPaying(t); }} onEdit={(t) => { setViewTxn(null); setEditTxn(t); }} />
      <FormDrawer open={request} title="Payment request" subtitle={`${vendor.name} · ${wo.wo_no}`} initial={{ date: todayISO(), amount: Math.round(s.due) || '', purpose: 'Running bill' }}
        fields={[
          { key: 'amount', label: 'Amount', type: 'money', required: true, half: true }, { key: 'date', label: 'Date', type: 'date', required: true, half: true },
          { key: 'purpose', label: 'Purpose', type: 'select', options: ['Running bill', 'Labour advance', 'Final bill'] },
        ]}
        submitLabel="Send for approval"
        onClose={() => setRequest(false)}
        onSubmit={(x) => createRow('payment_requests', { ...x, amount: Number(x.amount), req_no: nextNumber(data.payment_requests || [], 'req_no', 'PR'), project_id: wo.project_id, party_id: wo.vendor_id, work_order_id: wo.id, requested_by: data.users[0]?.id, status: 'Pending' })} />
    </>
  );
}

function WorkOrderForm({ open, wo, data, projectId, onClose, onSaved }) {
  const [v, setV] = useState({});
  const [items, setItems] = useState([]);
  const [ms, setMs] = useState([]);
  const [errors, setErrors] = useState({});
  const [mbItem, setMbItem] = useState(null); // index of the item whose Measurement Book is open
  useEffect(() => {
    if (!open) return;
    setErrors({}); setMbItem(null);
    if (wo) { setV({ ...wo }); setItems(wo.items.map((i) => ({ ...i }))); setMs((wo.milestones || []).map((m) => ({ ...m }))); return; }
    setV({ date: todayISO(), status: 'Pending', gst: 0, vendor_id: '', title: '', note: '' });
    setItems([{ id: uid(), name: '', unit: 'sqft', qty: '', rate: '', task_id: '' }]);
    setMs([]);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;

  const rates = (data.library_items || []).filter((x) => x.kind === 'subcon_rate');
  const tasks = data.tasks.filter((t) => t.project_id === projectId);
  const setItem = (i, k, val) => setItems((xs) => xs.map((x, j) => {
    if (j !== i) return x;
    const n = { ...x, [k]: val };
    if (k === 'name') { const r = rates.find((y) => y.name === val); if (r) Object.assign(n, { unit: r.unit, rate: r.rate }); }
    if (k === 'task_id') { const t = data.tasksById[val]; if (t) Object.assign(n, { name: n.name || `${t.name} (labour)`, unit: t.unit, qty: n.qty || t.boq_qty }); }
    return n;
  }));
  const total = items.reduce((a, i) => a + (Number(i.qty) || 0) * (Number(i.rate) || 0), 0);

  async function save() {
    const errs = validate([{ key: 'vendor_id', label: 'Sub contractor', required: true }, { key: 'date', label: 'Date', required: true }, { key: 'title', label: 'Title', required: true }], v);
    const good = items.filter((i) => i.name && Number(i.qty));
    if (!good.length) errs.items = 'Add at least one item with a quantity';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const row = {
      vendor_id: v.vendor_id, title: v.title, date: v.date, status: v.status, gst: Number(v.gst) || 0, retention_pct: 0, note: v.note || null,
      items: good.map((i) => ({ id: i.id || uid(), name: i.name, unit: i.unit, qty: Number(i.qty), rate: Number(i.rate) || 0, task_id: i.task_id || null, ...(i.mb?.length ? { mb: i.mb, mb_date: i.mb_date || v.date } : {}) })),
      milestones: ms.filter((m) => m.name).map((m) => ({ ...m, id: m.id || uid(), percent: Number(m.percent) || 0 })),
    };
    const saved = wo ? await updateRow('work_orders', wo.id, row)
      : await createRow('work_orders', { ...row, project_id: projectId, wo_no: nextNumber(data.work_orders || [], 'wo_no', 'WO'), created_at: new Date().toISOString() });
    onClose();
    if (!wo) onSaved(saved);
  }

  const grid = { gridTemplateColumns: '1.4fr 1fr 80px 80px 90px 30px' };
  return (
    <Drawer open onClose={onClose} width={800} title={wo ? `Edit ${wo.wo_no}` : 'New sub con work order'} subtitle={nameOf(data.projectsById, projectId)}
      footer={<><span className="count">Order value {money(total)}</span><div style={{ flex: 1 }} /><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>{wo ? 'Save changes' : 'Create work order'}</button></>}>
      <div className="form-grid">
        <Field field={{ key: 'vendor_id', label: 'Sub contractor', type: 'select', required: true, options: data.parties.filter((p) => VENDOR_TYPES.includes(p.type)).map((p) => ({ value: p.id, label: p.name })) }} value={v.vendor_id} error={errors.vendor_id} onChange={(x) => setV({ ...v, vendor_id: x })} />
        <Field field={{ key: 'title', label: 'Work order title', required: true, placeholder: 'e.g. Bari darvaja, Flooring labour' }} value={v.title} error={errors.title} onChange={(x) => setV({ ...v, title: x })} />
        <Field field={{ key: 'date', label: 'Work order date', type: 'date', required: true, half: true }} value={v.date} onChange={(x) => setV({ ...v, date: x })} />
        <Field field={{ key: 'status', label: 'Approval', type: 'select', options: ['Pending', 'Approved'], half: true }} value={v.status} onChange={(x) => setV({ ...v, status: x })} />
        <Field field={{ key: 'gst', label: 'Tax (GST %)', type: 'select', options: ['0', '5', '12', '18'], half: true }} value={String(v.gst ?? 0)} onChange={(x) => setV({ ...v, gst: Number(x) })} />
        <div className="form-section">Items</div>
        <div className="lines">
          <div className="line line-head" style={grid}><span>Item</span><span>Linked BOQ task</span><span>Unit</span><span>Qty</span><span>Rate ₹</span><span /></div>
          {items.map((i, k) => (
            <div key={i.id} className="line" style={grid}>
              <input className="input" list="wo-rates" placeholder="Item / work" value={i.name} onChange={(e) => setItem(k, 'name', e.target.value)} />
              <select className="input" value={i.task_id || ''} onChange={(e) => setItem(k, 'task_id', e.target.value)}>
                <option value="">None</option>{tasks.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <select className="input" value={i.unit} onChange={(e) => setItem(k, 'unit', e.target.value)}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
              <input className="input" placeholder="Qty" aria-label="Qty" type="number" step="any" value={i.qty} onChange={(e) => setItem(k, 'qty', e.target.value)} />
              <input className="input" placeholder="Rate ₹" aria-label="Rate ₹" type="number" step="any" value={i.rate} onChange={(e) => setItem(k, 'rate', e.target.value)} />
              <button className="btn btn-ghost icon-btn btn-sm" aria-label="Remove item" onClick={() => setItems(items.filter((_, j) => j !== k))}><Trash2 /></button>
              <div className="wo-mb-link">
                <button type="button" className={i.mb?.length ? 'mb-done' : ''} onClick={() => setMbItem(k)}>
                  {i.mb?.length ? `Measurement: ${i.mb.length} Added · ${mbTotal(i.mb, i.unit)} ${i.unit} · Edit` : '+ Add Measurement'}
                </button>
              </div>
            </div>
          ))}
          <datalist id="wo-rates">{rates.map((r) => <option key={r.id} value={r.name} />)}</datalist>
          {errors.items && <div className="field-error">{errors.items}</div>}
          <div><button className="btn btn-sm" onClick={() => setItems([...items, { id: uid(), name: '', unit: 'sqft', qty: '', rate: '', task_id: '' }])}><Plus /> Add item</button></div>
        </div>
        <div className="form-section">Payment milestones (optional)</div>
        <div className="lines">
          {ms.map((m, k) => (
            <div key={m.id || k} className="line" style={{ gridTemplateColumns: '1fr 90px 150px 30px' }}>
              <input className="input" placeholder="Milestone" value={m.name} onChange={(e) => setMs(ms.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)))} />
              <input className="input" type="number" placeholder="%" value={m.percent} onChange={(e) => setMs(ms.map((x, j) => (j === k ? { ...x, percent: e.target.value } : x)))} />
              <input className="input" type="date" value={m.due_date || ''} onChange={(e) => setMs(ms.map((x, j) => (j === k ? { ...x, due_date: e.target.value } : x)))} />
              <button className="btn btn-ghost icon-btn btn-sm" aria-label="Remove milestone" onClick={() => setMs(ms.filter((_, j) => j !== k))}><Trash2 /></button>
            </div>
          ))}
          <div><button className="btn btn-sm" onClick={() => setMs([...ms, { id: uid(), name: '', percent: '', due_date: todayISO(), done: false }])}><Plus /> Add milestone</button></div>
        </div>
        <Field field={{ key: 'note', label: 'Note / terms', type: 'textarea' }} value={v.note} onChange={(x) => setV({ ...v, note: x })} />
      </div>
      <MeasurementBook open={mbItem != null} title={items[mbItem]?.name || 'Item'} unit={items[mbItem]?.unit} rows={items[mbItem]?.mb} date={items[mbItem]?.mb_date}
        onClose={() => setMbItem(null)}
        onSave={(rows, total, day) => {
          // The measurement total becomes the item's order quantity, like the client's app.
          setItems((xs) => xs.map((x, j) => (j === mbItem ? { ...x, mb: rows, mb_date: day, qty: rows.length ? total : x.qty } : x)));
          setMbItem(null);
        }} />
    </Drawer>
  );
}

