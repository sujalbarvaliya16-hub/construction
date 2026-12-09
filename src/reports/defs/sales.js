import { txnBase, SALES_TYPES, nameOf } from '../common.js';
import { sum, groupSum, byMonth, groupPair } from '../engine.js';

const col = (key, label, type = 'text', o = {}) => ({ key, label, type, ...o });

function salesRows(d) {
  return d.transactions
    .filter((t) => SALES_TYPES.includes(t.type))
    .map((t) => ({
      ...txnBase(t, d),
      subtotal: t.subtotal, tax: t.tax, deduction: t.deduction, retention: t.retention,
      amount: t.amount, received: t.settled_amount, outstanding: Math.max(0, t.amount - t.settled_amount),
    }));
}

const salesFilters = [
  { key: 'date', label: 'Invoice date', type: 'date' },
  { key: 'project', label: 'Project', type: 'select' },
  { key: 'party', label: 'Client', type: 'select' },
  { key: 'status', label: 'Payment status', type: 'select' },
  { key: 'txn_type', label: 'Type', type: 'select' },
  { key: 'created_by', label: 'Created by', type: 'select' },
];


export const salesReports = [
  {
    id: 'company-sales',
    group: 'sales',
    title: 'Company Sales Report',
    description: 'Every sales invoice with amount received and amount still due.',
    tables: ['transactions', 'projects', 'parties', 'users', 'cost_codes', 'bank_accounts'],
    build: salesRows,
    columns: [
      col('date', 'Date', 'date'), col('txn_no', 'Invoice no.'), col('txn_type', 'Type'), col('project', 'Project'), col('party', 'Client'),
      col('description', 'Description', 'text', { hidden: true }), col('subtotal', 'Subtotal', 'money', { total: true }),
      col('tax', 'GST', 'money', { total: true }), col('deduction', 'Deduction', 'money', { total: true, hidden: true }),
      col('retention', 'Retention', 'money', { total: true, hidden: true }), col('amount', 'Invoice total', 'money', { total: true }),
      col('received', 'Received', 'money', { total: true }), col('outstanding', 'Outstanding', 'money', { total: true }),
      col('status', 'Status', 'status'), col('created_by', 'Created by', 'text', { hidden: true }),
    ],
    filters: salesFilters,
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Total sales', value: sum(rows, 'amount'), format: 'money', note: `${rows.length} invoices` },
      { label: 'Received', value: sum(rows, 'received'), format: 'money', tone: 'positive' },
      { label: 'Outstanding', value: sum(rows, 'outstanding'), format: 'money', tone: 'negative', note: `${rows.filter((r) => r.outstanding > 0).length} invoices unpaid` },
      { label: 'GST billed', value: sum(rows, 'tax'), format: 'money' },
    ],
    charts: (rows) => [
      { title: 'Sales by month', kind: 'columns', format: 'money', items: byMonth(rows, 'date', 'amount') },
      { title: 'Sales by project', kind: 'bars', format: 'money', items: groupSum(rows, 'project', 'amount') },
    ],
  },
  {
    id: 'item-wise-sales',
    group: 'sales',
    title: 'Item Wise Sales Report',
    description: 'Each item billed on invoices, with quantity, rate and amount.',
    tables: ['transactions', 'projects', 'parties', 'users', 'cost_codes', 'bank_accounts'],
    build: (d) =>
      d.transactions
        .filter((t) => SALES_TYPES.includes(t.type))
        .flatMap((t) => (t.items || []).map((i) => ({ ...txnBase(t, d), item: i.name, qty: i.qty, unit: i.unit, rate: i.rate, amount: i.amount }))),
    columns: [
      col('date', 'Date', 'date'), col('txn_no', 'Invoice no.'), col('project', 'Project'), col('party', 'Client'), col('item', 'Item'),
      col('qty', 'Qty', 'number'), col('unit', 'Unit'), col('rate', 'Rate', 'money'), col('amount', 'Amount', 'money', { total: true }),
    ],
    filters: [salesFilters[0], salesFilters[1], { key: 'item', label: 'Item', type: 'select' }, salesFilters[2]],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Amount billed', value: sum(rows, 'amount'), format: 'money', note: `${rows.length} lines` },
      { label: 'Different items', value: new Set(rows.map((r) => r.item)).size, format: 'number' },
      { label: 'Invoices', value: new Set(rows.map((r) => r.txn_no)).size, format: 'number' },
    ],
    charts: (rows) => [{ title: 'Amount by item', kind: 'bars', format: 'money', items: groupSum(rows, 'item', 'amount', 10) }],
  },
  {
    id: 'sales-deduction-retention',
    group: 'sales',
    title: 'Sales Deduction / Retention Report',
    description: 'Money held back by clients on your invoices (retention and deductions).',
    tables: ['transactions', 'projects', 'parties', 'users', 'cost_codes', 'bank_accounts'],
    build: (d) => salesRows(d).filter((r) => r.retention > 0 || r.deduction > 0),
    columns: [
      col('date', 'Date', 'date'), col('txn_no', 'Invoice no.'), col('project', 'Project'), col('party', 'Client'),
      col('subtotal', 'Work value', 'money', { total: true }), col('deduction', 'Deduction', 'money', { total: true }),
      col('retention', 'Retention', 'money', { total: true }), col('amount', 'Net invoice', 'money', { total: true }),
    ],
    filters: salesFilters.slice(0, 3),
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Retention held', value: sum(rows, 'retention'), format: 'money', tone: 'negative' },
      { label: 'Deductions', value: sum(rows, 'deduction'), format: 'money' },
      { label: 'Invoices affected', value: rows.length, format: 'number' },
    ],
    charts: (rows) => [{ title: 'Retention by project', kind: 'bars', format: 'money', items: groupSum(rows, 'project', 'retention') }],
  },
  {
    id: 'project-wise-sales-summary',
    group: 'sales',
    title: 'Project Wise Sales Summary',
    description: 'Total billed, received and due for each project.',
    tables: ['transactions', 'projects', 'parties', 'users', 'cost_codes', 'bank_accounts'],
    build: salesRows,
    columns: [col('date', 'Date', 'date'), col('txn_no', 'Invoice no.'), col('project', 'Project'), col('amount', 'Amount', 'money', { total: true })],
    filters: salesFilters.slice(0, 3),
    summary: {
      label: 'Project summary',
      group: (r) => r.project,
      fields: (g) => ({
        project: g[0].project, client: g[0].party, invoices: g.length, billed: sum(g, 'amount'),
        received: sum(g, 'received'), outstanding: sum(g, 'outstanding'),
        collected: sum(g, 'amount') ? (sum(g, 'received') / sum(g, 'amount')) * 100 : 0,
      }),
      columns: [
        col('project', 'Project'), col('client', 'Client'), col('invoices', 'Invoices', 'number', { total: true }),
        col('billed', 'Billed', 'money', { total: true }), col('received', 'Received', 'money', { total: true }),
        col('outstanding', 'Outstanding', 'money', { total: true }), col('collected', 'Collected', 'percent'),
      ],
      defaultSort: { key: 'billed', dir: 'desc' },
    },
    cards: (rows) => [
      { label: 'Billed', value: sum(rows, 'amount'), format: 'money' },
      { label: 'Received', value: sum(rows, 'received'), format: 'money', tone: 'positive' },
      { label: 'Outstanding', value: sum(rows, 'outstanding'), format: 'money', tone: 'negative' },
      { label: 'Projects billed', value: new Set(rows.map((r) => r.project)).size, format: 'number' },
    ],
    charts: (rows) => [
      { title: 'Received vs outstanding', kind: 'pair', format: 'money', legend: ['Received', 'Outstanding'], items: groupPair(rows, 'project', 'received', 'outstanding') },
    ],
  },
];
