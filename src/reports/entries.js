// "All entries" view for reports whose rows add entries together (one row per project, invoice,
// month or worker): the transactions behind the rows on screen, one line each.
import { txnBase } from './common.js';

const col = (key, label, type = 'text', o = {}) => ({ key, label, type, ...o });

export const ENTRY_COLUMNS = [
  col('date', 'Date', 'date'), col('txn_no', 'No.'), col('txn_type', 'Type'), col('project', 'Project'), col('party', 'Party name'), col('party_type', 'Party type'),
  col('amount', 'Amount', 'money'), col('money_in', 'Money in', 'money', { total: true }), col('money_out', 'Money out', 'money', { total: true }),
  col('payment_method', 'Mode', 'text', { hidden: true }), col('status', 'Status', 'status'), col('note', 'Note'),
];

export function entryRows(d, txns) {
  return txns.map((t) => ({
    ...txnBase(t, d),
    amount: t.amount,
    role: d.partiesById[t.party_id]?.designation || '',
    wage: t.wage || 0,
    paid: t.paid || 0,
    money_in: t.type === 'Payment In' ? t.amount : 0,
    money_out: t.type === 'Payment Out' ? t.amount : 0,
    note: t.description || '',
  }));
}
