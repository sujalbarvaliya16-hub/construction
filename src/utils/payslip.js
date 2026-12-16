// Worker pay slip: one A4 page per worker and month, downloaded as a PDF.
import { money, date, todayISO } from './format.js';
import { downloadPDF, pdfName } from './pdf.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const h = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CODE = { Present: 'P', 'Half Day': 'H', Absent: 'A', 'Paid Leave': 'PL', 'Week Off': 'WO' };
const monthName = (ym) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
const isWagePayment = (t) => ['Payment Out', 'Other Expense'].includes(t.type) && !(t.type === 'Payment Out' && t.bill_id);

// What goes on one slip. `data` is the report's data, so its Date / Project filters already apply.
export function slipData(data, workerId, month) {
  const worker = data.parties.find((p) => p.id === workerId) || {};
  const marks = (data.attendance || []).filter((a) => a.worker_id === workerId && a.date.startsWith(month));
  const payments = data.transactions.filter((t) => t.party_id === workerId && t.date.startsWith(month) && isWagePayment(t)).sort((a, b) => a.date.localeCompare(b.date));
  const count = (s) => marks.filter((a) => a.status === s).length;
  const gross = marks.reduce((s, a) => s + (a.wage || 0), 0);
  const paid = payments.reduce((s, t) => s + t.amount, 0);
  const projects = [...new Set(marks.map((a) => data.projects.find((p) => p.id === a.project_id)?.name).filter(Boolean))];
  return {
    worker, month, marks, payments, projects, gross, paid, net: gross - paid,
    days: { present: count('Present'), half: count('Half Day'), absent: count('Absent'), leave: count('Paid Leave'), off: count('Week Off'), paid: count('Present') + count('Paid Leave') + count('Half Day') / 2 },
  };
}

