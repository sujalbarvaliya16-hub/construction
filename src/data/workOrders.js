// Sub-contractor work orders: what was ordered, measured (work done) and billed.

// Per item: ordered qty, measured qty (from the measurement book) and billed qty (from Sub Con Bills).
export function woProgress(wo, data, excludeTxnId = null) {
  const out = {};
  wo.items.forEach((it) => (out[it.id] = { ...it, measured: 0, billed: 0, unbilled: 0, measurements: [] }));
  (data.measurements || []).forEach((m) => {
    if (m.work_order_id === wo.id && out[m.wo_item_id]) {
      out[m.wo_item_id].measured += Number(m.qty) || 0;
      out[m.wo_item_id].measurements.push(m);
    }
  });
  (data.transactions || []).forEach((t) => {
    if (t.type !== 'Sub Con Bill' || t.work_order_id !== wo.id || t.id === excludeTxnId) return;
    (t.items || []).forEach((i) => out[i.wo_item_id] && (out[i.wo_item_id].billed += Number(i.qty) || 0));
  });
  Object.values(out).forEach((x) => {
    x.measured = Math.round(x.measured * 100) / 100;
    x.billed = Math.round(x.billed * 100) / 100;
    x.unbilled = Math.max(0, Math.round((x.measured - x.billed) * 100) / 100);
  });
  return out;
}

// Header numbers for one work order.
export function woSummary(wo, data) {
  const prog = woProgress(wo, data);
  const items = Object.values(prog);
  const value = items.reduce((a, i) => a + i.qty * i.rate, 0);
  const done = items.reduce((a, i) => a + Math.min(i.measured, i.qty) * i.rate, 0);
  const bills = (data.transactions || []).filter((t) => t.type === 'Sub Con Bill' && t.work_order_id === wo.id);
  const billed = bills.reduce((a, t) => a + t.amount, 0);
  const paid = bills.reduce((a, t) => a + (t.settled_amount || 0), 0);
  const retention = bills.reduce((a, t) => a + (t.retention || 0), 0);
  const deduction = bills.reduce((a, t) => a + (t.deduction || 0), 0);
  const ms = wo.milestones || [];
  return {
    prog, items, bills, value, done, billed, paid, due: billed - paid, retention, deduction,
    progress: value ? (done / value) * 100 : 0,
    milestonesDone: ms.filter((m) => m.done).length, milestones: ms.length,
  };
}
