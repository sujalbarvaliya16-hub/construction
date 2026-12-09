// Business rules shared by pages: transaction types, project money summary, stock.
import { SALES_TYPES, EXPENSE_TYPES } from '../reports/common.js';

// group = section in the "+ Transaction" menu. kind = which form fields it needs.
export const TXN_TYPES = [
  { type: 'Payment In', category: 'Payment', prefix: 'PI', group: 'Payment', party: ['Client', 'Investor'], kind: 'payment' },
  { type: 'Payment Out', category: 'Payment', prefix: 'CB', group: 'Payment', party: null, kind: 'payment' },
  { type: 'Debit Note', category: 'Adjustment', prefix: 'DN', group: 'Payment', party: null, kind: 'simple' },
  { type: 'Credit Note', category: 'Adjustment', prefix: 'CN', group: 'Payment', party: null, kind: 'simple' },
  { type: 'Party to Party Payment', category: 'Payment', prefix: 'PP', group: 'Payment', party: null, kind: 'p2p' },
  { type: 'Sales Invoice', category: 'Sales', prefix: 'INV', group: 'Sales', party: ['Client'], kind: 'bill' },
  { type: 'Material Sales', category: 'Sales', prefix: 'MS', group: 'Sales', party: ['Client'], kind: 'bill' },
  { type: 'Material Purchase', category: 'Expense', prefix: 'MP', group: 'Expense', party: ['Material Supplier'], kind: 'bill' },
  { type: 'Material Return', category: 'Adjustment', prefix: 'MR', group: 'Expense', party: ['Material Supplier'], kind: 'bill' },
  { type: 'Material Transfer', category: 'Transfer', prefix: 'MT', group: 'Expense', party: null, kind: 'transfer' },
  { type: 'Sub Con Bill', category: 'Expense', prefix: 'SC', group: 'Expense', party: ['Contractor', 'Labour Contractor'], kind: 'bill' },
  { type: 'Other Expense', category: 'Expense', prefix: 'OE', group: 'Expense', party: null, kind: 'expense', paidNow: true },
  { type: 'Equipment Expense', category: 'Expense', prefix: 'EQ', group: 'Expense', party: ['Equipment Supplier'], kind: 'expense', paidNow: true },
  { type: 'Journal Entry', category: 'Adjustment', prefix: 'JE', group: 'Adjustment', party: null, kind: 'journal' },
  { type: 'I Paid', category: 'My Account', prefix: 'IP', group: 'My Account', party: null, kind: 'mine' },
  { type: 'I Received', category: 'My Account', prefix: 'IR', group: 'My Account', party: null, kind: 'mine' },
];
export const TXN_GROUPS = ['Payment', 'Sales', 'Expense', 'Adjustment', 'My Account'];
export const TXN_CATEGORIES = ['Payment', 'Sales', 'Expense', 'Adjustment', 'Transfer', 'My Account'];
export const txnType = (t) => TXN_TYPES.find((x) => x.type === t);

export const PARTY_TYPES = ['Client', 'Staff', 'Investor', 'Worker', 'Labour Contractor', 'Material Supplier', 'Equipment Supplier', 'Other Vendor', 'Contractor'];
export const PARTY_TYPE_GROUPS = [
  { label: 'Party', types: ['Client', 'Staff', 'Investor', 'Worker'] },
  { label: 'Vendor', types: ['Labour Contractor', 'Material Supplier', 'Equipment Supplier', 'Other Vendor', 'Contractor'] },
];
// Clients/investors normally owe us; vendors and people we pay normally are owed by us.
const RECEIVE_SIDE = ['Client', 'Investor'];
// Balance > 0 means the party owes us (debit side).
export function partyStatus(type, balance) {
  if (Math.abs(balance) <= 0.5) return 'Settled';
  if (RECEIVE_SIDE.includes(type)) return balance > 0 ? 'To Receive' : 'Advance Received';
  return balance > 0 ? 'Advance Paid' : 'To Pay';
}
export const PARTY_STATUSES = ['To Receive', 'To Pay', 'Advance Paid', 'Advance Received', 'Settled'];
export const PROJECT_STATUSES = ['Ongoing', 'Completed', 'On Hold'];
export const TASK_STATUSES = ['Not Started', 'In Progress', 'Completed'];
export const PAY_METHODS = ['Cash', 'Bank Transfer', 'Cheque', 'UPI'];
export const UNITS = ['sqft', 'sqm', 'cum', 'cft', 'rmt', 'mtr', 'nos', 'pt', 'kg', 'bag', 'brass', 'box', 'roll', 'ltr', 'job'];

export const isOpenBill = (t) => (SALES_TYPES.includes(t.type) || EXPENSE_TYPES.includes(t.type)) && t.amount - (t.settled_amount || 0) > 0.5;
export const billStatus = (amount, settled) => (settled >= amount - 0.5 ? 'Paid' : settled > 0 ? 'Partly Paid' : 'Unpaid');

// Money position of one project (or all projects when projectId is null).
export function moneySummary(transactions, projectId = null) {
  const list = projectId ? transactions.filter((t) => t.project_id === projectId) : transactions;
  const s = (f, k = 'amount') => list.filter(f).reduce((a, t) => a + (Number(t[k]) || 0), 0);
  const sales = s((t) => SALES_TYPES.includes(t.type));
  const expense = s((t) => EXPENSE_TYPES.includes(t.type)) - s((t) => t.type === 'Material Return');
  const received = s((t) => t.type === 'Payment In');
  const paid = s((t) => t.type === 'Payment Out');
  const toReceive = list.filter((t) => SALES_TYPES.includes(t.type)).reduce((a, t) => a + Math.max(0, t.amount - (t.settled_amount || 0)), 0);
  const toPay = list.filter((t) => EXPENSE_TYPES.includes(t.type)).reduce((a, t) => a + Math.max(0, t.amount - (t.settled_amount || 0)), 0);
  return { sales, expense, received, paid, cash: received - paid, margin: sales - expense, toReceive, toPay, count: list.length };
}

