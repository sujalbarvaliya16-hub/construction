// Advance & settlement, sub-contractor, GST, misc and payroll reports.
import { txnBase, SALES_TYPES, EXPENSE_TYPES, nameOf, ledgerRows } from '../common.js';
import { sum, groupSum, byMonth, groupPair, daysBetween, SOURCE_DATE, SOURCE_PROJECT } from '../engine.js';
import { billOfPayment, paymentsOfBill, isAdvance } from '../../data/txnLogic.js';
import { woSummary } from '../../data/workOrders.js';
import { partyStatus } from '../../data/domain.js';
import { todayISO } from '../../utils/format.js';

const col = (key, label, type = 'text', o = {}) => ({ key, label, type, ...o });
const T = ['transactions', 'projects', 'parties', 'users', 'cost_codes', 'bank_accounts'];
const f = {
  date: { key: 'date', label: 'Date', type: 'date' },
  project: { key: 'project', label: 'Project', type: 'select' },
  party: { key: 'party', label: 'Party', type: 'select' },
  status: { key: 'status', label: 'Status', type: 'select' },
  type: { key: 'txn_type', label: 'Type', type: 'select' },
};

// ---------- Advance & settlement ----------
const advanceReports = [
  {
    id: 'advance-register', group: 'payments', title: 'Advance Register',
    description: 'Payments made or received on account that are not yet adjusted against any bill.',
    tables: T,
    build: (d) => d.transactions.filter((t) => t.amount > 0.005 && isAdvance(t, d.transactions)).map((t) => ({
      ...txnBase(t, d), direction: t.type === 'Payment Out' ? 'Advance Paid' : 'Advance Received', amount: t.amount, age: daysBetween(t.date, todayISO()),
    })),
    columns: [col('date', 'Date', 'date'), col('txn_no', 'No.'), col('direction', 'Advance'), col('project', 'Project'), col('party', 'Party'), col('party_type', 'Party type'),
      col('payment_method', 'Method'), col('amount', 'Amount', 'money', { total: true }), col('age', 'Days old', 'number'), col('description', 'Note', 'text', { hidden: true })],
    filters: [f.date, f.project, f.party, { key: 'direction', label: 'Advance', type: 'select' }, { key: 'party_type', label: 'Party type', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Advance paid', value: sum(rows.filter((r) => r.direction === 'Advance Paid'), 'amount'), format: 'money', note: 'to vendors, not adjusted' },
      { label: 'Advance received', value: sum(rows.filter((r) => r.direction === 'Advance Received'), 'amount'), format: 'money', note: 'from clients, not adjusted' },
      { label: 'Entries', value: rows.length, format: 'number' },
      { label: 'Older than 60 days', value: rows.filter((r) => r.age > 60).length, format: 'number', tone: 'negative' },
    ],
    charts: (rows) => [{ title: 'Advance by party', kind: 'pair', format: 'money', legend: ['Paid', 'Received'],
      items: groupPair(rows, 'party', (r) => (r.direction === 'Advance Paid' ? r.amount : 0), (r) => (r.direction === 'Advance Received' ? r.amount : 0)) }],
  },
  {
    id: 'bill-settlement', group: 'payments', title: 'Bill Settlement Report',
    description: 'Every invoice and bill with how much is settled, by how many payments, and what is still due.',
    tables: T,
    build: (d) => d.transactions.filter((t) => [...SALES_TYPES, ...EXPENSE_TYPES].includes(t.type)).map((t) => {
      const pays = paymentsOfBill(t, d.transactions).sort((a, b) => (a.date < b.date ? -1 : 1));
      const settled = t.settled_amount || 0;
      const balance = Math.max(0, t.amount - settled);
      const last = pays.length ? pays[pays.length - 1].date : null;
      return {
        ...txnBase(t, d), side: t.category === 'Sales' ? 'To receive' : 'To pay', amount: t.amount, settled, balance, payments: pays.length, last_payment: last,
        days: balance <= 0.5 && last ? daysBetween(t.date, last) : daysBetween(t.date, todayISO()), status: t.status,
      };
    }),
    columns: [col('date', 'Bill date', 'date'), col('txn_no', 'No.'), col('txn_type', 'Type'), col('project', 'Project'), col('party', 'Party'),
      col('amount', 'Bill amount', 'money', { total: true }), col('settled', 'Settled', 'money', { total: true }), col('balance', 'Balance due', 'money', { total: true }),
      col('payments', 'Payments', 'number'), col('last_payment', 'Last payment', 'date'), col('days', 'Days', 'number'), col('status', 'Status', 'status')],
    filters: [f.date, f.project, f.party, f.type, f.status, { key: 'side', label: 'Side', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Billed', value: sum(rows, 'amount'), format: 'money', note: `${rows.length} bills` },
      { label: 'Settled', value: sum(rows, 'settled'), format: 'money', tone: 'positive' },
      { label: 'Balance due', value: sum(rows, 'balance'), format: 'money', tone: 'negative', note: `${rows.filter((r) => r.balance > 0.5).length} open` },
      { label: 'Avg. days to settle', value: Math.round(sum(rows.filter((r) => r.balance <= 0.5), 'days') / Math.max(1, rows.filter((r) => r.balance <= 0.5).length)), format: 'number' },
    ],
    charts: (rows) => [{ title: 'Settled vs due by party', kind: 'pair', format: 'money', legend: ['Settled', 'Due'], items: groupPair(rows, 'party', 'settled', 'balance') }],
  },
  {
    id: 'payment-adjustment', group: 'payments', title: 'Payment Adjustment Report',
    description: 'Each payment and the bill it was adjusted against (or "Advance" when not adjusted).',
    tables: T,
    build: (d) => d.transactions.filter((t) => ['Payment In', 'Payment Out'].includes(t.type)).map((t) => {
      const b = billOfPayment(t, d.transactions);
      return { ...txnBase(t, d), amount: t.amount, bill_no: b?.txn_no || 'Advance', bill_type: b?.type || '—', adjusted: b ? 'Adjusted' : 'Advance' };
    }),
    columns: [col('date', 'Date', 'date'), col('txn_no', 'Payment no.'), col('txn_type', 'Type'), col('project', 'Project'), col('party', 'Party'), col('payment_method', 'Method'),
      col('amount', 'Amount', 'money', { total: true }), col('bill_no', 'Adjusted against'), col('bill_type', 'Bill type'), col('adjusted', 'Status', 'status')],
    filters: [f.date, f.project, f.party, f.type, { key: 'adjusted', label: 'Status', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Payments', value: sum(rows, 'amount'), format: 'money', note: `${rows.length} entries` },
      { label: 'Adjusted to bills', value: sum(rows.filter((r) => r.adjusted === 'Adjusted'), 'amount'), format: 'money', tone: 'positive' },
      { label: 'Still advance', value: sum(rows.filter((r) => r.adjusted === 'Advance'), 'amount'), format: 'money' },
    ],
    charts: (rows) => [{ title: 'Adjusted vs advance by month', kind: 'columns', format: 'money', items: byMonth(rows, 'date', 'amount') }],
  },
  {
    id: 'party-advance-summary', group: 'parties', title: 'Party Advance & Settlement Summary',
    description: 'Per party (and per project): unadjusted advance, open bills, and the balance after adjusting both.',
    tables: T,
    // One row per party and project, so the Project filter shows a party's position in that project.
    // The "Per party" view adds a party's projects together. Opening balances and company entries
    // (payments made without a project) sit under "Company (no project)".
    build: (d) => {
      const NONE = 'Company (no project)';
      const projOfNo = Object.fromEntries(d.transactions.map((t) => [t.txn_no, t.project_id || '']));
      const lines = ledgerRows(d);
      const out = [];
      d.parties.forEach((p) => {
        const txns = d.transactions.filter((t) => t.party_id === p.id || t.to_party_id === p.id);
        const my = lines.filter((l) => l.party === p.name);
        const pids = new Set([...txns.map((t) => t.project_id || ''), ...my.map((l) => projOfNo[l.txn_no] ?? '')]);
        if (Math.abs(Number(p.opening_balance) || 0) > 0.005) pids.add('');
        pids.forEach((pid) => {
          const inP = (t) => (t.project_id || '') === pid;
          const adv = txns.filter((t) => t.party_id === p.id && inP(t) && t.amount > 0.005 && isAdvance(t, d.transactions));
          const bills = txns.filter((t) => t.party_id === p.id && inP(t) && ['Sales', 'Expense'].includes(t.category));
          const balance = (pid ? 0 : Number(p.opening_balance) || 0) + my.filter((l) => (projOfNo[l.txn_no] ?? '') === pid).reduce((a, l) => a + l.debit - l.credit, 0);
          const row = {
            party: p.name, party_type: p.type, party_id: p.pid, project: pid ? nameOf(d.projectsById, pid) || '—' : NONE,
            bills: bills.length, billed: bills.reduce((a, t) => a + t.amount, 0), due: bills.reduce((a, t) => a + Math.max(0, t.amount - (t.settled_amount || 0)), 0),
            advance_paid: adv.filter((t) => t.type === 'Payment Out').reduce((a, t) => a + t.amount, 0),
            advance_received: adv.filter((t) => t.type === 'Payment In').reduce((a, t) => a + t.amount, 0), balance, status: partyStatus(p.type, balance),
          };
          if (row.bills || row.advance_paid || row.advance_received || Math.abs(row.balance) > 0.5) out.push(row);
        });
      });
      return out;
    },
    columns: [col('party', 'Party'), col('project', 'Project'), col('party_type', 'Type'), col('bills', 'Bills', 'number'), col('billed', 'Billed', 'money', { total: true }), col('due', 'Open bills due', 'money', { total: true }),
      col('advance_paid', 'Advance paid', 'money', { total: true }), col('advance_received', 'Advance received', 'money', { total: true }), col('balance', 'Net balance', 'money', { total: true, signed: true }), col('status', 'Status', 'status')],
    filters: [f.project, f.party, { key: 'party_type', label: 'Party type', type: 'select' }, f.status],
    defaultSort: { key: 'due', dir: 'desc' },
    summary: {
      label: 'Per party',
      group: (r) => r.party,
      fields: (g) => {
        const balance = sum(g, 'balance');
        return {
          party: g[0].party, party_type: g[0].party_type, projects: [...new Set(g.map((r) => r.project))].join(', '), bills: sum(g, 'bills'), billed: sum(g, 'billed'), due: sum(g, 'due'),
          advance_paid: sum(g, 'advance_paid'), advance_received: sum(g, 'advance_received'), balance, status: partyStatus(g[0].party_type, balance),
        };
      },
      columns: [col('party', 'Party'), col('party_type', 'Type'), col('projects', 'Project'), col('bills', 'Bills', 'number'), col('billed', 'Billed', 'money', { total: true }),
        col('due', 'Open bills due', 'money', { total: true }), col('advance_paid', 'Advance paid', 'money', { total: true }), col('advance_received', 'Advance received', 'money', { total: true }),
        col('balance', 'Net balance', 'money', { total: true, signed: true }), col('status', 'Status', 'status')],
      defaultSort: { key: 'due', dir: 'desc' },
    },
    // Cards net each party's projects first, so a party owed in one project and owing in another counts once.
    cards: (rows) => {
      const per = {};
      rows.forEach((r) => { const x = (per[r.party] = per[r.party] || { type: r.party_type, bal: 0 }); x.bal += r.balance; });
      const list = Object.values(per).map((x) => ({ balance: x.bal, status: partyStatus(x.type, x.bal) }));
      return [
        { label: 'To Receive', value: sum(list.filter((r) => r.status === 'To Receive'), 'balance'), format: 'money', tone: 'positive' },
        { label: 'To Pay', value: -sum(list.filter((r) => r.status === 'To Pay'), 'balance'), format: 'money', tone: 'negative' },
        { label: 'Advance Paid', value: sum(list.filter((r) => r.status === 'Advance Paid'), 'balance'), format: 'money' },
        { label: 'Advance Received', value: -sum(list.filter((r) => r.status === 'Advance Received'), 'balance'), format: 'money' },
      ];
    },
    charts: (rows) => [{ title: 'Parties by status', kind: 'bars', format: 'number', items: groupSum(rows, 'status', null) }],
  },
];

// ---------- Sub-contractor ----------
const WO_T = [...T, 'work_orders', 'measurements', 'tasks'];
const subconReports = [
  {
    id: 'workorder-summary', group: 'subcon', title: 'Work Order Summary',
    description: 'Each work order with order value, work done, billed, paid and due.',
    tables: WO_T,
    build: (d) => (d.work_orders || []).map((w) => {
      const s = woSummary(w, d);
      return { date: w.date, wo_no: w.wo_no, title: w.title, note: w.note || '', project: nameOf(d.projectsById, w.project_id), party: nameOf(d.partiesById, w.vendor_id), status: w.status,
        value: s.value, done: s.done, progress: s.progress, billed: s.billed, paid: s.paid, due: s.due, unbilled: Math.max(0, s.done - (s.billed ? bSub(s.bills) : 0)), milestones: `${s.milestonesDone} / ${s.milestones}` };
    }),
    columns: [col('date', 'Date', 'date'), col('wo_no', 'WO no.'), col('title', 'Title'), col('project', 'Project'), col('party', 'Sub contractor'), col('milestones', 'Milestones'),
      col('progress', 'Progress', 'progress'), col('value', 'Order value', 'money', { total: true }), col('done', 'Work done', 'money', { total: true }), col('billed', 'Billed (net)', 'money', { total: true }),
      col('unbilled', 'Done, not billed', 'money', { total: true }), col('paid', 'Paid', 'money', { total: true }), col('due', 'Due', 'money', { total: true }), col('status', 'Approval', 'status')],
    filters: [f.date, f.project, { key: 'party', label: 'Sub contractor', type: 'select' }, { key: 'status', label: 'Approval', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Order value', value: sum(rows, 'value'), format: 'money', note: `${rows.length} work orders` },
      { label: 'Work done', value: sum(rows, 'done'), format: 'money' },
      { label: 'Billed', value: sum(rows, 'billed'), format: 'money' },
      { label: 'Due to sub-contractors', value: sum(rows, 'due'), format: 'money', tone: 'negative' },
    ],
    charts: (rows) => [{ title: 'Order value vs work done', kind: 'pair', format: 'money', legend: ['Order value', 'Work done'], items: groupPair(rows, 'party', 'value', 'done') }],
  },
  {
    id: 'subcon-measurement-book', group: 'subcon', title: 'Subcon Measurement Book',
    description: 'Every measurement of sub-contractor work: Nos × L × W × H, by work order item.',
    tables: WO_T,
    build: (d) => {
      const wo = Object.fromEntries((d.work_orders || []).map((w) => [w.id, w]));
      return (d.measurements || []).filter((m) => m.work_order_id && wo[m.work_order_id]).map((m) => {
        const w = wo[m.work_order_id];
        const it = w.items.find((i) => i.id === m.wo_item_id) || {};
        return { date: m.date, wo_no: w.wo_no, project: nameOf(d.projectsById, w.project_id), party: nameOf(d.partiesById, w.vendor_id), item: it.name, description: m.description, location: m.location,
          nos: m.nos, length: m.length, width: m.width, height: m.height, qty: m.qty, unit: m.unit || it.unit, amount: (Number(m.qty) || 0) * (it.rate || 0), kind: m.deduct ? 'Deduct' : 'Add' };
      });
    },
    columns: [col('date', 'Date', 'date'), col('wo_no', 'WO no.'), col('project', 'Project'), col('party', 'Sub contractor'), col('item', 'Item'), col('description', 'Description'), col('location', 'Location'),
      col('nos', 'Nos', 'number'), col('length', 'L', 'number'), col('width', 'W', 'number'), col('height', 'H', 'number'), col('qty', 'Qty', 'number', { total: true }), col('unit', 'Unit'), col('amount', 'Value', 'money', { total: true })],
    filters: [f.date, f.project, { key: 'party', label: 'Sub contractor', type: 'select' }, { key: 'wo_no', label: 'Work order', type: 'select' }, { key: 'item', label: 'Item', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [{ label: 'Measured value', value: sum(rows, 'amount'), format: 'money', note: `${rows.length} lines` }, { label: 'Work orders', value: new Set(rows.map((r) => r.wo_no)).size, format: 'number' }],
    charts: (rows) => [{ title: 'Measured value by month', kind: 'columns', format: 'money', items: byMonth(rows, 'date', 'amount') }],
  },
  {
    id: 'subcon-deduction-retention', group: 'subcon', title: 'Subcon Deduction Report',
    description: 'Deductions made on each Sub Con Bill.',
    tables: WO_T,
    build: (d) => d.transactions.filter((t) => t.type === 'Sub Con Bill').map((t) => ({
      ...txnBase(t, d), wo_no: (d.work_orders || []).find((w) => w.id === t.work_order_id)?.wo_no || '—', total: t.subtotal - (t.discount || 0) + (t.additional_charges || 0) + (t.tax || 0),
      deduction: t.deduction || 0, amount: t.amount,
      detail: (t.adjustments || []).filter((a) => a.kind !== 'charge').map((a) => a.name).join(', '),
    })),
    columns: [col('date', 'Date', 'date'), col('txn_no', 'Bill no.'), col('wo_no', 'WO no.'), col('project', 'Project'), col('party', 'Sub contractor'), col('total', 'Bill total', 'money', { total: true }),
      col('deduction', 'Deduction', 'money', { total: true }), col('amount', 'Net', 'money', { total: true }), col('detail', 'Details'), col('status', 'Status', 'status')],
    filters: [f.date, f.project, { key: 'party', label: 'Sub contractor', type: 'select' }, f.status],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [{ label: 'Deductions', value: sum(rows, 'deduction'), format: 'money' }, { label: 'Net billed', value: sum(rows, 'amount'), format: 'money' }],
    charts: (rows) => [{ title: 'Deductions by sub contractor', kind: 'bars', format: 'money', items: groupSum(rows, 'party', 'deduction') }],
  },
  {
    id: 'subcon-item', group: 'subcon', title: 'Subcon Item Report',
    description: 'Each work order item: ordered, measured, billed and un-billed quantity.',
    tables: WO_T,
    build: (d) => (d.work_orders || []).flatMap((w) => Object.values(woSummary(w, d).prog).map((i) => ({
      wo_no: w.wo_no, date: w.date, note: w.note || '', project: nameOf(d.projectsById, w.project_id), party: nameOf(d.partiesById, w.vendor_id), item: i.name, unit: i.unit, rate: i.rate,
      qty: i.qty, measured: i.measured, billed: i.billed, unbilled: i.unbilled, value: i.qty * i.rate, unbilled_value: i.unbilled * i.rate, progress: i.qty ? (i.measured / i.qty) * 100 : 0,
    }))),
    columns: [col('wo_no', 'WO no.'), col('project', 'Project'), col('party', 'Sub contractor'), col('item', 'Item'), col('unit', 'Unit'), col('rate', 'Rate', 'money'), col('qty', 'Order qty', 'number'),
      col('measured', 'Measured', 'number'), col('billed', 'Billed', 'number'), col('unbilled', 'Un-billed', 'number'), col('progress', 'Progress', 'progress'),
      col('value', 'Order value', 'money', { total: true }), col('unbilled_value', 'Un-billed value', 'money', { total: true })],
    filters: [f.date, f.project, { key: 'party', label: 'Sub contractor', type: 'select' }, { key: 'item', label: 'Item', type: 'select' }],
    defaultSort: { key: 'unbilled_value', dir: 'desc' },
    cards: (rows) => [{ label: 'Order value', value: sum(rows, 'value'), format: 'money' }, { label: 'Measured, not billed', value: sum(rows, 'unbilled_value'), format: 'money', tone: 'negative' }],
    charts: (rows) => [{ title: 'Un-billed value by item', kind: 'bars', format: 'money', items: groupSum(rows, 'item', 'unbilled_value') }],
  },
];
// Pre-tax subtotal of bills (for "done, not billed" in money).
function bSub(bills) { return bills.reduce((a, t) => a + (t.subtotal || 0), 0); }

// ---------- GST ----------
function gstRows(d, types) {
  return d.transactions.filter((t) => types.includes(t.type) && (t.tax || 0) > 0).map((t) => {
    const p = d.partiesById[t.party_id] || {};
    const taxable = (t.subtotal || 0) - (t.discount || 0) + (t.additional_charges || 0);
    return { ...txnBase(t, d), gstin: p.gstin || 'Unregistered', taxable, rate: t.gst_pct || (taxable ? Math.round((t.tax / taxable) * 100) : 0), cgst: t.tax / 2, sgst: t.tax / 2, tax: t.tax, invoice: taxable + t.tax, month: t.date.slice(0, 7) };
  });
}
const gstCols = (who) => [col('date', 'Date', 'date'), col('txn_no', 'Invoice no.'), col('document_no', 'Party bill no.', 'text', { hidden: true }), col('party', who), col('gstin', 'GSTIN'), col('project', 'Project'),
  col('rate', 'GST %', 'number'), col('taxable', 'Taxable value', 'money', { total: true }), col('cgst', 'CGST', 'money', { total: true }), col('sgst', 'SGST', 'money', { total: true }),
  col('tax', 'Total GST', 'money', { total: true }), col('invoice', 'Invoice value', 'money', { total: true })];
const gstCards = (rows) => [{ label: 'Taxable value', value: sum(rows, 'taxable'), format: 'money', note: `${rows.length} invoices` }, { label: 'CGST', value: sum(rows, 'cgst'), format: 'money' },
  { label: 'SGST', value: sum(rows, 'sgst'), format: 'money' }, { label: 'Total GST', value: sum(rows, 'tax'), format: 'money' }];
const complianceReports = [
  { id: 'gstr-1', group: 'compliance', title: 'GSTR-1 (Sales GST)', description: 'Outward supplies: GST charged on your sales invoices, for filing GSTR-1.', tables: T,
    build: (d) => gstRows(d, SALES_TYPES), columns: gstCols('Client'), filters: [f.date, f.project, f.party, { key: 'rate', label: 'GST %', type: 'select' }, { key: 'month', label: 'Month', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' }, cards: gstCards, charts: (rows) => [{ title: 'GST by month', kind: 'columns', format: 'money', items: byMonth(rows, 'date', 'tax') }] },
  { id: 'gstr-2', group: 'compliance', title: 'GSTR-2 (Purchase GST)', description: 'Inward supplies: GST paid on purchase and sub-contractor bills (input tax credit).', tables: T,
    build: (d) => gstRows(d, EXPENSE_TYPES), columns: gstCols('Vendor'), filters: [f.date, f.project, f.party, f.type, { key: 'month', label: 'Month', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' }, cards: gstCards, charts: (rows) => [{ title: 'Input GST by vendor', kind: 'bars', format: 'money', items: groupSum(rows, 'party', 'tax') }] },
  { id: 'gst-summary', group: 'compliance', title: 'GST Payable Summary', description: 'Output GST on sales minus input GST on purchases, month by month.', tables: T,
    build: (d) => {
      const m = {};
      gstRows(d, SALES_TYPES).forEach((r) => ((m[r.month] = m[r.month] || { month: r.month, output: 0, input: 0 }).output += r.tax));
      gstRows(d, EXPENSE_TYPES).forEach((r) => ((m[r.month] = m[r.month] || { month: r.month, output: 0, input: 0 }).input += r.tax));
      return Object.values(m).map((x) => ({ ...x, date: x.month + '-01', payable: x.output - x.input }));
    },
    columns: [col('month', 'Month'), col('output', 'Output GST (sales)', 'money', { total: true }), col('input', 'Input GST (purchase)', 'money', { total: true }), col('payable', 'Net payable', 'money', { total: true, signed: true, invert: true })],
    filters: [SOURCE_DATE, SOURCE_PROJECT], defaultSort: { key: 'month', dir: 'desc' },
    entries: (d, rows) => {
      const months = new Set(rows.map((r) => r.month));
      return d.transactions.filter((t) => [...SALES_TYPES, ...EXPENSE_TYPES].includes(t.type) && (t.tax || 0) > 0 && months.has(t.date.slice(0, 7)));
    },
    cards: (rows) => [{ label: 'Output GST', value: sum(rows, 'output'), format: 'money' }, { label: 'Input credit', value: sum(rows, 'input'), format: 'money' }, { label: 'Net payable', value: sum(rows, 'payable'), format: 'money', signed: true }],
    charts: (rows) => [{ title: 'Output vs input GST', kind: 'pair', format: 'money', legend: ['Output', 'Input'], items: groupPair([...rows].sort((a, b) => (a.month < b.month ? -1 : 1)), 'month', 'output', 'input', 12) }] },
];

// ---------- Misc ----------
const miscReports = [
  {
    id: 'project-financial-summary', group: 'misc', title: 'Project Financial Summary',
    description: 'Per project: sales, expense, margin, money in and out, the cash balance (in − out), and what is still to receive or pay.',
    tables: T,
    build: (d) => d.projects.map((p) => {
      const t = d.transactions.filter((x) => x.project_id === p.id);
      const s = (types, k = 'amount') => t.filter((x) => types.includes(x.type)).reduce((a, x) => a + (x[k] || 0), 0);
      const sales = s(SALES_TYPES); const expense = s(EXPENSE_TYPES) - s(['Material Return']);
      return { project: p.name, status: p.status, budget: p.budget || 0, sales, expense, margin: sales - expense, margin_pct: sales ? ((sales - expense) / sales) * 100 : 0,
        money_in: s(['Payment In']), money_out: s(['Payment Out']), balance: s(['Payment In']) - s(['Payment Out']), to_receive: sales - s(SALES_TYPES, 'settled_amount'), to_pay: s(EXPENSE_TYPES) - s(EXPENSE_TYPES, 'settled_amount') };
    }),
    columns: [col('project', 'Project'), col('status', 'Status', 'status'), col('sales', 'Sales', 'money', { total: true }), col('expense', 'Expense', 'money', { total: true }),
      col('margin', 'Margin', 'money', { total: true, signed: true }), col('margin_pct', 'Margin %', 'percent'), col('money_in', 'Money in', 'money', { total: true }), col('money_out', 'Money out', 'money', { total: true }),
      col('balance', 'Cash balance', 'money', { total: true, signed: true }), col('to_receive', 'To receive', 'money', { total: true }), col('to_pay', 'To pay', 'money', { total: true })],
    filters: [SOURCE_DATE, f.project, f.status], defaultSort: { key: 'sales', dir: 'desc' },
    entries: (d, rows) => {
      const names = new Set(rows.map((r) => r.project));
      return d.transactions.filter((t) => t.project_id && names.has(nameOf(d.projectsById, t.project_id)));
    },
    cards: (rows) => [{ label: 'Sales', value: sum(rows, 'sales'), format: 'money' }, { label: 'Expense', value: sum(rows, 'expense'), format: 'money' },
      { label: 'Margin', value: sum(rows, 'margin'), format: 'money', signed: true }, { label: 'Cash balance', value: sum(rows, 'money_in') - sum(rows, 'money_out'), format: 'money', signed: true, note: 'Money in − money out' }],
    charts: (rows) => [{ title: 'Sales vs expense by project', kind: 'pair', format: 'money', legend: ['Sales', 'Expense'], items: groupPair(rows, 'project', 'sales', 'expense') }],
  },
  {
    id: 'monthly-pnl', group: 'misc', title: 'Monthly Profit & Loss',
    description: 'Sales minus expenses for each month, across all projects or one project.',
    tables: T,
    build: (d) => d.transactions.filter((t) => [...SALES_TYPES, ...EXPENSE_TYPES, 'Material Return'].includes(t.type)).map((t) => {
      const sign = SALES_TYPES.includes(t.type) ? 1 : t.type === 'Material Return' ? 1 : -1;
      const pre = (t.subtotal || t.amount) - (t.discount || 0) + (t.additional_charges || 0);
      return { ...txnBase(t, d), month: t.date.slice(0, 7), income: SALES_TYPES.includes(t.type) ? pre : 0, expense: sign < 0 ? pre : t.type === 'Material Return' ? -pre : 0, profit: sign * pre };
    }),
    columns: [col('month', 'Month'), col('date', 'Date', 'date', { hidden: true }), col('txn_no', 'No.'), col('txn_type', 'Type'), col('project', 'Project'), col('party', 'Party'),
      col('income', 'Income (before GST)', 'money', { total: true }), col('expense', 'Expense (before GST)', 'money', { total: true }), col('profit', 'Profit', 'money', { total: true, signed: true })],
    filters: [f.date, f.project, { key: 'month', label: 'Month', type: 'select' }, f.type],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [{ label: 'Income', value: sum(rows, 'income'), format: 'money' }, { label: 'Expense', value: sum(rows, 'expense'), format: 'money' },
      { label: 'Profit', value: sum(rows, 'profit'), format: 'money', signed: true }, { label: 'Profit %', value: sum(rows, 'income') ? (sum(rows, 'profit') / sum(rows, 'income')) * 100 : 0, format: 'percent' }],
    charts: (rows) => [{ title: 'Profit by month', kind: 'columns', format: 'money', items: byMonth(rows, 'date', 'profit') },
      { title: 'Income vs expense by month', kind: 'pair', format: 'money', legend: ['Income', 'Expense'], items: groupPair([...rows].sort((a, b) => (a.month < b.month ? -1 : 1)), 'month', 'income', 'expense', 12) }],
  },
  {
    id: 'approval-pending', group: 'misc', title: 'Approval Pending Report',
    description: 'Everything waiting for approval: payment requests, work orders and material requests.',
    tables: [...T, 'payment_requests', 'work_orders', 'material_requests'],
    build: (d) => [
      ...(d.payment_requests || []).filter((r) => r.status === 'Pending').map((r) => ({ date: r.date, kind: 'Payment request', no: r.req_no, project: nameOf(d.projectsById, r.project_id), party: nameOf(d.partiesById, r.party_id), detail: r.purpose, amount: r.amount })),
      ...(d.work_orders || []).filter((w) => w.status !== 'Approved').map((w) => ({ date: w.date, kind: 'Work order', no: w.wo_no, project: nameOf(d.projectsById, w.project_id), party: nameOf(d.partiesById, w.vendor_id), detail: w.title, amount: w.items.reduce((a, i) => a + i.qty * i.rate, 0) })),
      ...(d.material_requests || []).filter((m) => m.status === 'Pending').map((m) => ({ date: m.date, kind: 'Material request', no: m.mr_no, project: nameOf(d.projectsById, m.project_id), party: '—', detail: `${m.items.length} item(s)`, amount: null })),
    ].map((r) => ({ ...r, age: daysBetween(r.date, todayISO()) })),
    columns: [col('date', 'Date', 'date'), col('kind', 'What'), col('no', 'No.'), col('project', 'Project'), col('party', 'Party'), col('detail', 'Detail'), col('amount', 'Amount', 'money', { total: true }), col('age', 'Waiting (days)', 'number')],
    filters: [f.date, f.project, { key: 'kind', label: 'What', type: 'select' }],
    defaultSort: { key: 'age', dir: 'desc' },
    cards: (rows) => [{ label: 'Waiting', value: rows.length, format: 'number' }, { label: 'Amount waiting', value: sum(rows, 'amount'), format: 'money' }, { label: 'Older than 7 days', value: rows.filter((r) => r.age > 7).length, format: 'number', tone: 'negative' }],
    charts: (rows) => [{ title: 'Pending by type', kind: 'bars', format: 'number', items: groupSum(rows, 'kind', null) }],
  },
];

// ---------- Payroll ----------
const payrollReports = [
  {
    id: 'muster-roll', group: 'payroll', title: 'Staff Muster Roll',
    description: 'Per worker and project: days present, half days, absent and wages earned.',
    tables: [...T, 'attendance'],
    build: (d) => {
      const m = {};
      (d.attendance || []).forEach((a) => {
        const k = a.worker_id + '|' + a.project_id + '|' + a.date.slice(0, 7);
        const r = (m[k] = m[k] || { worker: nameOf(d.partiesById, a.worker_id), project: nameOf(d.projectsById, a.project_id), month: a.date.slice(0, 7), date: a.date.slice(0, 7) + '-01', present: 0, half: 0, absent: 0, hours: 0, wages: 0 });
        if (a.status === 'Present' || a.status === 'Paid Leave') r.present++; else if (a.status === 'Half Day') r.half++; else if (a.status !== 'Week Off') r.absent++;
        r.hours += a.hours || 0; r.wages += a.wage || 0;
      });
      return Object.values(m).map((r) => ({ ...r, days: r.present + r.half / 2 }));
    },
    columns: [col('month', 'Month'), col('worker', 'Worker'), col('project', 'Project'), col('present', 'Present', 'number', { total: true }), col('half', 'Half day', 'number', { total: true }),
      col('absent', 'Absent', 'number', { total: true }), col('days', 'Paid days', 'number', { total: true }), col('hours', 'Hours', 'number', { total: true }), col('wages', 'Wages', 'money', { total: true })],
    filters: [SOURCE_DATE, f.project, { key: 'worker', label: 'Worker', type: 'select' }, { key: 'month', label: 'Month', type: 'select' }],
    defaultSort: { key: 'month', dir: 'desc' },
    cards: (rows) => [{ label: 'Paid days', value: sum(rows, 'days'), format: 'number' }, { label: 'Wages earned', value: sum(rows, 'wages'), format: 'money' }, { label: 'Workers', value: new Set(rows.map((r) => r.worker)).size, format: 'number' }],
    charts: (rows) => [{ title: 'Wages by project', kind: 'bars', format: 'money', items: groupSum(rows, 'project', 'wages') }],
  },
  {
    id: 'labour-wages', group: 'payroll', title: 'Labour Wages & Advance',
    description: 'Wages earned from attendance against what was paid to each worker, project by project. Paid more = advance.',
    tables: [...T, 'attendance'],
    // One row per worker and project, so the report can be filtered to a project.
    build: (d) => d.parties.filter((p) => p.type === 'Worker').flatMap((p) => {
      const by = {};
      const at = (id) => (by[id || ''] = by[id || ''] || { earned: 0, paid: 0 });
      (d.attendance || []).filter((a) => a.worker_id === p.id).forEach((a) => (at(a.project_id).earned += a.wage || 0));
      d.transactions.filter((t) => t.party_id === p.id && isWagePayment(t)).forEach((t) => (at(t.project_id).paid += t.amount));
      if (!Object.keys(by).length && !d.scoped) at('');
      return Object.entries(by).map(([projectId, { earned, paid }]) => {
        const bal = paid - earned;
        return { worker: p.name, project: nameOf(d.projectsById, projectId), party_id: p.pid, phone: p.phone, earned, paid, advance: Math.max(0, bal), payable: Math.max(0, -bal), status: Math.abs(bal) <= 0.5 ? 'Settled' : bal > 0 ? 'Advance Paid' : 'To Pay' };
      });
    }),
    columns: [col('worker', 'Worker'), col('project', 'Project'), col('party_id', 'ID'), col('phone', 'Phone'), col('earned', 'Wages earned', 'money', { total: true }), col('paid', 'Paid', 'money', { total: true }),
      col('advance', 'Advance', 'money', { total: true }), col('payable', 'To pay', 'money', { total: true }), col('status', 'Status', 'status')],
    filters: [SOURCE_DATE, f.project, { key: 'worker', label: 'Worker', type: 'select' }, f.status],
    defaultSort: { key: 'payable', dir: 'desc' },
    entries: (d, rows) => {
      const keys = new Set(rows.map((r) => r.worker + '|' + r.project));
      return d.transactions.filter((t) => isWagePayment(t) && keys.has(nameOf(d.partiesById, t.party_id) + '|' + nameOf(d.projectsById, t.project_id)));
    },
    cards: (rows) => [{ label: 'Wages earned', value: sum(rows, 'earned'), format: 'money' }, { label: 'Paid', value: sum(rows, 'paid'), format: 'money' },
      { label: 'Advance with workers', value: sum(rows, 'advance'), format: 'money' }, { label: 'Wages to pay', value: sum(rows, 'payable'), format: 'money', tone: 'negative' }],
    charts: (rows) => [{ title: 'Earned vs paid', kind: 'pair', format: 'money', legend: ['Earned', 'Paid'], items: groupPair(rows, 'worker', 'earned', 'paid') }],
  },
];

// Money paid to a worker as wages or advance: not a payment against a bill.
const isWagePayment = (t) => ['Payment Out', 'Other Expense'].includes(t.type) && !(t.type === 'Payment Out' && t.bill_id);

export const extraReports = [...advanceReports, ...subconReports, ...complianceReports, ...miscReports, ...payrollReports];
