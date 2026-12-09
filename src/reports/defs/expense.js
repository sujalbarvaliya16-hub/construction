import { txnBase, EXPENSE_TYPES } from '../common.js';
import { sum, groupSum, byMonth } from '../engine.js';

const col = (key, label, type = 'text', o = {}) => ({ key, label, type, ...o });
const TXN_TABLES = ['transactions', 'projects', 'parties', 'users', 'cost_codes', 'bank_accounts'];

function expenseRows(d) {
  return d.transactions
    .filter((t) => EXPENSE_TYPES.includes(t.type))
    .map((t) => ({
      ...txnBase(t, d), subtotal: t.subtotal, tax: t.tax, deduction: t.deduction, retention: t.retention,
      amount: t.amount, paid: t.settled_amount, balance: Math.max(0, t.amount - t.settled_amount),
    }));
}

const expFilters = [
  { key: 'date', label: 'Bill date', type: 'date' },
  { key: 'project', label: 'Project', type: 'select' },
  { key: 'txn_type', label: 'Expense type', type: 'select' },
  { key: 'party', label: 'Vendor', type: 'select' },
  { key: 'cost_code', label: 'Cost code', type: 'select' },
  { key: 'status', label: 'Payment status', type: 'select' },
  { key: 'created_by', label: 'Created by', type: 'select' },
];

