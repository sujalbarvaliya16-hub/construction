import { salesReports } from './defs/sales.js';
import { paymentReports } from './defs/payments.js';
import { progressReports } from './defs/progress.js';
import { expenseReports } from './defs/expense.js';
import { partyReports } from './defs/parties.js';
import { materialReports } from './defs/materials.js';
import { extraReports } from './defs/extra.js';

export const GROUPS = [
  { id: 'payments', title: 'Payments & Transactions', description: 'Money in, money out, bank and requests', icon: 'Wallet' },
  { id: 'parties', title: 'Party Balances', description: 'Who owes you and whom you owe', icon: 'Users' },
  { id: 'sales', title: 'Sales', description: 'Invoices, retention and project sales', icon: 'TrendingUp' },
  { id: 'expense', title: 'Purchase & Expense', description: 'Bills, cost codes and budgets', icon: 'Receipt' },
  { id: 'progress', title: 'Progress & Tasks', description: 'Site work, labour, quality and delays', icon: 'ClipboardCheck' },
  { id: 'materials', title: 'Materials & Inventory', description: 'Requests, orders, stock and deliveries', icon: 'Package' },
  { id: 'subcon', title: 'Sub-contractor', description: 'Work orders, measurement book, deductions and retention', icon: 'HardHat' },
  { id: 'payroll', title: 'Payroll & Labour', description: 'Muster roll, wages and labour advance', icon: 'UserCheck' },
  { id: 'compliance', title: 'GST & Compliance', description: 'GSTR-1, GSTR-2 and GST payable', icon: 'Landmark' },
  { id: 'misc', title: 'Business Summary', description: 'Project P&L, monthly profit and pending approvals', icon: 'BarChart3' },
];

export const REPORTS = [...paymentReports, ...partyReports, ...salesReports, ...expenseReports, ...progressReports, ...materialReports, ...extraReports];

export const getReport = (id) => REPORTS.find((r) => r.id === id);
export const getGroup = (id) => GROUPS.find((g) => g.id === id);