// Weighted progress of a project's BOQ (by value).
export function projectProgress(tasks, projectId) {
  const list = tasks.filter((t) => t.project_id === projectId);
  const total = list.reduce((a, t) => a + t.boq_qty * t.rate, 0);
  const done = list.reduce((a, t) => a + Math.min(t.done_qty, t.boq_qty) * t.rate, 0);
  return total ? (done / total) * 100 : 0;
}

// Stock per material, optionally for one project.
export function stockByMaterial(d, projectId = null) {
  const m = {};
  const get = (id) => (m[id] = m[id] || { material_id: id, received: 0, used: 0, value: 0 });
  d.material_receipts.filter((g) => !projectId || g.project_id === projectId).forEach((g) =>
    g.items.forEach((i) => { const x = get(i.material_id); x.received += Number(i.qty); x.value += i.qty * i.rate; })
  );
  d.material_usage.filter((u) => !projectId || u.project_id === projectId).forEach((u) => (get(u.material_id).used += Number(u.qty)));
  return d.materials.map((mat) => {
    const x = m[mat.id] || { received: 0, used: 0, value: 0 };
    const rate = x.received ? x.value / x.received : 0;
    const stock = x.received - x.used;
    return { id: mat.id, material: mat.name, unit: mat.unit, category: mat.category, received: x.received, used: x.used, stock, rate, value: Math.max(0, stock) * rate,
      level: x.received === 0 ? 'No stock' : stock <= x.received * 0.1 ? 'Low' : 'OK' };
  });
}

export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

// Library lists (Library page). fields = which inputs the list needs.
export const LIBRARIES = [
  { kind: 'deduction', label: 'Deduction Library', noun: 'deduction', fields: ['name', 'mode', 'value'] },
  { kind: 'additional_charge', label: 'Additional Charges Library', noun: 'charge', fields: ['name', 'mode', 'value'] },
  { kind: 'material_category', label: 'Material Category Library', noun: 'category', fields: ['name'] },
  { kind: 'progress', label: 'Progress Library', noun: 'milestone', fields: ['name', 'value'] },
  { kind: 'rate', label: 'Rate Library', noun: 'item rate', fields: ['name', 'unit', 'rate', 'hsn'] },
  { kind: 'subcon_rate', label: 'Subcontractor Rate Library', noun: 'sub-con rate', fields: ['name', 'unit', 'rate'] },
  { kind: 'retention', label: 'Retention Library', noun: 'retention', fields: ['name', 'mode', 'value'] },
  { kind: 'workforce', label: 'Workforce Library', noun: 'labour type', fields: ['name', 'rate'] },
];

// Measurement book: which boxes count for each unit. Anything not listed uses all four.
const MB_DIMS = {
  nos: ['nos'], pt: ['nos'], job: ['nos'],
  rmt: ['nos', 'length'], mtr: ['nos', 'length'],
  sqft: ['nos', 'length', 'width'], sqm: ['nos', 'length', 'width'],
  cft: ['nos', 'length', 'width', 'height'], cum: ['nos', 'length', 'width', 'height'], brass: ['nos', 'length', 'width', 'height'],
};
export const mbDims = (unit) => MB_DIMS[unit] || ['nos', 'length', 'width', 'height'];
// 1 brass = 100 cft, so a brass item is measured in feet and divided by 100.
export const mbDivisor = (unit) => (unit === 'brass' ? 100 : 1);

// One measurement line: multiply the boxes that count for the unit (a blank box = 1).
// Deduct lines count negative.
export function mbQty(m, unit) {
  const dims = mbDims(unit);
  const f = (x) => (x === '' || x === null || x === undefined ? 1 : Number(x) || 0);
  const any = dims.some((k) => m[k] !== '' && m[k] !== null && m[k] !== undefined);
  const q = any ? dims.reduce((p, k) => p * f(m[k]), 1) / mbDivisor(unit) : 0;
  return Math.round((m.deduct ? -q : q) * 1000) / 1000;
}
export const mbTotal = (rows = [], unit) => Math.round(rows.reduce((a, m) => a + mbQty(m, unit), 0) * 1000) / 1000;

// Rupees in words, Indian system: "Rupees One Lakh Ninety Four Thousand ... Paise".
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function two(n) { return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''); }
function three(n) { return (n >= 100 ? ONES[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' : '') : '') + (n % 100 ? two(n % 100) : ''); }
export function amountInWords(amount) {
  const neg = amount < 0;
  amount = Math.abs(Math.round((Number(amount) || 0) * 100) / 100);
  let n = Math.floor(amount);
  const paise = Math.round((amount - n) * 100);
  const parts = [];
  const cr = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const th = Math.floor(n / 1e3); n %= 1e3;
  if (cr) parts.push((cr >= 100 ? three(cr) : two(cr)) + ' Crore');
  if (lakh) parts.push(two(lakh) + ' Lakh');
  if (th) parts.push(two(th) + ' Thousand');
  if (n) parts.push(three(n));
  let s = 'Rupees ' + (parts.join(' ') || 'Zero');
  if (paise) s += ' and ' + two(paise) + ' Paise';
  return (neg ? 'Minus ' : '') + s + ' Only';
}