export const expenseReports = [
  {
    id: 'company-expense',
    group: 'expense',
    title: 'Company Expense Report',
    description: 'All bills: material, sub-contractor, equipment and other expenses.',
    tables: TXN_TABLES,
    build: expenseRows,
    columns: [
      col('date', 'Date', 'date'), col('txn_no', 'Bill no.'), col('txn_type', 'Type'), col('project', 'Project'), col('party', 'Vendor'),
      col('cost_code', 'Cost code'), col('description', 'Description'), col('subtotal', 'Subtotal', 'money', { total: true, hidden: true }),
      col('tax', 'GST', 'money', { total: true, hidden: true }), col('amount', 'Bill total', 'money', { total: true }),
      col('paid', 'Paid', 'money', { total: true }), col('balance', 'Unpaid', 'money', { total: true }), col('status', 'Status', 'status'),
      col('created_by', 'Created by', 'text', { hidden: true }),
    ],
    filters: expFilters,
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Total expense', value: sum(rows, 'amount'), format: 'money', note: `${rows.length} bills` },
      { label: 'Paid', value: sum(rows, 'paid'), format: 'money', tone: 'positive' },
      { label: 'Unpaid', value: sum(rows, 'balance'), format: 'money', tone: 'negative', note: `${rows.filter((r) => r.balance > 0).length} bills` },
      { label: 'GST paid', value: sum(rows, 'tax'), format: 'money' },
    ],
    charts: (rows) => [
      { title: 'Expense by type', kind: 'bars', format: 'money', items: groupSum(rows, 'txn_type', 'amount') },
      { title: 'Expense by month', kind: 'columns', format: 'money', items: byMonth(rows, 'date', 'amount') },
    ],
  },
  {
    id: 'cost-code-expense',
    group: 'expense',
    title: 'Cost Code Expense Analysis',
    description: 'Where the money is going, grouped by cost code.',
    tables: TXN_TABLES,
    build: (d) => expenseRows(d).map((r) => ({ ...r, cost_code: r.cost_code || 'No cost code' })),
    columns: [col('date', 'Date', 'date'), col('txn_no', 'Bill no.'), col('cost_code', 'Cost code'), col('sub_cost_code', 'Sub cost code'), col('amount', 'Amount', 'money', { total: true })],
    filters: expFilters.slice(0, 5),
    summary: {
      label: 'Cost code summary',
      group: (r) => r.cost_code,
      fields: (g, all) => ({ cost_code: g[0].cost_code, bills: g.length, amount: sum(g, 'amount'), paid: sum(g, 'paid'), share: (sum(g, 'amount') / (sum(all, 'amount') || 1)) * 100 }),
      columns: [
        col('cost_code', 'Cost code'), col('bills', 'Bills', 'number', { total: true }), col('amount', 'Amount', 'money', { total: true }),
        col('paid', 'Paid', 'money', { total: true }), col('share', 'Share of spend', 'progress'),
      ],
      defaultSort: { key: 'amount', dir: 'desc' },
    },
    cards: (rows) => {
      const top = groupSum(rows, 'cost_code', 'amount', 1)[0];
      return [
        { label: 'Total expense', value: sum(rows, 'amount'), format: 'money' },
        { label: 'Cost codes used', value: new Set(rows.map((r) => r.cost_code)).size, format: 'number' },
        { label: 'Biggest cost code', value: top ? top.value : 0, format: 'money', note: top ? top.label : '' },
      ];
    },
    charts: (rows) => [{ title: 'Expense by cost code', kind: 'bars', format: 'money', items: groupSum(rows, 'cost_code', 'amount', 10) }],
  },
  {
    id: 'project-wise-expense-summary',
    group: 'expense',
    title: 'Project Wise Expense Summary',
    description: 'Expense for each project by type, against its budget.',
    tables: TXN_TABLES,
    build: (d) => expenseRows(d).map((r) => ({ ...r, budget: d.projects.find((p) => p.name === r.project)?.budget || 0 })),
    columns: [col('date', 'Date', 'date'), col('project', 'Project'), col('txn_type', 'Type'), col('amount', 'Amount', 'money', { total: true })],
    filters: expFilters.slice(0, 4),
    summary: {
      label: 'Project summary',
      group: (r) => r.project,
      fields: (g) => {
        const t = (type) => sum(g.filter((r) => r.txn_type === type), 'amount');
        const total = sum(g, 'amount');
        return {
          project: g[0].project, material: t('Material Purchase'), subcon: t('Sub Con Bill'), equipment: t('Equipment Expense'), other: t('Other Expense'),
          total, budget: g[0].budget, used: g[0].budget ? (total / g[0].budget) * 100 : 0,
        };
      },
      columns: [
        col('project', 'Project'), col('material', 'Material', 'money', { total: true }), col('subcon', 'Sub-contractor', 'money', { total: true }),
        col('equipment', 'Equipment', 'money', { total: true }), col('other', 'Other', 'money', { total: true }), col('total', 'Total', 'money', { total: true }),
        col('budget', 'Budget', 'money'), col('used', 'Budget used', 'progress'),
      ],
      defaultSort: { key: 'total', dir: 'desc' },
    },
    cards: (rows) => [
      { label: 'Total expense', value: sum(rows, 'amount'), format: 'money' },
      { label: 'Material', value: sum(rows.filter((r) => r.txn_type === 'Material Purchase'), 'amount'), format: 'money' },
      { label: 'Sub-contractor', value: sum(rows.filter((r) => r.txn_type === 'Sub Con Bill'), 'amount'), format: 'money' },
      { label: 'Other & equipment', value: sum(rows.filter((r) => ['Other Expense', 'Equipment Expense'].includes(r.txn_type)), 'amount'), format: 'money' },
    ],
    charts: (rows) => [{ title: 'Expense by project', kind: 'bars', format: 'money', items: groupSum(rows, 'project', 'amount') }],
  },
  {
    id: 'expense-deduction-retention',
    group: 'expense',
    title: 'All Expense Deduction / Retention Report',
    description: 'Money you are holding back from vendors and sub-contractors.',
    tables: TXN_TABLES,
    build: (d) => expenseRows(d).filter((r) => r.deduction > 0 || r.retention > 0),
    columns: [
      col('date', 'Date', 'date'), col('txn_no', 'Bill no.'), col('project', 'Project'), col('party', 'Vendor'), col('subtotal', 'Work value', 'money', { total: true }),
      col('deduction', 'Deduction', 'money', { total: true }), col('retention', 'Retention', 'money', { total: true }), col('amount', 'Net bill', 'money', { total: true }),
    ],
    filters: [expFilters[0], expFilters[1], expFilters[3]],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Retention held', value: sum(rows, 'retention'), format: 'money' },
      { label: 'Deductions', value: sum(rows, 'deduction'), format: 'money' },
      { label: 'Bills', value: rows.length, format: 'number' },
    ],
    charts: (rows) => [{ title: 'Retention held by vendor', kind: 'bars', format: 'money', items: groupSum(rows, 'party', 'retention') }],
  },
];

