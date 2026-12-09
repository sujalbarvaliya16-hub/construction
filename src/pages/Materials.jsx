import { useEffect, useMemo, useState } from 'react';
import { Plus, Check, X, ShoppingCart, PackageCheck, FileText, Trash2 } from 'lucide-react';
import { useData, useTabParam, nextNumber } from '../data/hooks.js';
import { createRow, updateRow, deleteRow } from '../data/db.js';
import { stockByMaterial } from '../data/domain.js';
import { PageHeader, Tabs, FormDrawer, ListTable, Loading, Drawer, Field, validate, ProgressBar } from '../components/ui.jsx';
import { KpiCards } from '../components/Cells.jsx';
import { nameOf } from '../reports/common.js';
import { money, todayISO } from '../utils/format.js';
import { CORE } from './Dashboard.jsx';

const TABLES = [...CORE, 'materials', 'material_requests', 'purchase_orders', 'material_receipts', 'material_usage'];

export default function Materials() {
  const { data } = useData(TABLES);
  const [tab, setTab] = useTabParam('stock');
  const [projectId, setProjectId] = useState('');
  const [po, setPo] = useState(null);         // { fromRequest } or {}
  const [receiving, setReceiving] = useState(null);
  const [form, setForm] = useState(null);

  const v = useMemo(() => {
    if (!data) return null;
    const mat = (id, f = 'name') => nameOf(data.materialsById, id, f);
    const byProject = (r) => !projectId || r.project_id === projectId;
    return {
      stock: stockByMaterial(data, projectId || null).filter((s) => s.received || s.used),
      requests: data.material_requests.filter(byProject).map((r) => ({
        ...r, project: nameOf(data.projectsById, r.project_id), by: nameOf(data.usersById, r.requested_by),
        what: r.items.map((i) => `${mat(i.material_id)} × ${i.qty} ${mat(i.material_id, 'unit')}`).join(', '),
      })),
      orders: data.purchase_orders.filter(byProject).map((o) => {
        const value = o.items.reduce((s, i) => s + i.qty * i.rate, 0);
        const rec = o.items.reduce((s, i) => s + i.received_qty * i.rate, 0);
        return { ...o, project: nameOf(data.projectsById, o.project_id), vendor: nameOf(data.partiesById, o.vendor_id), value, received: value ? (rec / value) * 100 : 0,
          what: o.items.map((i) => mat(i.material_id)).join(', ') };
      }),
      receipts: data.material_receipts.filter(byProject).map((g) => ({
        ...g, project: nameOf(data.projectsById, g.project_id), vendor: nameOf(data.partiesById, g.vendor_id), po_no: nameOf(data.purchase_ordersById, g.po_id, 'po_no') || 'Without PO',
        value: g.items.reduce((s, i) => s + i.qty * i.rate, 0), billedLabel: g.billed ? 'Billed' : 'Not billed',
        what: g.items.map((i) => `${mat(i.material_id)} × ${i.qty}`).join(', '),
      })),
    };
  }, [data, projectId]);

  if (!data) return <Loading />;

  async function makeBill(g) {
    const items = g.items.map((i) => ({ name: nameOf(data.materialsById, i.material_id), material_id: i.material_id, qty: i.qty, unit: nameOf(data.materialsById, i.material_id, 'unit'), rate: i.rate, amount: i.qty * i.rate }));
    const subtotal = items.reduce((s, i) => s + i.amount, 0);
    const tax = Math.round(subtotal * 18) / 100;
    await createRow('transactions', {
      txn_no: nextNumber(data.transactions, 'txn_no', 'MP'), type: 'Material Purchase', category: 'Expense', date: todayISO(), project_id: g.project_id, party_id: g.vendor_id,
      items, subtotal, tax, discount: 0, retention: 0, deduction: 0, amount: subtotal + tax, settled_amount: 0, status: 'Unpaid',
      description: `Bill for ${g.grn_no}`, created_at: new Date().toISOString(), created_by: data.users[0]?.id,
    });
    await updateRow('material_receipts', g.id, { billed: true });
  }

  const tabs = [
    { id: 'stock', label: 'Stock' },
    { id: 'requests', label: 'Requests', count: v.requests.filter((r) => r.status === 'Pending').length },
    { id: 'orders', label: 'Purchase orders', count: v.orders.filter((o) => o.status !== 'Received').length },
    { id: 'receipts', label: 'Deliveries (GRN)', count: v.receipts.length },
  ];

  return (
    <div className="page">
      <PageHeader
        title="Materials"
        subtitle="From site request → purchase order → delivery → vendor bill."
        actions={
          <select className="input" value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project">
            <option value="">All projects</option>
            {data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        }
      />
      <KpiCards cards={[
        { label: 'Stock value', value: v.stock.reduce((s, x) => s + x.value, 0), format: 'money' },
        { label: 'Requests waiting', value: v.requests.filter((r) => r.status === 'Pending').length, format: 'number', tone: 'negative' },
        { label: 'Open purchase orders', value: v.orders.filter((o) => o.status !== 'Received' && o.status !== 'Cancelled').length, format: 'number' },
        { label: 'Delivered, not billed', value: v.receipts.filter((g) => !g.billed).reduce((s, g) => s + g.value, 0), format: 'money', note: `${v.receipts.filter((g) => !g.billed).length} deliveries` },
      ]} />
      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'stock' && (
        <ListTable rows={v.stock} defaultSort={{ key: 'value', dir: 'desc' }} searchPlaceholder="Search materials…" columns={[
          { key: 'material', label: 'Material', wrap: true },
          { key: 'category', label: 'Category' },
          { key: 'received', label: 'Received', type: 'number' },
          { key: 'used', label: 'Used', type: 'number' },
          { key: 'stock', label: 'In stock', type: 'number', render: (r) => `${Math.round(r.stock * 100) / 100} ${r.unit}` },
          { key: 'rate', label: 'Avg rate', type: 'money' },
          { key: 'value', label: 'Value', type: 'money' },
          { key: 'level', label: 'Level', type: 'status' },
        ]} />
      )}

      {tab === 'requests' && (
        <ListTable rows={v.requests} defaultSort={{ key: 'date', dir: 'desc' }} onDelete={(r) => deleteRow('material_requests', r.id)}
          toolbar={<button className="btn btn-primary" onClick={() => setForm('request')}><Plus /> New request</button>}
          columns={[
            { key: 'date', label: 'Date', type: 'date' },
            { key: 'mr_no', label: 'No.' },
            { key: 'project', label: 'Project', wrap: true },
            { key: 'what', label: 'Materials', wrap: true },
            { key: 'by', label: 'Requested by' },
            { key: 'status', label: 'Status', type: 'status' },
            { key: 'act', label: '', sortable: false, render: (r) => (
              <div className="inline-form" onClick={(e) => e.stopPropagation()}>
                {r.status === 'Pending' && <>
                  <button className="btn btn-sm" onClick={() => updateRow('material_requests', r.id, { status: 'Approved' })}><Check /> Approve</button>
                  <button className="btn btn-sm btn-ghost" onClick={() => updateRow('material_requests', r.id, { status: 'Rejected' })}><X /></button>
                </>}
                {r.status === 'Approved' && <button className="btn btn-sm btn-primary" onClick={() => setPo({ fromRequest: r })}><ShoppingCart /> Create PO</button>}
              </div>
            ) },
          ]} />
      )}

      {tab === 'orders' && (
        <ListTable rows={v.orders} defaultSort={{ key: 'date', dir: 'desc' }}
          toolbar={<button className="btn btn-primary" onClick={() => setPo({})}><Plus /> New purchase order</button>}
          columns={[
            { key: 'date', label: 'Date', type: 'date' },
            { key: 'po_no', label: 'PO no.' },
            { key: 'project', label: 'Project', wrap: true },
            { key: 'vendor', label: 'Vendor', wrap: true },
            { key: 'what', label: 'Materials', wrap: true },
            { key: 'value', label: 'Value', type: 'money' },
            { key: 'received', label: 'Received', render: (r) => <ProgressBar value={r.received} /> },
            { key: 'status', label: 'Status', type: 'status' },
            { key: 'act', label: '', sortable: false, render: (r) => r.status !== 'Received' && r.status !== 'Cancelled' && (
              <button className="btn btn-sm btn-primary" onClick={(e) => { e.stopPropagation(); setReceiving(r); }}><PackageCheck /> Receive</button>
            ) },
          ]} />
      )}

      {tab === 'receipts' && (
        <ListTable rows={v.receipts} defaultSort={{ key: 'date', dir: 'desc' }}
          toolbar={<button className="btn btn-primary" onClick={() => setForm('receipt')}><Plus /> Delivery without PO</button>}
          columns={[
            { key: 'date', label: 'Date', type: 'date' },
            { key: 'grn_no', label: 'GRN no.' },
            { key: 'po_no', label: 'PO' },
            { key: 'project', label: 'Project', wrap: true },
            { key: 'vendor', label: 'Vendor', wrap: true },
            { key: 'what', label: 'Materials', wrap: true },
            { key: 'value', label: 'Value', type: 'money' },
            { key: 'billedLabel', label: 'Bill', type: 'status' },
            { key: 'act', label: '', sortable: false, render: (r) => !r.billed && (
              <button className="btn btn-sm" title="Creates a Material Purchase bill (GST 18%) from this delivery" onClick={(e) => { e.stopPropagation(); makeBill(r); }}><FileText /> Create bill</button>
            ) },
          ]} />
      )}

      {form === 'request' && (
        <FormDrawer open title="New material request" initial={{ date: todayISO(), project_id: projectId }}
          fields={[
            { key: 'project_id', label: 'Project', type: 'select', required: true, options: data.projects.map((p) => ({ value: p.id, label: p.name })) },
            { key: 'material_id', label: 'Material', type: 'select', required: true, options: data.materials.map((m) => ({ value: m.id, label: `${m.name} (${m.unit})` })) },
            { key: 'qty', label: 'Quantity', type: 'number', required: true, half: true },
            { key: 'date', label: 'Needed by', type: 'date', required: true, half: true },
          ]}
          onClose={() => setForm(null)}
          onSubmit={(x) => createRow('material_requests', { mr_no: nextNumber(data.material_requests, 'mr_no', 'MR'), project_id: x.project_id, date: x.date, requested_by: data.users[0]?.id, status: 'Pending', items: [{ material_id: x.material_id, qty: Number(x.qty), approved_qty: Number(x.qty) }] })} />
      )}
      {form === 'receipt' && (
        <FormDrawer open title="Delivery without PO" subtitle="Material that arrived on site without a purchase order" initial={{ date: todayISO(), project_id: projectId }}
          fields={[
            { key: 'project_id', label: 'Project', type: 'select', required: true, options: data.projects.map((p) => ({ value: p.id, label: p.name })) },
            { key: 'vendor_id', label: 'Vendor', type: 'select', required: true, options: data.parties.filter((p) => p.type === 'Material Supplier').map((p) => ({ value: p.id, label: p.name })) },
            { key: 'material_id', label: 'Material', type: 'select', required: true, options: data.materials.map((m) => ({ value: m.id, label: `${m.name} (${m.unit})` })) },
            { key: 'qty', label: 'Quantity', type: 'number', required: true, half: true },
            { key: 'rate', label: 'Rate', type: 'money', required: true, half: true },
            { key: 'date', label: 'Received on', type: 'date', required: true },
          ]}
          onClose={() => setForm(null)}
          onSubmit={(x) => createRow('material_receipts', { grn_no: nextNumber(data.material_receipts, 'grn_no', 'GRN'), project_id: x.project_id, vendor_id: x.vendor_id, po_id: null, date: x.date, billed: false, items: [{ material_id: x.material_id, qty: Number(x.qty), rate: Number(x.rate) }] })} />
      )}

      <PoForm open={!!po} fromRequest={po?.fromRequest} data={data} projectId={projectId} onClose={() => setPo(null)} />
      <ReceiveForm order={receiving} data={data} onClose={() => setReceiving(null)} />
    </div>
  );
}

