import { txnBase, SALES_TYPES, EXPENSE_TYPES, nameOf } from '../common.js';
import { sum, groupSum, groupPair, byMonth, daysBetween } from '../engine.js';
import { todayISO } from '../../utils/format.js';

const col = (key, label, type = 'text', o = {}) => ({ key, label, type, ...o });
const TXN_TABLES = ['transactions', 'projects', 'parties', 'users', 'cost_codes', 'bank_accounts'];

function paymentRows(d) {
  return d.transactions
    .filter((t) => t.type === 'Payment In' || t.type === 'Payment Out')
    .map((t) => ({
      ...txnBase(t, d),
      direction: t.type === 'Payment In' ? 'In' : 'Out',
      amount_in: t.type === 'Payment In' ? t.amount : 0,
      amount_out: t.type === 'Payment Out' ? t.amount : 0,
    }));
}

const payFilters = [
  { key: 'date', label: 'Date', type: 'date' },
  { key: 'project', label: 'Project', type: 'select' },
  { key: 'direction', label: 'In / Out', type: 'select' },
  { key: 'party', label: 'Party', type: 'select' },
  { key: 'payment_method', label: 'Method', type: 'select' },
  { key: 'account', label: 'Account', type: 'select' },
];

export const paymentReports = [
  {
    id: 'company-transactions',
    group: 'payments',
    featured: true,
    title: 'Company Transactions Report',
    description: 'Every entry across all projects: payments, sales, expenses and adjustments.',
    tables: TXN_TABLES,
    build: (d) =>
      d.transactions.map((t) => {
        const unpaid = Math.max(0, (t.amount || 0) - (t.settled_amount || 0));
        return {
          ...txnBase(t, d), amount: t.amount,
          to_pay: EXPENSE_TYPES.includes(t.type) ? unpaid : 0,
          to_receive: SALES_TYPES.includes(t.type) ? unpaid : 0,
        };
      }),
    columns: [
      col('date', 'Txn date', 'date'), col('txn_no', 'Txn no.'), col('txn_type', 'Type'), col('category', 'Category'),
      col('project', 'Project'), col('party', 'Party'), col('amount', 'Amount', 'money', { total: true }), col('status', 'Status', 'status'),
      col('cost_code', 'Cost code'), col('sub_cost_code', 'Sub cost code', 'text', { hidden: true }), col('description', 'Description'),
      col('payment_method', 'Method', 'text', { hidden: true }), col('created_date', 'Created on', 'date', { hidden: true }),
      col('created_by', 'Created by'),
    ],
    filters: [
      { key: 'date', label: 'Txn date', type: 'date', defaultPreset: 'last6m' },
      { key: 'project', label: 'Project', type: 'select' },
      { key: 'txn_type', label: 'Type', type: 'select' },
      { key: 'category', label: 'Category', type: 'select' },
      { key: 'party', label: 'Party', type: 'select' },
      { key: 'cost_code', label: 'Cost code', type: 'select' },
      { key: 'created_by', label: 'Created by', type: 'select' },
    ],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => {
      const of = (cat) => rows.filter((r) => r.category === cat);
      const n = (list) => `${list.length} entries`;
      const exp = of('Expense'), sales = of('Sales');
      const pin = rows.filter((r) => r.txn_type === 'Payment In'), pout = rows.filter((r) => r.txn_type === 'Payment Out');
      return [
        { label: 'Expense', value: sum(exp, 'amount'), format: 'money', tone: 'negative', note: n(exp) },
        { label: 'Sales', value: sum(sales, 'amount'), format: 'money', tone: 'positive', note: n(sales) },
        { label: 'Payment in', value: sum(pin, 'amount'), format: 'money', note: n(pin) },
        { label: 'Payment out', value: sum(pout, 'amount'), format: 'money', note: n(pout) },
        { label: 'To pay (unpaid bills)', value: sum(rows, 'to_pay'), format: 'money', note: `${rows.filter((r) => r.to_pay > 0).length} bills` },
        { label: 'To receive (unpaid invoices)', value: sum(rows, 'to_receive'), format: 'money', note: `${rows.filter((r) => r.to_receive > 0).length} invoices` },
      ];
    },
    charts: (rows) => [
      { title: 'Entries by type', kind: 'bars', format: 'number', items: groupSum(rows, 'txn_type') },
      { title: 'Expense by project', kind: 'bars', format: 'money', items: groupSum(rows.filter((r) => r.category === 'Expense'), 'project', 'amount') },
    ],
  },
  {
    id: 'company-payments',
    group: 'payments',
    title: 'Company Payments',
    description: 'All money received and paid, with method and account.',
    tables: TXN_TABLES,
    build: paymentRows,
    columns: [
      col('date', 'Date', 'date'), col('txn_no', 'Ref no.'), col('direction', 'In / Out', 'status'), col('project', 'Project'), col('party', 'Party'),
      col('payment_method', 'Method'), col('account', 'Account'), col('reference_no', 'Cheque / UTR', 'text', { hidden: true }),
      col('description', 'Note'), col('amount_in', 'Received', 'money', { total: true }), col('amount_out', 'Paid', 'money', { total: true }),
    ],
    filters: payFilters,
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Received', value: sum(rows, 'amount_in'), format: 'money', tone: 'positive' },
      { label: 'Paid', value: sum(rows, 'amount_out'), format: 'money', tone: 'negative' },
      { label: 'Net cash flow', value: sum(rows, 'amount_in') - sum(rows, 'amount_out'), format: 'money', signed: true },
      { label: 'Payments', value: rows.length, format: 'number' },
    ],
    charts: (rows) => [
      { title: 'In vs out by method', kind: 'pair', format: 'money', legend: ['Received', 'Paid'], items: groupPair(rows, 'payment_method', 'amount_in', 'amount_out') },
      { title: 'Net cash flow by month', kind: 'columns', format: 'money', signed: true, items: byMonth(rows, 'date', (r) => r.amount_in - r.amount_out) },
    ],
  },
  {
    id: 'bank-statement',
    group: 'payments',
    title: 'Bank Statement',
    description: 'Deposits and withdrawals per bank or cash account, with running balance.',
    tables: TXN_TABLES,
    build: (d) => {
      const rows = paymentRows(d).filter((r) => r.account).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      const bal = {};
      rows.forEach((r) => {
        bal[r.account] = (bal[r.account] || 0) + r.amount_in - r.amount_out;
        r.balance = bal[r.account];
      });
      return rows;
    },
    columns: [
      col('date', 'Date', 'date'), col('account', 'Account'), col('txn_no', 'Ref no.'), col('party', 'Party'), col('description', 'Narration'),
      col('amount_in', 'Deposit', 'money', { total: true }), col('amount_out', 'Withdrawal', 'money', { total: true }), col('balance', 'Balance', 'money'),
    ],
    filters: [payFilters[0], payFilters[5], payFilters[1], payFilters[3]],
    defaultSort: { key: 'date', dir: 'asc' },
    note: 'Pick one account to read the balance column as a running balance.',
    cards: (rows) => [
      { label: 'Deposits', value: sum(rows, 'amount_in'), format: 'money', tone: 'positive' },
      { label: 'Withdrawals', value: sum(rows, 'amount_out'), format: 'money', tone: 'negative' },
      { label: 'Net change', value: sum(rows, 'amount_in') - sum(rows, 'amount_out'), format: 'money', signed: true },
    ],
    charts: (rows) => [{ title: 'Deposits vs withdrawals by account', kind: 'pair', format: 'money', legend: ['Deposit', 'Withdrawal'], items: groupPair(rows, 'account', 'amount_in', 'amount_out') }],
  },
  {
    id: 'project-wise-payment-summary',
    group: 'payments',
    title: 'Project Wise Payment Summary',
    description: 'Money received and paid out for each project.',
    tables: TXN_TABLES,
    build: paymentRows,
    columns: [col('date', 'Date', 'date'), col('project', 'Project'), col('party', 'Party'), col('amount_in', 'Received', 'money'), col('amount_out', 'Paid', 'money')],
    filters: payFilters.slice(0, 2).concat(payFilters[4]),
    summary: {
      label: 'Project summary',
      group: (r) => r.project,
      fields: (g) => ({ project: g[0].project, payments: g.length, received: sum(g, 'amount_in'), paid: sum(g, 'amount_out'), net: sum(g, 'amount_in') - sum(g, 'amount_out') }),
      columns: [
        col('project', 'Project'), col('payments', 'Entries', 'number', { total: true }), col('received', 'Received', 'money', { total: true }),
        col('paid', 'Paid', 'money', { total: true }), col('net', 'Net cash', 'money', { total: true, signed: true }),
      ],
      defaultSort: { key: 'received', dir: 'desc' },
    },
    cards: (rows) => [
      { label: 'Received', value: sum(rows, 'amount_in'), format: 'money', tone: 'positive' },
      { label: 'Paid', value: sum(rows, 'amount_out'), format: 'money', tone: 'negative' },
      { label: 'Net cash', value: sum(rows, 'amount_in') - sum(rows, 'amount_out'), format: 'money', signed: true },
    ],
    charts: (rows) => [{ title: 'Received vs paid by project', kind: 'pair', format: 'money', legend: ['Received', 'Paid'], items: groupPair(rows, 'project', 'amount_in', 'amount_out') }],
  },
  {
    id: 'project-payment',
    group: 'payments',
    title: 'Project Payment Report',
    description: 'Collection status of each invoice, with how many days it has been due.',
    tables: TXN_TABLES,
    build: (d) => {
      const today = todayISO();
      return d.transactions
        .filter((t) => SALES_TYPES.includes(t.type))
        .map((t) => {
          const due = Math.max(0, t.amount - t.settled_amount);
          const days = due > 0 ? daysBetween(t.date, today) : 0;
          return {
            ...txnBase(t, d), amount: t.amount, received: t.settled_amount, due, days_due: due > 0 ? days : null,
            aging: due <= 0 ? 'Paid' : days <= 30 ? '0–30 days' : days <= 60 ? '31–60 days' : days <= 90 ? '61–90 days' : '90+ days',
          };
        });
    },
    columns: [
      col('date', 'Invoice date', 'date'), col('txn_no', 'Invoice no.'), col('project', 'Project'), col('party', 'Client'),
      col('amount', 'Invoice total', 'money', { total: true }), col('received', 'Received', 'money', { total: true }), col('due', 'Due', 'money', { total: true }),
      col('days_due', 'Days due', 'number'), col('aging', 'Age', 'status'),
    ],
    filters: [{ key: 'date', label: 'Invoice date', type: 'date' }, { key: 'project', label: 'Project', type: 'select' }, { key: 'party', label: 'Client', type: 'select' }, { key: 'aging', label: 'Age', type: 'select' }],
    defaultSort: { key: 'days_due', dir: 'desc' },
    // The invoices on screen and every payment received from the same client on the same project.
    entries: (d, rows) => {
      const keys = new Set(rows.map((r) => r.project + '|' + r.party));
      return d.transactions.filter((t) => [...SALES_TYPES, 'Payment In', 'Credit Note'].includes(t.type) && keys.has(nameOf(d.projectsById, t.project_id) + '|' + nameOf(d.partiesById, t.party_id)));
    },
    cards: (rows) => {
      const over = rows.filter((r) => r.days_due > 30);
      return [
        { label: 'Billed', value: sum(rows, 'amount'), format: 'money' },
        { label: 'Collected', value: sum(rows, 'received'), format: 'money', tone: 'positive' },
        { label: 'Due', value: sum(rows, 'due'), format: 'money', tone: 'negative' },
        { label: 'Due over 30 days', value: sum(over, 'due'), format: 'money', note: `${over.length} invoices` },
      ];
    },
    charts: (rows) => [
      { title: 'Amount due by age', kind: 'bars', format: 'money', keepOrder: true,
        items: ['0–30 days', '31–60 days', '61–90 days', '90+ days'].map((a) => ({ label: a, value: sum(rows.filter((r) => r.aging === a), 'due') })) },
      { title: 'Amount due by project', kind: 'bars', format: 'money', items: groupSum(rows, 'project', 'due') },
    ],
  },
  {
    id: 'payment-request',
    group: 'payments',
    title: 'Payment Request Report',
    description: 'Payment requests raised from site and where each one stands.',
    tables: ['payment_requests', 'projects', 'parties', 'users'],
    build: (d) =>
      d.payment_requests.map((p) => ({
        date: p.date, req_no: p.req_no, project: nameOf(d.projectsById, p.project_id), party: nameOf(d.partiesById, p.party_id),
        purpose: p.purpose, amount: p.amount, status: p.status, requested_by: nameOf(d.usersById, p.requested_by),
      })),
    columns: [
      col('date', 'Date', 'date'), col('req_no', 'Request no.'), col('project', 'Project'), col('party', 'Pay to'), col('purpose', 'Purpose'),
      col('amount', 'Amount', 'money', { total: true }), col('status', 'Status', 'status'), col('requested_by', 'Requested by'),
    ],
    filters: [{ key: 'date', label: 'Date', type: 'date' }, { key: 'project', label: 'Project', type: 'select' }, { key: 'status', label: 'Status', type: 'select' }, { key: 'requested_by', label: 'Requested by', type: 'select' }, { key: 'party', label: 'Pay to', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => {
      const s = (st) => rows.filter((r) => r.status === st);
      return [
        { label: 'Waiting for approval', value: sum(s('Pending'), 'amount'), format: 'money', note: `${s('Pending').length} requests`, tone: 'negative' },
        { label: 'Approved, not paid', value: sum(s('Approved'), 'amount'), format: 'money', note: `${s('Approved').length} requests` },
        { label: 'Paid', value: sum(s('Paid'), 'amount'), format: 'money', tone: 'positive', note: `${s('Paid').length} requests` },
        { label: 'Rejected', value: s('Rejected').length, format: 'number' },
      ];
    },
    charts: (rows) => [
      { title: 'Amount by status', kind: 'bars', format: 'money', items: groupSum(rows, 'status', 'amount') },
      { title: 'Amount by project', kind: 'bars', format: 'money', items: groupSum(rows, 'project', 'amount') },
    ],
  },
];
