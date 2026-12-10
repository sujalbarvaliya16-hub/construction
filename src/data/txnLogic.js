// Saving and deleting transactions, with everything that has to move with them:
// BOQ billed quantity, bill settlement, and material stock for transfers.
import { db, createRow, updateRow, deleteRow } from './db.js';
import { txnType, billStatus } from './domain.js';
import { nextNumber } from './hooks.js';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Amount of one charge / deduction / retention line. Percent lines are a % of the item subtotal.
export const adjAmount = (a, subtotal) => r2(a.mode === 'Percent' ? (subtotal * (Number(a.value) || 0)) / 100 : Number(a.value) || 0);

// All the totals of a bill, from its lines and settings.
export function billTotals(lines, { gst = 0, discount = 0, round = false } = {}, adjustments = []) {
  const subtotal = r2(lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.rate) || 0), 0));
  const sumOf = (kind) => r2(adjustments.filter((a) => a.kind === kind).reduce((s, a) => s + adjAmount(a, subtotal), 0));
  const charges = sumOf('charge');
  const taxable = r2(subtotal - (Number(discount) || 0) + charges);
  const tax = r2((taxable * (Number(gst) || 0)) / 100);
  const total = r2(taxable + tax);
  const deduction = sumOf('deduction');
  const retention = sumOf('retention');
  const before = r2(total - deduction - retention);
  const round_off = round ? r2(Math.round(before) - before) : 0;
  return { subtotal, discount: Number(discount) || 0, charges, taxable, tax, total, deduction, retention, round_off, net: r2(before + round_off) };
}

// Which bill a payment settles: bill_id, or the older "Against INV-12" note.
export function billOfPayment(p, transactions) {
  if (p.bill_id) return transactions.find((t) => t.id === p.bill_id) || null;
  const m = /^Against (\S+)$/.exec(p.description || '');
  return m ? transactions.find((t) => t.txn_no === m[1] && t.category !== 'Payment') || null : null;
}
export const paymentsOfBill = (bill, transactions) => transactions.filter((t) => t.category === 'Payment' && billOfPayment(t, [bill]) === bill);

// Apply (sign = 1) or undo (sign = -1) the side effects of a saved transaction.
async function effects(txn, sign) {
  // Sales invoice lines linked to BOQ tasks move the task's billed quantity.
  if (txn.type === 'Sales Invoice') {
    for (const it of txn.items || []) {
      if (!it.task_id) continue;
      const t = await db.get('tasks', it.task_id);
      if (t) await updateRow('tasks', t.id, { billed_qty: r2(Math.max(0, (t.billed_qty || 0) + sign * (Number(it.qty) || 0))) });
    }
  }
  // Payment against a bill: mark the bill paid / partly paid.
  if (txn.category === 'Payment' && txn.bill_id) {
    const bill = await db.get('transactions', txn.bill_id);
    if (bill) {
      const settled = r2(Math.min(bill.amount, Math.max(0, (bill.settled_amount || 0) + sign * txn.amount)));
      await updateRow('transactions', bill.id, { settled_amount: settled, status: billStatus(bill.amount, settled) });
    }
  }
}

// Material transfer: stock goes out of one site (usage) and into another (receipt).
async function makeTransfer(txn, data) {
  const usageIds = [];
  for (const it of txn.items) {
    const u = await createRow('material_usage', { project_id: txn.project_id, task_id: null, material_id: it.material_id, date: txn.date, qty: it.qty, note: `Transfer ${txn.txn_no}` });
    usageIds.push(u.id);
  }
  const g = await createRow('material_receipts', {
    grn_no: nextNumber(data.material_receipts || [], 'grn_no', 'TR'), project_id: txn.to_project_id, vendor_id: null, po_id: null, date: txn.date, billed: true,
    items: txn.items.map((it) => ({ material_id: it.material_id, qty: it.qty, rate: it.rate })), note: `Transfer ${txn.txn_no}`,
  });
  await updateRow('transactions', txn.id, { transfer_refs: { usage: usageIds, receipt: g.id } });
}

// Create or update. `row` is the full transaction; `editing` is the old row when editing.
export async function saveTransaction(row, data, editing = null) {
  let saved;
  if (editing) {
    await effects(editing, -1);
    saved = await updateRow('transactions', editing.id, row);
  } else {
    saved = await createRow('transactions', {
      txn_no: nextNumber(data.transactions, 'txn_no', txnType(row.type).prefix), created_at: new Date().toISOString(),
      created_by: data.users[0]?.id || null, settled_amount: 0, ...row,
    });
    if (row.type === 'Material Transfer') await makeTransfer(saved, data);
  }
  await effects(saved, 1);
  return saved;
}

// Paid / received on the spot: record the payment too, linked to the bill.
// Sales bills get a Payment In, expense bills a Payment Out. `amount` defaults to the whole bill.
export async function payNow(bill, data, { payment_method, bank_account_id, pay_amount }) {
  const amount = r2(Math.min(bill.amount, Number(pay_amount) > 0 ? Number(pay_amount) : bill.amount));
  if (amount <= 0) return null;
  return saveTransaction({
    type: bill.category === 'Sales' ? 'Payment In' : 'Payment Out', category: 'Payment', date: bill.date, project_id: bill.project_id, party_id: bill.party_id, amount, subtotal: amount,
    payment_method, bank_account_id: bank_account_id || null, bill_id: bill.id, description: `Against ${bill.txn_no}`, items: [],
  }, { ...data, transactions: [...data.transactions, bill] });
}