function PoForm({ open, fromRequest, data, projectId, onClose }) {
  const rateOf = (id) => {
    const r = data.material_receipts.flatMap((g) => g.items).filter((i) => i.material_id === id);
    return r.length ? r[r.length - 1].rate : '';
  };
  const [v, setV] = useState({});
  const [lines, setLines] = useState([]);
  const [errors, setErrors] = useState({});
  useEffect(() => {
    if (!open) return;
    setV({ project_id: fromRequest?.project_id || projectId || '', date: todayISO(), vendor_id: '' });
    setLines(fromRequest ? fromRequest.items.map((i) => ({ material_id: i.material_id, qty: i.approved_qty, rate: rateOf(i.material_id) })) : [{ material_id: '', qty: '', rate: '' }]);
    setErrors({});
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;
  const total = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.rate) || 0), 0);
  const setLine = (i, k, val) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: val, ...(k === 'material_id' ? { rate: rateOf(val) } : {}) } : l)));

  async function save() {
    const fields = [{ key: 'project_id', label: 'Project', required: true }, { key: 'vendor_id', label: 'Vendor', required: true }, { key: 'date', label: 'Date', required: true }];
    const errs = validate(fields, v);
    if (!lines.some((l) => l.material_id && Number(l.qty))) errs.lines = 'Add at least one material';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    await createRow('purchase_orders', {
      po_no: nextNumber(data.purchase_orders, 'po_no', 'PO'), project_id: v.project_id, vendor_id: v.vendor_id, date: v.date, status: 'Open',
      items: lines.filter((l) => l.material_id && Number(l.qty)).map((l) => ({ material_id: l.material_id, qty: Number(l.qty), rate: Number(l.rate) || 0, received_qty: 0 })),
    });
    if (fromRequest) await updateRow('material_requests', fromRequest.id, { status: 'Ordered' });
    onClose();
  }

  return (
    <Drawer open onClose={onClose} width={620} title={fromRequest ? `Purchase order for ${fromRequest.mr_no}` : 'New purchase order'}
      footer={<><span className="count">Total {money(total)}</span><div style={{ flex: 1 }} /><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>Create PO</button></>}>
      <div className="form-grid">
        <Field field={{ key: 'project_id', label: 'Project', type: 'select', required: true, options: data.projects.map((p) => ({ value: p.id, label: p.name })) }} value={v.project_id} error={errors.project_id} onChange={(x) => setV({ ...v, project_id: x })} />
        <Field field={{ key: 'vendor_id', label: 'Vendor', type: 'select', required: true, half: true, options: data.parties.filter((p) => p.type === 'Material Supplier').map((p) => ({ value: p.id, label: p.name })) }} value={v.vendor_id} error={errors.vendor_id} onChange={(x) => setV({ ...v, vendor_id: x })} />
        <Field field={{ key: 'date', label: 'PO date', type: 'date', required: true, half: true }} value={v.date} onChange={(x) => setV({ ...v, date: x })} />
        <div className="form-section">Materials</div>
        <div className="lines">
          <div className="line line-head" style={{ gridTemplateColumns: '1fr 90px 100px 100px 30px' }}><span>Material</span><span>Qty</span><span>Rate ₹</span><span style={{ textAlign: 'right' }}>Amount</span><span /></div>
          {lines.map((l, i) => (
            <div key={i} className="line" style={{ gridTemplateColumns: '1fr 90px 100px 100px 30px' }}>
              <select className="input" value={l.material_id} onChange={(e) => setLine(i, 'material_id', e.target.value)}>
                <option value="">Select…</option>
                {data.materials.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>)}
              </select>
              <input className="input" type="number" value={l.qty} onChange={(e) => setLine(i, 'qty', e.target.value)} />
              <input className="input" type="number" value={l.rate} onChange={(e) => setLine(i, 'rate', e.target.value)} />
              <span className="amt">{money((Number(l.qty) || 0) * (Number(l.rate) || 0))}</span>
              <button className="btn btn-ghost icon-btn btn-sm" aria-label="Remove" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 /></button>
            </div>
          ))}
          {errors.lines && <div className="field-error">{errors.lines}</div>}
          <div><button className="btn btn-sm" onClick={() => setLines([...lines, { material_id: '', qty: '', rate: '' }])}><Plus /> Add material</button></div>
        </div>
      </div>
    </Drawer>
  );
}

