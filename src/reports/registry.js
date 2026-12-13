import { salesReports } from './defs/sales.js';
import { paymentReports } from './defs/payments.js';
import { progressReports } from './defs/progress.js';
import { expenseReports } from './defs/expense.js';
import { partyReports } from './defs/parties.js';
import { materialReports } from './defs/materials.js';
import { extraReports } from './defs/extra.js';
import { attendanceReports } from './defs/attendance.js';

export const GROUPS = [
  { id: 'payments', title: 'Payments & Transactions', description: 'Money in, money out, bank and requests', icon: 'Wallet' },
  { id: 'parties', title: 'Party Balances', description: 'Who owes you and whom you owe', icon: 'Users' },
  { id: 'sales', title: 'Sales', description: 'Invoices, deductions and project sales', icon: 'TrendingUp' },
  { id: 'expense', title: 'Purchase & Expense', description: 'Bills, cost codes and budgets', icon: 'Receipt' },
  { id: 'progress', title: 'Progress & Tasks', description: 'Site work, labour, quality and delays', icon: 'ClipboardCheck' },
  { id: 'materials', title: 'Materials & Inventory', description: 'Requests, orders, stock and deliveries', icon: 'Package' },
  { id: 'subcon', title: 'Sub-contractor', description: 'Work orders, measurement book and deductions', icon: 'HardHat' },
  { id: 'payroll', title: 'Payroll & Labour', description: 'Muster roll, wages and labour advance', icon: 'UserCheck' },
  { id: 'compliance', title: 'GST & Compliance', description: 'GSTR-1, GSTR-2 and GST payable', icon: 'Landmark' },
  { id: 'misc', title: 'Business Summary', description: 'Project P&L, monthly profit and pending approvals', icon: 'BarChart3' },
];

// Every report shows the note written on its entries (transaction "Note", work order note, progress remarks).
// A report that already has a note column keeps it, shown and labelled "Note"; the others get a "Note" column at the end.
// That added column is left out of the table when none of the report's rows has a note (totals per party, stock…).
const NOTE_KEYS = ['description', 'note', 'remarks'];
function withNote(r) {
  const own = r.columns.find((c) => NOTE_KEYS.includes(c.key));
  if (own) return { ...r, columns: r.columns.map((c) => (c === own ? { ...c, hidden: false, autoNote: true, label: c.key === 'description' && c.label === 'Description' && r.group !== 'subcon' ? 'Note' : c.label } : c)) };
  return {
    ...r,
    build: (d) => r.build(d).map((x) => ({ ...x, note: x.note ?? x.description ?? x.remarks ?? '' })),
    columns: [...r.columns, { key: 'note', label: 'Note', type: 'text', autoNote: true }],
  };
}

export const REPORTS = [...paymentReports, ...partyReports, ...salesReports, ...expenseReports, ...progressReports, ...materialReports, ...extraReports, ...attendanceReports].map(withNote);

export const getReport = (id) => REPORTS.find((r) => r.id === id);
export const getGroup = (id) => GROUPS.find((g) => g.id === id);
