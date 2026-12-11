import { useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Plus, Pencil, FileText, ClipboardList, Download } from 'lucide-react';
import { useData, useTabParam, nextNumber } from '../data/hooks.js';
import { createRow, updateRow, deleteRow } from '../data/db.js';
import { moneySummary, projectProgress, stockByMaterial, materialMoves, TASK_STATUSES, UNITS, partyStatus } from '../data/domain.js';
import { PageHeader, Tabs, Section, FormDrawer, ListTable, Loading, ProgressBar, Empty, Drawer } from '../components/ui.jsx';
import { KpiCards, StatusBadge } from '../components/Cells.jsx';
import Transactions, { ProjectMoneyCards } from '../components/Transactions.jsx';
import PaymentRequests from '../components/PaymentRequests.jsx';
import ProjectHeader, { initials } from '../components/ProjectHeader.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import ProjectDashboard from '../components/ProjectDashboard.jsx';
import TransactionForm from '../components/TransactionForm.jsx';
import SubconTab from '../components/Subcon.jsx';
import AttendanceSheet from '../components/Attendance.jsx';
import { ledgerRows, balanceStatus, nameOf } from '../reports/common.js';
import { money, date, todayISO } from '../utils/format.js';
import { CORE } from './Dashboard.jsx';
import { projectFields } from './Projects.jsx';
import MeasurementBook from '../components/MeasurementBook.jsx';
import { printTransaction, DEFAULT_INCLUDE } from '../utils/invoice.js';

const TABLES = [...CORE, 'tasks', 'progress_entries', 'materials', 'material_requests', 'material_receipts', 'material_usage', 'attendance', 'payment_requests'];