export async function deleteTransaction(txn, data) {
  const legacyBill = !txn.bill_id && txn.category === 'Payment' ? billOfPayment(txn, data.transactions) : null;
  await effects(legacyBill ? { ...txn, bill_id: legacyBill.id } : txn, -1);
  if (txn.transfer_refs) {
    for (const id of txn.transfer_refs.usage || []) await deleteRow('material_usage', id, { log: false });
    if (txn.transfer_refs.receipt) await deleteRow('material_receipts', txn.transfer_refs.receipt, { log: false });
  }
  await deleteRow('transactions', txn.id);
}

// ---- Advances ----
// An advance is a payment not linked to any bill (money paid / received "on account").
// Sales bills are settled by Payment In advances, expense bills by Payment Out advances.
export const advanceTypeFor = (bill) => (bill.category === 'Sales' ? 'Payment In' : 'Payment Out');
export const isAdvance = (p, transactions) => ['Payment In', 'Payment Out'].includes(p.type) && !billOfPayment(p, transactions);
export function openAdvances(partyId, type, transactions) {
  return transactions.filter((t) => t.party_id === partyId && t.type === type && t.amount > 0.005 && isAdvance(t, transactions)).sort((a, b) => (a.date < b.date ? -1 : 1));
}
export function openBillsFor(advance, transactions) {
  const cat = advance.type === 'Payment In' ? 'Sales' : 'Expense';
  return transactions.filter((t) => t.party_id === advance.party_id && t.category === cat && t.amount - (t.settled_amount || 0) > 0.5).sort((a, b) => (a.date < b.date ? -1 : 1));
}

// Adjust an advance against a bill. When the advance is bigger than needed it is split:
// the part used becomes its own payment linked to the bill, the rest stays as advance.
export async function settleFromAdvance(bill, advance, data, amount = null) {
  const due = r2(bill.amount - (bill.settled_amount || 0));
  const use = r2(Math.min(amount ?? advance.amount, advance.amount, due));
  if (use <= 0) return null;
  if (use >= advance.amount - 0.005) {
    const linked = await updateRow('transactions', advance.id, { bill_id: bill.id, project_id: advance.project_id || bill.project_id || null, description: [advance.description, `Adjusted against ${bill.txn_no}`].filter(Boolean).join(' · ') });
    await effects(linked, 1);
    return linked;
  }
  await updateRow('transactions', advance.id, { amount: r2(advance.amount - use), subtotal: r2(advance.amount - use) });
  const { id, txn_no, ...rest } = advance;
  const part = await createRow('transactions', {
    ...rest, project_id: advance.project_id || bill.project_id || null, txn_no: nextNumber(data.transactions, 'txn_no', txnType(advance.type).prefix), amount: use, subtotal: use, bill_id: bill.id, split_from: advance.id,
    description: `Adjusted from advance ${txn_no} against ${bill.txn_no}`, created_at: new Date().toISOString(),
  });
  await effects(part, 1);
  return part;
}

// Take a payment off its bill again: it goes back to being an advance.
export async function unlinkPayment(p, data) {
  const bill = billOfPayment(p, data.transactions);
  if (!bill) return;
  await effects({ ...p, bill_id: bill.id }, -1);
  await updateRow('transactions', p.id, { bill_id: null, description: (p.description || '').replace(/^Against \S+$/, '') || null });
}

// Settle the oldest open bills from the party's advances, oldest advance first.
export async function autoSettle(partyId, data) {
  let txns = data.transactions;
  let count = 0;
  for (const type of ['Payment In', 'Payment Out']) {
    for (;;) {
      const adv = openAdvances(partyId, type, txns)[0];
      const bill = adv && openBillsFor(adv, txns)[0];
      if (!adv || !bill) break;
      await settleFromAdvance(bill, adv, { ...data, transactions: txns });
      txns = await db.list('transactions');
      count++;
    }
  }
  return count;
}

// Money already given to (or received from) this party "on account", for any project or for the
// company, that a new bill can use.
export function advanceFor(bill, transactions) {
  if (!bill?.party_id || !['Sales', 'Expense'].includes(bill.category)) return 0;
  return r2(openAdvances(bill.party_id, advanceTypeFor(bill), transactions).reduce((a, t) => a + t.amount, 0));
}

// A new bill is settled from the party's advances straight away, oldest advance first.
// The company balance does not change again: the money already went out (or came in) with the advance.
export async function settleNewBill(billId) {
  let used = 0;
  for (;;) {
    const txns = await db.list('transactions');
    const bill = txns.find((t) => t.id === billId);
    if (!bill || !bill.party_id || bill.amount - (bill.settled_amount || 0) <= 0.005) break;
    const adv = openAdvances(bill.party_id, advanceTypeFor(bill), txns)[0];
    if (!adv) break;
    const part = await settleFromAdvance(bill, adv, { transactions: txns });
    if (!part) break;
    used = r2(used + part.amount);
  }
  return used;
}
