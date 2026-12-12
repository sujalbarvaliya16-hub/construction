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

// Company Expense Report, laid out like Onsite's: every bill and expense (a material return counts
// against it), with base, tax, discount, charges, total, deduction, retention, net, paid and unpaid.
const RETURN_TYPES = ['Material Return', 'Debit Note'];
const CLIENT_TYPES = ['Client', 'Investor'];
function companyExpenseRows(d) {
  const payments = {};
  d.transactions.forEach((t) => { if (t.type === 'Payment Out' && t.bill_id) payments[t.bill_id] = (payments[t.bill_id] || 0) + 1; });
  return d.transactions
    .filter((t) => EXPENSE_TYPES.includes(t.type) || t.type === 'Material Return' || (t.type === 'Debit Note' && !CLIENT_TYPES.includes(d.partiesById[t.party_id]?.type)))
    .map((t) => {
      const sign = RETURN_TYPES.includes(t.type) ? -1 : 1;
      const deduction = t.deduction || 0, retention = t.retention || 0, net = t.amount || 0;
      const paid = Math.min(net, t.settled_amount || 0);
      return {
        ...txnBase(t, d),
        txn_type: t.type === 'Sub Con Bill' ? 'Subcon Expense' : t.type,
        subtotal: sign * (t.subtotal ?? net), tax: sign * (t.tax || 0), discount: sign * (t.discount || 0), charges: sign * (t.additional_charges || 0),
        total: sign * (net + deduction + retention), deduction: sign * deduction, retention: sign * retention, amount: sign * net,
        paid: sign * paid, balance: sign * Math.max(0, net - paid),
        settled_by: paid > 0 ? (payments[t.id] ? 'Project Payment' : 'Paid at entry') : '—',
        pan: d.partiesById[t.party_id]?.pan || '',
        attachments: (t.attachments || t.files || []).length || '',
      };
    });
}
const EXP_TYPE_CARDS = ['Material Purchase', 'Subcon Expense', 'Other Expense', 'Equipment Expense', 'Material Return', 'Debit Note'];