// Receive (part of) a purchase order: creates a GRN and updates the PO.
function ReceiveForm({ order, data, onClose }) {
  const [qty, setQty] = useState({});
  const [day, setDay] = useState(todayISO());
  useEffect(() => {
    if (order) setQty(Object.fromEntries(order.items.map((i, k) => [k, Math.max(0, i.qty - i.received_qty)])));
  }, [order]);
  if (!order) return null;

  async function save() {
    const got = order.items.map((i, k) => ({ ...i, now: Math.max(0, Number(qty[k]) || 0) }));
    if (!got.some((i) => i.now > 0)) return;
    await createRow('material_receipts', {
      grn_no: nextNumber(data.material_receipts, 'grn_no', 'GRN'), project_id: order.project_id, vendor_id: order.vendor_id, po_id: order.id, date: day, billed: false,
      items: got.filter((i) => i.now > 0).map((i) => ({ material_id: i.material_id, qty: i.now, rate: i.rate })),
    });
    const items = got.map(({ now, ...i }) => ({ ...i, received_qty: i.received_qty + now }));
    const full = items.every((i) => i.received_qty >= i.qty);
    await updateRow('purchase_orders', order.id, { items, status: full ? 'Received' : 'Partly Received' });
    onClose();
  }

  return (
    <Drawer open onClose={onClose} title={`Receive ${order.po_no}`} subtitle={`${order.vendor} → ${order.project}`}
      footer={<><div style={{ flex: 1 }} /><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}><PackageCheck /> Save delivery</button></>}>
      <div className="form-grid">
        <Field field={{ key: 'd', label: 'Received on', type: 'date' }} value={day} onChange={setDay} />
        <table className="mini-table">
          <thead><tr><th>Material</th><th className="right">Ordered</th><th className="right">Already in</th><th className="right">Received now</th></tr></thead>
          <tbody>
            {order.items.map((i, k) => (
              <tr key={k}>
                <td>{nameOf(data.materialsById, i.material_id)}</td>
                <td className="right num">{i.qty}</td>
                <td className="right num">{i.received_qty}</td>
                <td className="right"><input className="input" style={{ width: 100, height: 32 }} type="number" value={qty[k] ?? ''} onChange={(e) => setQty({ ...qty, [k]: e.target.value })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Drawer>
  );
}
