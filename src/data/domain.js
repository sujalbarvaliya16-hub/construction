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
// Every movement of material in or out of a site, from all the places it is recorded:
//   GRN deliveries (and transfers in), Material Purchase bills, Material Return, Material Sales,
//   site usage (and transfers out). A bill made from a GRN is not counted again.
// Each move: { date, project_id, project, material_id, material, unit, category, movement, source, ref, qty_in, qty_out, rate, value }
const pName = (d, id) => (id && d.projectsById?.[id]?.name) || null;
const partyName = (d, id) => (id && d.partiesById?.[id]?.name) || null;
export function materialMoves(d, projectId = null) {
  const out = [];
  const txns = d.transactions || [];
  const txnByNo = Object.fromEntries(txns.map((t) => [t.txn_no, t]));
  const grnNos = new Set((d.material_receipts || []).map((g) => g.grn_no));
  const mat = (id, name, unit) => {
    const m = id && d.materialsById?.[id];
    return { material_id: id || null, material: m?.name || name || '—', unit: m?.unit || unit || '', category: m?.category || '' };
  };
  const push = (row) => { if (!projectId || row.project_id === projectId) out.push({ ...row, project: pName(d, row.project_id), value: (row.qty_in || row.qty_out) * (row.rate || 0) }); };

  (d.material_receipts || []).forEach((g) => {
    const tr = /^Transfer (\S+)/.exec(g.note || '');
    const from = tr && txnByNo[tr[1]];
    g.items.forEach((i) => push({
      date: g.date, project_id: g.project_id, ...mat(i.material_id), movement: tr ? 'Transfer in' : 'Received',
      source: tr ? `From ${pName(d, from?.project_id) || 'another site'}` : partyName(d, g.vendor_id) || 'Direct', ref: g.grn_no,
      qty_in: Number(i.qty) || 0, qty_out: 0, rate: Number(i.rate) || 0,
    }));
  });
  const SIGN = { 'Material Purchase': ['Purchased', 1], 'Material Return': ['Returned', -1], 'Material Sales': ['Sold', -1] };
  txns.forEach((t) => {
    const k = SIGN[t.type];
    if (!k || !t.project_id) return;
    if (t.type === 'Material Purchase') {
      const fromGrn = t.grn_id || (/^Bill for (\S+)/.exec(t.description || '') || [])[1];
      if (fromGrn && (t.grn_id || grnNos.has(fromGrn))) return; // already counted as the GRN delivery
    }
    (t.items || []).forEach((i) => {
      const q = Number(i.qty) || 0;
      if (!q || (!i.material_id && !i.name)) return;
      push({
        date: t.date, project_id: t.project_id, ...mat(i.material_id, i.name, i.unit), movement: k[0], source: partyName(d, t.party_id) || '—', ref: t.txn_no,
        qty_in: k[1] > 0 ? q : 0, qty_out: k[1] < 0 ? q : 0, rate: Number(i.rate) || 0,
      });
    });
  });
  // Average rate of what came in, to value what went out by usage.
  const avg = {};
  out.forEach((m) => { if (m.qty_in) { const a = (avg[m.material] = avg[m.material] || { q: 0, v: 0 }); a.q += m.qty_in; a.v += m.qty_in * m.rate; } });
  (d.material_usage || []).forEach((u) => {
    const tr = /^Transfer (\S+)/.exec(u.note || '');
    const to = tr && txnByNo[tr[1]];
    const m = mat(u.material_id);
    const a = avg[m.material];
    push({
      date: u.date, project_id: u.project_id, ...m, movement: tr ? 'Transfer out' : 'Used',
      source: tr ? `To ${pName(d, to?.to_project_id) || 'another site'}` : (u.task_id && d.tasksById?.[u.task_id]?.name) || 'Site use', ref: tr ? tr[1] : '',
      qty_in: 0, qty_out: Number(u.qty) || 0, rate: a && a.q ? a.v / a.q : 0,
    });
  });
  return out;
}

// Stock of each material on one site (or all sites): in, out, left, average rate and value.
export function stockByMaterial(d, projectId = null) {
  const m = {};
  materialMoves(d, projectId).forEach((x) => {
    const key = x.material_id || 'n:' + x.material.toLowerCase();
    const r = (m[key] = m[key] || { id: key, material: x.material, unit: x.unit, category: x.category, received: 0, used: 0, inValue: 0, sources: new Set() });
    r.received += x.qty_in; r.used += x.qty_out;
    if (x.qty_in) { r.inValue += x.qty_in * x.rate; if (x.movement !== 'Transfer in') r.sources.add(x.source); }
  });
  (d.materials || []).forEach((mat) => { m[mat.id] = m[mat.id] || { id: mat.id, material: mat.name, unit: mat.unit, category: mat.category, received: 0, used: 0, inValue: 0, sources: new Set() }; });
  return Object.values(m).map((x) => {
    const rate = x.received ? x.inValue / x.received : 0;
    const stock = x.received - x.used;
    return { id: x.id, material: x.material, unit: x.unit, category: x.category, received: x.received, used: x.used, stock, rate, value: Math.max(0, stock) * rate,
      in_value: x.inValue, sources: [...x.sources].join(', '), level: x.received === 0 ? 'No stock' : stock <= x.received * 0.1 ? 'Low' : 'OK' };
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
  { kind: 'workforce', label: 'Workforce Library', noun: 'labour type', fields: ['name', 'rate'] },
];

// Measurement book: Qty = Nos × Length × Width × Height, multiplying only the boxes that are filled
// (an empty box is skipped). So a floor is L × W, a wall is L × H, a beam is L × W × H.
export const MB_FIELDS = ['nos', 'length', 'width', 'height'];
// 1 brass = 100 cft, so a brass item is measured in feet and divided by 100.
export const mbDivisor = (unit) => (unit === 'brass' ? 100 : 1);
const filled = (x) => x !== '' && x !== null && x !== undefined;

export function mbQty(m, unit) {
  const used = MB_FIELDS.filter((k) => filled(m[k]));
  const q = used.length ? used.reduce((p, k) => p * (Number(m[k]) || 0), 1) / mbDivisor(unit) : 0;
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
