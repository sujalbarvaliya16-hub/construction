import { materialMoves } from '../data/domain.js';
// Shared lookups and row builders used by several reports.

export const nameOf = (map, id, field = 'name') => (id && map?.[id] ? map[id][field] : null);

export const SALES_TYPES = ['Sales Invoice', 'Material Sales'];
export const EXPENSE_TYPES = ['Material Purchase', 'Sub Con Bill', 'Other Expense', 'Equipment Expense'];

// Common columns for transaction-based rows.
export function txnBase(t, d) {
  return {
    date: t.date,
    txn_no: t.txn_no,
    txn_type: t.type,
    category: t.category,
    project: nameOf(d.projectsById, t.project_id),
    party: nameOf(d.partiesById, t.party_id),
    party_type: nameOf(d.partiesById, t.party_id, 'type'),
    party_id: nameOf(d.partiesById, t.party_id, 'pid'),
    cost_code: nameOf(d.cost_codesById, t.cost_code_id),
    sub_cost_code: nameOf(d.cost_codesById, t.sub_cost_code_id),
    created_by: nameOf(d.usersById, t.created_by),
    created_date: t.created_at ? String(t.created_at).slice(0, 10) : null,
    description: t.description,
    document_no: t.document_no,
    reference_no: t.reference_no,
    payment_method: t.payment_method,
    account: nameOf(d.bank_accountsById, t.bank_account_id),
    status: t.status,
  };
}

// Ledger lines for each party. Debit = party owes us more (or we paid them).
// Credit = we owe the party more (or they paid us). Balance > 0 means "to receive".
const DEBIT_TYPES = ['Sales Invoice', 'Material Sales', 'Payment Out', 'Debit Note', 'Material Return'];
const CREDIT_TYPES = ['Payment In', 'Credit Note', ...EXPENSE_TYPES];

export function ledgerRows(d) {
  const lines = [];
  d.transactions.forEach((t) => {
    if (!t.party_id) return;
    const base = txnBase(t, d);
    // Two-party entries: one line for each side.
    if (t.type === 'Party to Party Payment' || t.type === 'Journal Entry') {
      if (!t.to_party_id) return;
      const other = { ...base, party: nameOf(d.partiesById, t.to_party_id), party_type: nameOf(d.partiesById, t.to_party_id, 'type'), party_id: nameOf(d.partiesById, t.to_party_id, 'pid') };
      // Party-to-party: payer is credited (like paying us), receiver is debited (like we paid them).
      // Journal: party_id is debited, to_party_id is credited.
      const p2p = t.type === 'Party to Party Payment';
      lines.push({ ...base, debit: p2p ? 0 : t.amount, credit: p2p ? t.amount : 0 });
      lines.push({ ...other, debit: p2p ? t.amount : 0, credit: p2p ? 0 : t.amount });
      return;
    }
    const isDebit = DEBIT_TYPES.includes(t.type);
    if (!isDebit && !CREDIT_TYPES.includes(t.type)) return;
    lines.push({ ...base, debit: isDebit ? t.amount : 0, credit: isDebit ? 0 : t.amount });
  });
  // Running balance per party, in date order.
  lines.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const run = {};
  lines.forEach((l) => {
    run[l.party] = (run[l.party] || 0) + l.debit - l.credit;
    l.balance = run[l.party];
  });
  return lines;
}

export function balanceStatus(b) {
  if (b > 0.5) return 'To receive';
  if (b < -0.5) return 'To pay';
  return 'Settled';
}

// Closing balances per party for a set of ledger lines.
export function partyBalances(lines) {
  const m = {};
  lines.forEach((l) => (m[l.party] = (m[l.party] || 0) + l.debit - l.credit));
  return m;
}

// Material movements: receipts in, usage out.
export function materialEvents(d) {
  return materialMoves(d).map((m) => ({ ...m, received: m.qty_in, used: m.qty_out, party: m.source }));
}