export { companyExpenseRows, EXP_TYPE_CARDS };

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
    description: 'Every expense: material, sub-contractor, equipment and other, less material returns, with deductions, retention, paid and unpaid.',
    tables: TXN_TABLES,
    build: companyExpenseRows,
    columns: [
      col('date', 'Txn date', 'date'), col('txn_no', 'Txn no.'), col('attachments', 'Attachments', 'number', { hidden: true }), col('txn_type', 'Txn type'),
      col('project', 'Project name'), col('description', 'Description'), col('party', 'Party name'), col('status', 'Txn status', 'status'),
      col('subtotal', 'Base amount', 'money', { total: true }), col('tax', 'Tax amount', 'money', { total: true }), col('discount', 'Bill discount', 'money', { total: true }),
      col('charges', 'Additional charges', 'money', { total: true }), col('total', 'Total amount', 'money', { total: true }), col('deduction', 'Total deduction', 'money', { total: true }),
      col('retention', 'Total retention', 'money', { total: true }), col('amount', 'Net amount', 'money', { total: true }), col('paid', 'Paid amount', 'money', { total: true }),
      col('balance', 'Unpaid amount', 'money', { total: true }), col('settled_by', 'Settlement by'), col('payment_method', 'Payment mode'), col('cost_code', 'Cost code'),
      col('sub_cost_code', 'Sub cost code', 'text', { hidden: true }), col('reference_no', 'Reference no.'), col('created_by', 'Creator name'),
      col('created_date', 'Created date', 'date'), col('pan', 'Party PAN number', 'text', { hidden: true }),
    ],
    filters: expFilters,
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => {
      const n = `${rows.length} expenses`;
      const of = (type) => rows.filter((r) => r.txn_type === type);
      return [
        { label: 'Total amount', value: sum(rows, 'total'), format: 'money', note: n },
        { label: 'Total deduction', value: sum(rows, 'deduction'), format: 'money', note: n },
        { label: 'Total retention', value: sum(rows, 'retention'), format: 'money', note: n },
        { label: 'Net amount', value: sum(rows, 'amount'), format: 'money', note: n },
        { label: 'Paid', value: sum(rows, 'paid'), format: 'money', tone: 'positive' },
        { label: 'Unpaid', value: sum(rows, 'balance'), format: 'money', tone: 'negative', note: `${rows.filter((r) => r.balance > 0).length} expenses` },
        ...EXP_TYPE_CARDS.map((type) => ({ label: type, value: Math.abs(sum(of(type), 'total')), format: 'money', note: `${of(type).length} expenses` })),
      ];
    },
    charts: (rows) => [
      { title: 'Trend · monthly total amount', kind: 'columns', format: 'money', items: byMonth(rows, 'date', 'total') },
      { title: 'By project', kind: 'bars', format: 'money', items: groupSum(rows, 'project', 'total') },
      { title: 'By cost code', kind: 'bars', format: 'money', items: groupSum(rows.map((r) => ({ ...r, cost_code: r.cost_code || 'Unassigned' })), 'cost_code', 'total') },
      { title: 'By expense type', kind: 'bars', format: 'money', items: groupSum(rows, 'txn_type', 'total') },
    ],
  },
  {
    id: 'cost-code-expense',
    group: 'expense',
    title: 'Cost Code Expense Analysis',
    description: 'Where the money is going, grouped by cost code.',
    tables: TXN_TABLES,
    build: (d) => expenseRows(d).map((r) => ({ ...r, cost_code: r.cost_code || 'No cost code' })),
    columns: [col('date', 'Date', 'date'), col('txn_no', 'Bill no.'), col('party', 'Party name'), col('txn_type', 'Expense type'), col('cost_code', 'Cost code'), col('sub_cost_code', 'Sub cost code'), col('amount', 'Amount', 'money', { total: true })],
    filters: expFilters.slice(0, 5),
    summary: {
      label: 'Cost code summary',
      group: (r) => r.cost_code,
      fields: (g, all) => ({ cost_code: g[0].cost_code, party: [...new Set(g.map((r) => r.party).filter(Boolean))].join(', ') || '—', txn_type: [...new Set(g.map((r) => r.txn_type).filter(Boolean))].join(', ') || '—', bills: g.length, amount: sum(g, 'amount'), paid: sum(g, 'paid'), share: (sum(g, 'amount') / (sum(all, 'amount') || 1)) * 100 }),
      columns: [
        col('cost_code', 'Cost code'), col('party', 'Party name'), col('txn_type', 'Expense type'), col('bills', 'Bills', 'number', { total: true }), col('amount', 'Amount', 'money', { total: true }),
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
    columns: [col('date', 'Date', 'date'), col('project', 'Project'), col('party', 'Party name'), col('txn_type', 'Expense type'), col('amount', 'Amount', 'money', { total: true })],
    filters: expFilters.slice(0, 4),
    summary: {
      label: 'Project summary',
      group: (r) => r.project,
      fields: (g) => {
        const t = (type) => sum(g.filter((r) => r.txn_type === type), 'amount');
        const total = sum(g, 'amount');
        return {
          project: g[0].project,
          party: [...new Set(g.map((r) => r.party).filter(Boolean))].join(', ') || '—',
          material: t('Material Purchase'), subcon: t('Sub Con Bill'), equipment: t('Equipment Expense'), other: t('Other Expense'),
          total, budget: g[0].budget, used: g[0].budget ? (total / g[0].budget) * 100 : 0,
        };
      },
      columns: [
        col('project', 'Project'), col('party', 'Party name'), col('material', 'Material', 'money', { total: true }), col('subcon', 'Sub-contractor', 'money', { total: true }),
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
    title: 'All Expense Deduction Report',
    description: 'Deductions made on vendor and sub-contractor bills.',
    tables: TXN_TABLES,
    build: (d) => expenseRows(d).filter((r) => r.deduction > 0),
    columns: [
      col('date', 'Date', 'date'), col('txn_no', 'Bill no.'), col('project', 'Project'), col('party', 'Vendor'), col('txn_type', 'Expense type'), col('subtotal', 'Work value', 'money', { total: true }),
      col('deduction', 'Deduction', 'money', { total: true }), col('amount', 'Net bill', 'money', { total: true }),
    ],
    filters: [expFilters[0], expFilters[1], expFilters[3]],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Deductions', value: sum(rows, 'deduction'), format: 'money' },
      { label: 'Bills', value: rows.length, format: 'number' },
    ],
    charts: (rows) => [{ title: 'Deductions by vendor', kind: 'bars', format: 'money', items: groupSum(rows, 'party', 'deduction') }],
  },
];