// The month as a calendar: each day's mark and wage.
function calendar({ month, marks }) {
  const [y, m] = month.split('-').map(Number);
  const cells = Array(new Date(y, m - 1, 1).getDay()).fill('<td></td>');
  const count = new Date(y, m, 0).getDate();
  for (let day = 1; day <= count; day += 1) {
    const list = marks.filter((a) => Number(a.date.slice(8, 10)) === day);
    const code = list.map((a) => CODE[a.status] || a.status).join('+');
    const wage = list.reduce((s, a) => s + (a.wage || 0), 0);
    cells.push(`<td><span class="dn">${day}</span><b class="${list[0]?.status === 'Absent' ? 'ab' : ''}">${h(code) || '&nbsp;'}</b><small>${wage ? h(money(wage)) : '&nbsp;'}</small></td>`);
  }
  while (cells.length % 7) cells.push('<td></td>');
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(`<tr>${cells.slice(i, i + 7).join('')}</tr>`);
  return `<table class="cal"><thead><tr>${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<th>${d}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

function slip(company, s, index) {
  const w = s.worker;
  const info = (label, value) => `<div><span>${label}</span><b>${h(value === 0 ? 0 : value || '—')}</b></div>`;
  const d = s.days;
  return `<div class="slip${index ? ' pdf-break' : ''}">
    <div class="top">${company.logo ? `<img src="${company.logo}" alt="">` : ''}
      <div class="co"><h1>${h(company.name || '')}</h1><div>${h([company.address, company.phone && `Ph. ${company.phone}`].filter(Boolean).join(' · '))}</div></div>
      <div class="title"><h2>PAY SLIP</h2><div>પગાર સ્લીપ</div><b>${monthName(s.month)}</b></div>
    </div>
    <div class="info">
      ${info('Name / નામ', w.name)}${info('ID', w.pid)}${info('Role / કામ', w.designation)}
      ${info('Phone', w.phone)}${info('Rate', w.salary_amount ? `${money(Number(w.salary_amount))} / ${w.salary_type === 'Monthly' ? 'month' : 'day'}` : '')}${info('Project', s.projects.join(', '))}
    </div>
    <h3>Attendance / હાજરી</h3>
    ${calendar(s)}
    <div class="key">P = Present · H = Half day · A = Absent · PL = Paid leave · WO = Week off</div>
    <div class="days">
      ${info('Present', d.present)}${info('Half day', d.half)}${info('Absent', d.absent)}${info('Paid leave', d.leave)}${info('Week off', d.off)}${info('Paid days', d.paid)}
    </div>
    <h3>Advance / paid · ઉપાડ</h3>
    <table class="pay"><thead><tr><th>Date</th><th>No.</th><th>Mode</th><th>Note</th><th class="r">Amount</th></tr></thead><tbody>
      ${s.payments.map((t) => `<tr><td>${date(t.date)}</td><td>${h(t.txn_no)}</td><td>${h(t.payment_method)}</td><td>${h(t.description)}</td><td class="r">${money(t.amount)}</td></tr>`).join('') || '<tr><td colspan="5">No advance or payment in this month</td></tr>'}
    </tbody></table>
    <table class="total"><tbody>
      <tr><td>Wages earned / કુલ મજૂરી</td><td class="r">${money(s.gross)}</td></tr>
      <tr><td>Less advance / paid · બાદ ઉપાડ</td><td class="r">${money(s.paid)}</td></tr>
      <tr class="net"><td>${s.net < 0 ? 'Extra advance / વધારે ઉપાડ' : 'Net payable / ચૂકવવાના બાકી'}</td><td class="r">${money(Math.abs(s.net))}</td></tr>
    </tbody></table>
    <div class="sign"><div>Worker signature / મજૂરની સહી</div><div>For ${h(company.name || '')}</div></div>
    <div class="foot">Generated ${date(todayISO())}</div>
  </div>`;
}

export function paySlipHTML(company, slips) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Pay slip</title><style>
    @page { size: A4 portrait; margin: 10mm; }
    body { font: 12px/1.45 Arial, 'Noto Sans Gujarati', sans-serif; color: #111; margin: 0; }
    .top { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #111; padding-bottom: 10px; }
    .top img { height: 52px; max-width: 120px; object-fit: contain; }
    .co { flex: 1; } h1 { font-size: 20px; margin: 0; } .co div { color: #555; }
    .title { text-align: right; } h2 { font-size: 16px; margin: 0; letter-spacing: 1px; }
    .info, .days { display: grid; grid-template-columns: repeat(3, 1fr); border: 1px solid #ccc; margin-top: 10px; }
    .days { grid-template-columns: repeat(6, 1fr); margin-top: 6px; }
    .info div, .days div { padding: 5px 8px; border: 1px solid #e3e3e3; }
    .info span, .days span { display: block; color: #666; font-size: 10.5px; }
    h3 { font-size: 13px; margin: 12px 0 5px; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #f1effc; text-align: left; padding: 4px 6px; border: 1px solid #ccc; }
    td { padding: 3px 6px; border: 1px solid #ddd; vertical-align: top; }
    .r { text-align: right; white-space: nowrap; }
    .cal { table-layout: fixed; } .cal th { text-align: center; }
    .cal td { height: 40px; text-align: center; padding: 2px; }
    .dn { float: left; color: #888; font-size: 9.5px; } .cal b { display: block; clear: both; } .cal b.ab { color: #b3261e; }
    .cal small { display: block; font-size: 10px; color: #444; }
    .key { color: #666; font-size: 10px; margin-top: 3px; }
    .total { margin-top: 12px; } .total td { padding: 6px 8px; font-size: 13px; }
    .total .net td { font-weight: 700; font-size: 15px; background: #f1effc; }
    .sign { display: flex; justify-content: space-between; margin-top: 56px; }
    .sign div { border-top: 1px solid #111; padding-top: 4px; width: 40%; text-align: center; }
    .foot { color: #888; font-size: 10px; margin-top: 12px; }
  </style></head><body>${slips.map((s, i) => slip(company, s, i)).join('')}</body></html>`;
}

// items: [{ workerId, month }] — month '2026-12', or empty for every month the worker has entries in.
export function downloadPaySlips(data, items) {
  const slips = items.flatMap(({ workerId, month }) => {
    const months = month ? [month] : [...new Set([
      ...(data.attendance || []).filter((a) => a.worker_id === workerId).map((a) => a.date.slice(0, 7)),
      ...data.transactions.filter((t) => t.party_id === workerId && isWagePayment(t)).map((t) => t.date.slice(0, 7)),
    ])].sort();
    return months.map((m) => slipData(data, workerId, m));
  });
  if (!slips.length) return alert('No attendance or payments to put on a pay slip for these filters.');
  const one = slips.length === 1;
  const name = one ? `Pay_slip_${slips[0].worker.name}_${slips[0].month}` : `Pay_slips_${todayISO()}`;
  return downloadPDF(paySlipHTML(data.company?.[0] || {}, slips), pdfName(name));
}