export default function ProjectDetail() {
  const { id } = useParams();
  const { data } = useData(TABLES);
  const [rawTab, setTab] = useTabParam('dashboard');
  const tab = { overview: 'dashboard', transactions: 'transaction', tasks: 'boq', progress: 'task', materials: 'material', parties: 'party' }[rawTab] || rawTab;
  const [txnView, setTxnView] = useState('transactions');
  const [taskView, setTaskView] = useState('tasks');
  const [partyType, setPartyType] = useState('');
  const [form, setForm] = useState(null); // { kind, row }
  const [boqMb, setBoqMb] = useState(null); // BOQ item whose Measurement Book is open
  const [openParty, setOpenParty] = useState(null); // party row shown in the detail drawer
  const [newEntry, setNewEntry] = useState(false);
  const partiesOnScreen = useRef({ rows: null, q: '' }); // party list after search and sort, for the export

  const p = data?.projectsById[id];
  const v = useMemo(() => {
    if (!data || !p) return null;
    const txns = data.transactions.filter((t) => t.project_id === id);
    const tasks = data.tasks.filter((t) => t.project_id === id);
    return {
      txns,
      tasks: tasks.map((t) => ({ ...t, progress: t.boq_qty ? (t.done_qty / t.boq_qty) * 100 : 0, boq_value: t.boq_qty * t.rate, billed_value: (t.billed_qty || 0) * t.rate, late: t.status !== 'Completed' && t.end_date < todayISO() })),
      money: moneySummary(data.transactions, id),
      progress: projectProgress(data.tasks, id),
      dpr: data.progress_entries.filter((e) => e.project_id === id).map((e) => ({ ...e, task: nameOf(data.tasksById, e.task_id), unit: nameOf(data.tasksById, e.task_id, 'unit') })),
      stock: stockByMaterial(data, id).filter((s) => s.received || s.used),
      moves: materialMoves(data, id),
      requests: data.material_requests.filter((r) => r.project_id === id).flatMap((r) => r.items.map((i, k) => ({ id: r.id + k, req: r, mr_no: r.mr_no, date: r.date, status: r.status, material: nameOf(data.materialsById, i.material_id), qty: i.qty, unit: nameOf(data.materialsById, i.material_id, 'unit') }))),
      lines: ledgerRows({ ...data, transactions: txns }),
      parties: (() => {
        const m = {};
        ledgerRows({ ...data, transactions: txns }).forEach((l) => {
          m[l.party] = m[l.party] || { id: l.party, party: l.party, party_type: l.party_type, debit: 0, credit: 0 };
          m[l.party].debit += l.debit;
          m[l.party].credit += l.credit;
        });
        return Object.values(m).map((x) => ({ ...x, balance: x.debit - x.credit, status: partyStatus(x.party_type, x.debit - x.credit) }));
      })(),
    };
  }, [data, p, id]);

  if (!data) return <Loading />;
  if (!p) return <div className="page card"><Empty title="Project not found" /></div>;

  const taskOptions = v.tasks.map((t) => ({ value: t.id, label: `${t.name} (${t.unit})` }));
  // Saved quotations live on the project; each keeps its own copy of the BOQ items.
  const quotations = [...(p.quotations || [])].sort((a, b) => (b.date + b.created_at < a.date + a.created_at ? -1 : 1));
  const downloadQuote = (q) => printTransaction({
    id: q.id, txn_no: q.quote_no, type: 'Quotation', category: 'Quotation', date: q.date, valid_till: q.valid_till,
    project_id: id, party_id: q.party_id, items: q.items, subtotal: q.subtotal, tax: q.tax, gst_pct: q.gst_pct, amount: q.amount, description: q.note, terms: q.terms,
  }, data, 'PDF', { ...DEFAULT_INCLUDE, hsn: false });
  const deleteQuote = (q) => updateRow('projects', id, { quotations: (p.quotations || []).filter((x) => x.id !== q.id) });
  const materials = data.materials.map((m) => ({ value: m.id, label: `${m.name} (${m.unit})` }));

  const forms = {
    project: { title: 'Edit project', fields: projectFields(data), save: (x) => updateRow('projects', id, { ...x, budget: Number(x.budget) || 0 }), remove: async () => { await deleteRow('projects', id); history.back(); } },
    // Quotation PDF of the whole BOQ, to send to the party. Each item's measurements print under it.
    quote: {
      title: 'New quotation',
      subtitle: `All ${v.tasks.length} BOQ items, with their measurements. It is saved in this project and downloaded as a PDF.`,
      submitLabel: 'Save & download PDF',
      fields: [
        { key: 'quote_no', label: 'Quotation no.', required: true, half: true },
        { key: 'date', label: 'Date', type: 'date', required: true, half: true },
        { key: 'party_id', label: 'Quotation for (party)', type: 'select', options: data.parties.map((x) => ({ value: x.id, label: `${x.name}${x.type ? ' · ' + x.type : ''}` })), required: true },
        { key: 'gst_pct', label: 'GST', type: 'select', options: ['0', '5', '12', '18', '28'].map((g) => ({ value: g, label: g === '0' ? 'No GST' : g + '%' })), half: true },
        { key: 'valid_till', label: 'Valid till', type: 'date', half: true },
        { key: 'note', label: 'Note', type: 'textarea' },
        { key: 'terms', label: 'Terms & conditions', type: 'textarea' },
      ],
      initial: {
        quote_no: `QTN-${(p.quote_count || 0) + 1}`, date: todayISO(), party_id: p.client_id || '', gst_pct: '0',
        terms: p.quote_terms || '1. Rates are as per the measurements shown.\n2. Material and labour included unless written otherwise.\n3. Payment as per running bills.',
      },
      save: async (x) => {
        // A copy of the BOQ as it is now, so the saved quotation stays exactly as sent even if the BOQ changes later.
        const items = v.tasks.map((t) => ({ name: t.name, unit: t.unit, qty: Number(t.boq_qty) || 0, rate: Number(t.rate) || 0, amount: (Number(t.boq_qty) || 0) * (Number(t.rate) || 0), measurements: t.mb || [] }));
        const subtotal = items.reduce((a, i) => a + i.amount, 0);
        const gst = Number(x.gst_pct) || 0;
        const tax = Math.round(subtotal * gst) / 100;
        const q = {
          id: crypto.randomUUID(), quote_no: x.quote_no, date: x.date, party_id: x.party_id, gst_pct: gst, valid_till: x.valid_till || null,
          note: x.note || '', terms: x.terms || '', items, subtotal, tax, amount: subtotal + tax, created_at: new Date().toISOString(),
        };
        const n = Number(String(x.quote_no).match(/(\d+)\s*$/)?.[1]);
        await updateRow('projects', id, {
          quotations: [...(p.quotations || []), q],
          quote_count: Math.max(p.quote_count || 0, Number.isFinite(n) ? n : (p.quote_count || 0) + 1),
          quote_terms: x.terms || '',
        });
        await downloadQuote(q);
      },
    },
    task: {
      title: form?.row ? 'Edit task' : 'New BOQ task',
      fields: [
        { key: 'name', label: 'Task / BOQ item', required: true },
        { key: 'unit', label: 'Unit', type: 'select', options: UNITS, half: true, required: true },
        { key: 'status', label: 'Status', type: 'select', options: TASK_STATUSES, half: true, required: true },
        { key: 'boq_qty', label: 'BOQ quantity', type: 'number', half: true, required: true },
        { key: 'rate', label: 'Rate (to client)', type: 'money', half: true, required: true },
        { key: 'start_date', label: 'Start', type: 'date', half: true, required: true },
        { key: 'end_date', label: 'Planned end', type: 'date', half: true, required: true },
        { key: 'budget_labour', label: 'Labour budget', type: 'money', half: true },
        { key: 'budget_material', label: 'Material budget', type: 'money', half: true },
      ],
      initial: form?.row || { unit: 'sqft', status: 'Not Started', start_date: todayISO() },
      save: (x) => form?.row
        ? updateRow('tasks', form.row.id, x)
        : createRow('tasks', { ...x, project_id: id, done_qty: 0, billed_qty: 0, actual_labour: 0, actual_material: 0, actual_end_date: null, budget_labour: x.budget_labour || 0, budget_material: x.budget_material || 0 }),
      remove: form?.row ? () => deleteRow('tasks', form.row.id) : null,
    },
    dpr: {
      title: 'Add daily progress',
      subtitle: 'The quantity is added to the task’s work done',
      fields: [
        { key: 'date', label: 'Date', type: 'date', required: true, half: true },
        { key: 'workers', label: 'Labour on site', type: 'number', half: true },
        { key: 'task_id', label: 'Task', type: 'select', options: taskOptions, required: true },
        { key: 'qty', label: 'Quantity done today', type: 'number', required: true },
        { key: 'remarks', label: 'Remarks', type: 'textarea' },
      ],
      initial: { date: todayISO() },
      save: async (x) => {
        await createRow('progress_entries', { ...x, project_id: id, qty: Number(x.qty), workers: Number(x.workers) || 0, created_by: data.users[0]?.id });
        const t = data.tasksById[x.task_id];
        const done = t.done_qty + Number(x.qty);
        await updateRow('tasks', t.id, { done_qty: done, status: done >= t.boq_qty ? 'Completed' : 'In Progress', actual_end_date: done >= t.boq_qty ? x.date : t.actual_end_date });
      },
    },
    request: {
      title: 'Request material',
      fields: [
        { key: 'date', label: 'Date', type: 'date', required: true, half: true },
        { key: 'qty', label: 'Quantity', type: 'number', required: true, half: true },
        { key: 'material_id', label: 'Material', type: 'select', options: materials, required: true },
      ],
      initial: { date: todayISO() },
      save: (x) => createRow('material_requests', { mr_no: nextNumber(data.material_requests, 'mr_no', 'MR'), project_id: id, date: x.date, requested_by: data.users[0]?.id, status: 'Pending', items: [{ material_id: x.material_id, qty: Number(x.qty), approved_qty: Number(x.qty) }] }),
    },
    usage: {
      title: 'Record material used',
      fields: [
        { key: 'date', label: 'Date', type: 'date', required: true, half: true },
        { key: 'qty', label: 'Quantity used', type: 'number', required: true, half: true },
        { key: 'material_id', label: 'Material', type: 'select', options: materials, required: true },
        { key: 'task_id', label: 'Used for task', type: 'select', options: taskOptions },
      ],
      initial: { date: todayISO() },
      save: (x) => createRow('material_usage', { ...x, project_id: id, qty: Number(x.qty), task_id: x.task_id || null }),
    },
  };
  const f = form && forms[form.kind];

  return (
    <div className="page">
      <ProjectHeader project={p} projects={data.projects} tab={tab} onTab={setTab} onEdit={() => setForm({ kind: 'project' })} />

      {tab === 'dashboard' && <ProjectDashboard data={data} project={p} />}

      {tab === 'transaction' && (txnView === 'transactions'
        ? <><ProjectMoneyCards data={data} projectId={id} /><Transactions data={data} rows={v.txns} projectId={id} showProject={false} title={`${p.name} transactions`} left={<div className="sub-tabs"><button className={'sub-tab' + (txnView === 'transactions' ? ' on' : '')} onClick={() => setTxnView('transactions')}>Transactions</button><button className={'sub-tab' + (txnView === 'requests' ? ' on' : '')} onClick={() => setTxnView('requests')}>Payment Requests</button></div>} /></>
        : <PaymentRequests data={data} projectId={id} left={<div className="sub-tabs"><button className={'sub-tab' + (txnView === 'transactions' ? ' on' : '')} onClick={() => setTxnView('transactions')}>Transactions</button><button className={'sub-tab' + (txnView === 'requests' ? ' on' : '')} onClick={() => setTxnView('requests')}>Payment Requests</button></div>} />)}

      {tab === 'subcon' && <SubconTab data={data} projectId={id} />}

      {tab === 'boq' && (
        <>
        <ListTable
          rows={v.tasks}
          defaultSort={{ key: 'start_date', dir: 'asc' }}
          onEdit={(r) => setForm({ kind: 'task', row: r })}
          onDelete={(r) => deleteRow('tasks', r.id)}
          toolbar={<>
            <button className="btn" disabled={!v.tasks.length} onClick={() => setForm({ kind: 'quote' })} title="Quotation of all BOQ items, to send to the party"><FileText /> New quotation</button>
            <button className="btn btn-primary" onClick={() => setForm({ kind: 'task' })}><Plus /> BOQ Item</button>
          </>}
          columns={[
            { key: 'sno', label: 'S.No.', sortable: false, render: (r) => v.tasks.indexOf(r) + 1 },
            { key: 'name', label: 'Item', wrap: true },
            { key: 'unit', label: 'Unit' },
            {
              key: 'mb', label: 'Measurement', sortable: false,
              render: (r) => (
                <button type="button" className={r.mb?.length ? 'mb-added' : 'link-btn'} title={r.mb?.length ? 'See or change the measurement' : 'Add a measurement (Nos × L × W × H)'} onClick={(e) => { e.stopPropagation(); setBoqMb(r); }}>
                  {r.mb?.length ? <>{r.mb.length} Added <ClipboardList size={14} /></> : '+ Add'}
                </button>
              ),
            },
            { key: 'boq_qty', label: 'BOQ Qty', type: 'number' },
            { key: 'rate', label: 'Rate', type: 'money' },
            { key: 'boq_value', label: 'BOQ Value', type: 'money' },
            { key: 'progress', label: 'Physical Progress', render: (r) => <ProgressBar value={r.progress} /> },
            { key: 'billed_qty', label: 'Billed Qty', type: 'number' },
            { key: 'billed_value', label: 'Billed Value', type: 'money' },
          ]}
        />
          {quotations.length > 0 && (
            <Section title="Quotations" subtitle="Every quotation made from this BOQ, as it was sent. Click one to download it again." flush>
              <ListTable
                rows={quotations}
                defaultSort={{ key: 'date', dir: 'desc' }}
                onRowClick={downloadQuote}
                onDelete={deleteQuote}
                columns={[
                  { key: 'quote_no', label: 'Quotation no.' },
                  { key: 'date', label: 'Date', type: 'date' },
                  { key: 'party', label: 'Party', wrap: true, render: (q) => data.partiesById[q.party_id]?.name || '—' },
                  { key: 'items', label: 'Items', sortable: false, render: (q) => q.items.length },
                  { key: 'gst_pct', label: 'GST', render: (q) => (q.gst_pct ? q.gst_pct + '%' : '—') },
                  { key: 'amount', label: 'Amount', type: 'money' },
                  { key: 'pdf', label: '', sortable: false, render: (q) => <button type="button" className="btn btn-sm" onClick={(e) => { e.stopPropagation(); downloadQuote(q); }}><Download /> PDF</button> },
                ]}
              />
            </Section>
          )}
        </>
      )}

      {tab === 'task' && <div className="toolbar-row"><div className="sub-tabs"><button className={'sub-tab' + (taskView === 'tasks' ? ' on' : '')} onClick={() => setTaskView('tasks')}>Tasks</button><button className={'sub-tab' + (taskView === 'dpr' ? ' on' : '')} onClick={() => setTaskView('dpr')}>Daily Progress (DPR)</button></div></div>}
      {tab === 'task' && taskView === 'tasks' && (
        <ListTable
          rows={v.tasks}
          defaultSort={{ key: 'start_date', dir: 'asc' }}
          onEdit={(r) => setForm({ kind: 'task', row: r })}
          onDelete={(r) => deleteRow('tasks', r.id)}
          toolbar={<button className="btn btn-primary" onClick={() => setForm({ kind: 'task' })}><Plus /> Task</button>}
          columns={[
            { key: 'name', label: 'Task', wrap: true },
            { key: 'start_date', label: 'Start', type: 'date' },
            { key: 'end_date', label: 'End', type: 'date' },
            { key: 'done_qty', label: 'Work done', type: 'number', render: (r) => `${r.done_qty} / ${r.boq_qty} ${r.unit}` },
            { key: 'progress', label: 'Progress', render: (r) => <ProgressBar value={r.progress} tone={r.late ? 'bad' : undefined} /> },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge value={r.late ? 'Running late' : r.status} /> },
          ]}
        />
      )}
      {tab === 'task' && taskView === 'dpr' && (
        <ListTable
          rows={v.dpr}
          defaultSort={{ key: 'date', dir: 'desc' }}
          onDelete={(r) => deleteRow('progress_entries', r.id)}
          toolbar={<button className="btn btn-primary" onClick={() => setForm({ kind: 'dpr' })} disabled={!v.tasks.length}><Plus /> Add today’s progress</button>}
          columns={[
            { key: 'date', label: 'Date', type: 'date' },
            { key: 'task', label: 'Task', wrap: true },
            { key: 'qty', label: 'Qty done', type: 'number', render: (r) => `${r.qty} ${r.unit || ''}` },
            { key: 'workers', label: 'Labour', type: 'number' },
            { key: 'remarks', label: 'Remarks', wrap: true },
          ]}
        />
      )}

      {tab === 'material' && (() => {
        const round = (n) => (Math.round(n * 100) / 100).toLocaleString('en-IN');
        const co = { company: data.company[0]?.name, logo: data.company[0]?.logo };
        // Per material: how much came, from which vendor, how much went out, what is left.
        const reportPdf = () => ({
          ...co, title: `Material report - ${p.name}`, rowCount: v.stock.length,
          rows: v.stock.map((r) => ({ ...r, received: `${round(r.received)} ${r.unit}`, used: `${round(r.used)} ${r.unit}`, left: `${round(r.stock)} ${r.unit}` })),
          columns: [{ key: 'material', label: 'Material', type: 'text' }, { key: 'sources', label: 'From (vendor)', type: 'text' }, { key: 'received', label: 'Came', type: 'text' },
            { key: 'used', label: 'Used / out', type: 'text' }, { key: 'left', label: 'On site', type: 'text' }, { key: 'rate', label: 'Avg rate', type: 'money' }, { key: 'in_value', label: 'Value', type: 'money' }],
          totals: { in_value: v.stock.reduce((a, r) => a + r.in_value, 0) },
        });
        const movesPdf = () => ({
          ...co, title: `Material entries - ${p.name}`, rowCount: v.moves.length,
          rows: [...v.moves].sort((a, b) => (a.date < b.date ? 1 : -1)).map((m) => ({ ...m, qty: `${m.qty_in ? '+' : '−'}${round(m.qty_in || m.qty_out)} ${m.unit}` })),
          columns: [{ key: 'date', label: 'Date', type: 'date' }, { key: 'material', label: 'Material', type: 'text' }, { key: 'movement', label: 'Entry', type: 'text' },
            { key: 'source', label: 'From / to', type: 'text' }, { key: 'ref', label: 'Bill / GRN no.', type: 'text' }, { key: 'qty', label: 'Qty', type: 'text' }, { key: 'rate', label: 'Rate', type: 'money' }, { key: 'value', label: 'Value', type: 'money' }],
          totals: { value: v.moves.reduce((a, m) => a + (m.qty_in ? m.value : 0), 0) },
        });
        return (
          <>
            <Section title="Material report" subtitle="How much of each material came to this site, from whom, how much was used and what is left"
              actions={<><ExportMenu build={reportPdf} className="btn btn-sm" label=" Report" /><button className="btn btn-sm" onClick={() => setForm({ kind: 'usage' })}><Plus /> Record usage</button></>} flush>
              <ListTable compact rows={v.stock} defaultSort={{ key: 'in_value', dir: 'desc' }}
                empty={<Empty title="No material yet" text="Material comes in from Material Purchase bills and deliveries (GRN). Record what is used with Record usage." />}
                columns={[
                  { key: 'material', label: 'Material', wrap: true },
                  { key: 'sources', label: 'From (vendor)', wrap: true, render: (r) => r.sources || '—' },
                  { key: 'received', label: 'Came', type: 'number', render: (r) => `${round(r.received)} ${r.unit}` },
                  { key: 'used', label: 'Used / out', type: 'number', render: (r) => `${round(r.used)} ${r.unit}` },
                  { key: 'stock', label: 'On site', type: 'number', render: (r) => <span className={r.stock < 0 ? 'neg-val' : ''}>{round(r.stock)} {r.unit}</span> },
                  { key: 'in_value', label: 'Value', type: 'money' },
                  { key: 'level', label: 'Level', type: 'status' },
                ]} />
            </Section>
            <div className="grid-2" style={{ marginTop: 16 }}>
              <Section title="Material entries" subtitle="Every bill, delivery, return and usage" actions={<ExportMenu build={movesPdf} className="btn btn-sm" label=" Entries" />} flush>
                <ListTable compact rows={v.moves} defaultSort={{ key: 'date', dir: 'desc' }}
                  columns={[
                    { key: 'date', label: 'Date', type: 'date' },
                    { key: 'material', label: 'Material', wrap: true, render: (r) => <>{r.material}<div className="muted" style={{ fontSize: 12 }}>{r.movement} · {r.source}{r.ref ? ' · ' + r.ref : ''}</div></> },
                    { key: 'qty_in', label: 'Qty', type: 'number', render: (r) => <span className={r.qty_out ? 'neg-val' : ''}>{r.qty_in ? '+' : '−'}{round(r.qty_in || r.qty_out)} {r.unit}</span> },
                    { key: 'value', label: 'Value', type: 'money' },
                  ]} />
              </Section>
              <Section title="Material requests" actions={<button className="btn btn-sm btn-primary" onClick={() => setForm({ kind: 'request' })}><Plus /> Request</button>} flush>
                <ListTable compact rows={v.requests} defaultSort={{ key: 'date', dir: 'desc' }} columns={[
                  { key: 'date', label: 'Date', type: 'date' },
                  { key: 'mr_no', label: 'No.' },
                  { key: 'material', label: 'Material', wrap: true },
                  { key: 'qty', label: 'Qty', type: 'number', render: (r) => `${r.qty} ${r.unit}` },
                  { key: 'status', label: 'Status', type: 'status' },
                ]} />
              </Section>
            </div>
          </>
        );
      })()}

      {tab === 'attendance' && <AttendanceSheet data={data} projectId={id} />}

      {tab === 'party' && (() => {
        const rows = v.parties.filter((r) => !partyType || r.party_type === partyType);
        const advPaid = rows.filter((r) => r.status === 'Advance Paid').reduce((a, r) => a + r.balance, 0);
        const toPay = -rows.filter((r) => r.status === 'To Pay').reduce((a, r) => a + r.balance, 0);
        const toRecv = rows.filter((r) => r.status === 'To Receive').reduce((a, r) => a + r.balance, 0);
        const COLORS = ['#16a34a', '#f59e0b', '#5b3fd6', '#e11d48', '#0ea5e9', '#a855f7'];
        const phoneOf = (name) => data.parties.find((x) => x.name === name)?.phone || '';
        // All parties of this project (as filtered and searched on screen), with their balance in this project.
        const exportParties = () => {
          const shown = (partiesOnScreen.current.rows || rows).map((r) => ({ ...r, phone: phoneOf(r.party), amount: Math.abs(r.balance) }));
          return {
            company: data.company[0]?.name, logo: data.company[0]?.logo, title: `Parties - ${p.name}`,
            filterText: [partyType, partiesOnScreen.current.q && `search “${partiesOnScreen.current.q}”`].filter(Boolean).join(', '), rowCount: shown.length, rows: shown,
            columns: [{ key: 'party', label: 'Party', type: 'text' }, { key: 'party_type', label: 'Type', type: 'text' }, { key: 'phone', label: 'Phone', type: 'text' },
              { key: 'debit', label: 'Debit', type: 'money' }, { key: 'credit', label: 'Credit', type: 'money' }, { key: 'amount', label: 'Balance', type: 'money' }, { key: 'status', label: 'Status', type: 'text' }],
            totals: { debit: shown.reduce((a, r) => a + r.debit, 0), credit: shown.reduce((a, r) => a + r.credit, 0) },
          };
        };
        return (
          <>
            <div className="toolbar-row">
              <select className="input select-sm" value={partyType} onChange={(e) => setPartyType(e.target.value)} aria-label="Type"><option value="">Type</option>{[...new Set(v.parties.map((r) => r.party_type))].map((t) => <option key={t}>{t}</option>)}</select>
              <ExportMenu build={exportParties} className="btn" label=" All parties" />
              <div style={{ flex: 1 }} />
              <div className="mini-card"><small>Advance Paid</small><b>{money(advPaid)}</b></div>
              <div className="mini-card"><small>To Receive</small><b>{money(toRecv)}</b></div>
              <div className="mini-card pink"><small>To Pay</small><b>{money(toPay)}</b></div>
            </div>
            <ListTable
              rows={rows}
              onShown={(r, q) => { partiesOnScreen.current = { rows: r, q }; }}
              onRowClick={setOpenParty}
              defaultSort={{ key: 'balance', dir: 'desc' }}
              columns={[
                { key: 'party', label: 'Party Details', wrap: true, render: (r) => <span className="party-cell"><span className="party-avatar" style={{ background: COLORS[r.party.length % COLORS.length] }}>{initials(r.party)}</span>{r.party}</span> },
                { key: 'party_type', label: 'Type', render: (r) => <span className={'type-chip' + (r.party_type === 'Client' || r.party_type === 'Investor' ? '' : /Contractor/.test(r.party_type) ? ' contractor' : ' vendor')}>{r.party_type}</span> },
                { key: 'balance', label: 'Balance (₹)', type: 'money', render: (r) => money(Math.abs(r.balance)) },
                { key: 'status', label: 'Status', type: 'status' },
              ]}
            />
          </>
        );
      })()}

      {openParty && (() => {
        const rec = data.parties.find((x) => x.name === openParty.party) || {};
        const mine = v.lines.filter((l) => l.party === openParty.party).sort((a, b) => (a.date < b.date ? 1 : -1));
        const debit = mine.reduce((a, l) => a + l.debit, 0);
        const credit = mine.reduce((a, l) => a + l.credit, 0);
        const bal = debit - credit;
        const status = partyStatus(openParty.party_type, bal);
        // This party's statement in this project only.
        const statement = () => ({
          company: data.company[0]?.name, logo: data.company[0]?.logo, title: `Statement - ${openParty.party} - ${p.name}`,
          filterText: [openParty.party_type, rec.phone, `${status} ${money(Math.abs(bal))}`].filter(Boolean).join(' · '), rowCount: mine.length,
          rows: mine.map((l) => ({ ...l, entry: `${l.txn_type} ${l.txn_no || ''}`.trim() })),
          columns: [{ key: 'date', label: 'Date', type: 'date' }, { key: 'entry', label: 'Entry', type: 'text' }, { key: 'description', label: 'Details', type: 'text' },
            { key: 'debit', label: 'Debit', type: 'money' }, { key: 'credit', label: 'Credit', type: 'money' }, { key: 'balance', label: 'Balance', type: 'money' }],
          totals: { debit, credit },
        });
        return (
          <>
            <Drawer open onClose={() => setOpenParty(null)} width={720} title={openParty.party}
              subtitle={[openParty.party_type, rec.pid, rec.phone, p.name].filter(Boolean).join(' · ')}
              footer={<><ExportMenu className="btn" label=" Statement" build={statement} /><div style={{ flex: 1 }} /><button className="btn btn-primary" onClick={() => setNewEntry(true)}><Plus /> New entry for this party</button></>}>
              <div className="detail-head">
                <div>
                  <div className="muted" style={{ fontSize: 13 }}>{status} · in this project</div>
                  <div className={'detail-amount ' + (bal < -0.5 ? 'neg-val' : '')}>{money(Math.abs(bal))}</div>
                </div>
                <StatusBadge value={status} />
              </div>
              <div className="seg-cards">
                <div className="seg-card"><div><div className="muted">Total debit</div><div className="big">{money(debit)}</div><div className="sub">{mine.filter((l) => l.debit).length} entries</div></div></div>
                <div className="seg-card"><div><div className="muted">Total credit</div><div className="big">{money(credit)}</div><div className="sub">{mine.filter((l) => l.credit).length} entries</div></div></div>
              </div>
              <table className="mini-table stmt">
                <thead><tr><th className="d-only">Date</th><th>Entry</th><th className="right d-only">Debit</th><th className="right d-only">Credit</th><th className="right m-only">Amount</th><th className="right">Balance</th></tr></thead>
                <tbody>
                  {mine.length === 0 && <tr><td colSpan={6} className="muted">No entries yet</td></tr>}
                  {mine.map((l, i) => (
                    <tr key={i}>
                      <td className="nowrap d-only">{date(l.date)}</td>
                      <td>{l.txn_type}<div className="muted" style={{ fontSize: 12 }}>{l.txn_no}<span className="m-only"> · {date(l.date)}</span></div></td>
                      <td className="right num d-only">{l.debit ? money(l.debit) : ''}</td>
                      <td className="right num d-only">{l.credit ? money(l.credit) : ''}</td>
                      <td className="right num m-only">{l.debit ? <>Dr {money(l.debit)}</> : <>Cr {money(l.credit)}</>}</td>
                      <td className={'right num ' + (l.balance < 0 ? 'neg-val' : '')}>{money(l.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Drawer>
            <TransactionForm open={newEntry} onClose={() => setNewEntry(false)} data={data} projectId={id} defaultPartyId={rec.id}
              defaultType={openParty.party_type === 'Client' ? 'Payment In' : 'Payment Out'} />
          </>
        );
      })()}

      <MeasurementBook open={!!boqMb} title={boqMb ? `${boqMb.name} · BOQ` : ''} unit={boqMb?.unit} rows={boqMb?.mb} date={boqMb?.mb_date}
        onClose={() => setBoqMb(null)}
        onSave={async (rows, total, day) => {
          // The measured total becomes the BOQ quantity (kept as it was when every row is removed).
          await updateRow('tasks', boqMb.id, { mb: rows, mb_date: day, ...(rows.length ? { boq_qty: total } : {}) });
          setBoqMb(null);
        }} />

      {f && (
        <FormDrawer
          open
          title={f.title}
          subtitle={f.subtitle}
          submitLabel={f.submitLabel}
          fields={f.fields}
          initial={f.initial || (form.kind === 'project' ? p : {})}
          onClose={() => setForm(null)}
          onSubmit={f.save}
          onDelete={f.remove || undefined}
        />
      )}
    </div>
  );
}
