// Printable documents for one transaction: Invoice, Proforma, RA Bill, bills and payment vouchers.
// PDF = the browser's print dialog → "Save as PDF". Excel uses SheetJS.
import * as XLSX from 'xlsx';
import { downloadCSV } from './export.js';
import { amountInWords } from '../data/domain.js';
import { paymentsOfBill } from '../data/txnLogic.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const inr = (n) => (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const q = (n) => (Number(n) || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const d = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }).replace(/ /g, '-') : '');
const addDays = (iso, n) => { const x = new Date(iso); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };

export const DEFAULT_INCLUDE = { qty: true, unit: true, rate: true, amount: true, hsn: true, tax: true, measurement: true, shipping: true, billing: true, header: false };

function docTitle(txn, format) {
  if (format === 'Proforma') return 'Proforma Invoice';
  if (format === 'RA Bill') return 'Running Account (RA) Bill';
  return {
    'Sales Invoice': 'Invoice', 'Material Sales': 'Invoice', 'Material Purchase': 'Purchase Bill', 'Sub Con Bill': 'Sub-contractor Bill',
    'Other Expense': 'Expense Voucher', 'Equipment Expense': 'Expense Voucher', 'Payment In': 'Payment Receipt', 'Payment Out': 'Payment Voucher',
    'Debit Note': 'Debit Note', 'Credit Note': 'Credit Note', 'Material Return': 'Material Return Note', 'Material Transfer': 'Material Transfer Note',
    'Party to Party Payment': 'Party to Party Payment', 'Journal Entry': 'Journal Voucher', 'I Paid': 'Payment Voucher', 'I Received': 'Receipt',
  }[txn.type] || txn.type;
}

// For RA bills: quantity billed on earlier invoices of the same BOQ item.
function previousQty(txn, data) {
  const prev = {};
  data.transactions
    .filter((t) => t.type === txn.type && t.project_id === txn.project_id && t.id !== txn.id && (t.date < txn.date || (t.date === txn.date && t.txn_no < txn.txn_no)))
    .forEach((t) => (t.items || []).forEach((i) => {
      const k = i.task_id || i.wo_item_id || i.name;
      prev[k] = (prev[k] || 0) + (Number(i.qty) || 0);
    }));
  return prev;
}

function model(txn, data, format) {
  const company = data.company?.[0] || {};
  const party = data.partiesById[txn.party_id] || {};
  const project = data.projectsById[txn.project_id] || {};
  const wo = txn.work_order_id && data.work_orders?.find((w) => w.id === txn.work_order_id);
  const settled = format === 'Proforma' ? 0 : paymentsOfBill(txn, data.transactions).reduce((a, p) => a + p.amount, 0) || txn.settled_amount || 0;
  const items = txn.items?.length ? txn.items : [{ name: txn.description || txn.type, qty: 1, unit: '', rate: txn.subtotal ?? txn.amount, amount: txn.subtotal ?? txn.amount }];
  const tasks = data.tasksById || {};
  const prev = format === 'RA Bill' ? previousQty(txn, data) : {};
  return { company, party, project, wo, settled, items, tasks, prev, title: docTitle(txn, format) };
}

function html(txn, data, format, inc) {
  const m = model(txn, data, format);
  const { company, party, project, wo, items } = m;
  const ra = format === 'RA Bill';
  const cols = ra
    ? ['S.No.', 'Item Name', 'Unit', 'Rate', 'BOQ Qty', 'Previous Qty', 'This Bill Qty', 'Up to Date Qty', 'This Bill Amount', 'Up to Date Amount']
    : ['S.No.', 'Item Name', inc.hsn && 'HSN/SAC', inc.qty && 'Qty', inc.unit && 'Unit', inc.rate && 'Rate', inc.amount && 'Amount'].filter(Boolean);
  const rows = items.map((i, k) => {
    const meas = inc.measurement && i.measurements?.length
      ? `<div class="meas">${i.measurements.map((r) => `${esc(r.description || '')}${r.location ? ' · ' + esc(r.location) : ''}: ${[r.nos, r.length, r.width, r.height].filter((x) => x !== '' && x != null).join(' × ')} = ${r.deduct ? '−' : ''}${q(Math.abs(r.qty))}`).join('<br>')}</div>`
      : '';
    if (ra) {
      const key = i.task_id || i.wo_item_id || i.name;
      const p = m.prev[key] || 0;
      const boq = i.task_id ? m.tasks[i.task_id]?.boq_qty : '';
      return `<tr><td>${k + 1}</td><td>${esc(i.name)}${i.description ? `<div class="meas">${esc(i.description)}</div>` : ''}${meas}</td><td>${esc(i.unit)}</td><td class="r">${inr(i.rate)}</td><td class="r">${boq !== '' && boq != null ? q(boq) : '—'}</td>
        <td class="r">${q(p)}</td><td class="r">${q(i.qty)}</td><td class="r">${q(p + Number(i.qty))}</td><td class="r">${inr(i.amount)}</td><td class="r">${inr((p + Number(i.qty)) * i.rate)}</td></tr>`;
    }
    return `<tr><td>${k + 1}</td><td>${esc(i.name)}${i.description ? `<div class="meas">${esc(i.description)}</div>` : ''}${meas}</td>${inc.hsn ? `<td>${esc(i.hsn || '')}</td>` : ''}${inc.qty ? `<td class="r">${q(i.qty)}</td>` : ''}${inc.unit ? `<td>${esc(i.unit)}</td>` : ''}${inc.rate ? `<td class="r">${inr(i.rate)}</td>` : ''}${inc.amount ? `<td class="r">${inr(i.amount)}</td>` : ''}</tr>`;
  }).join('');

  const adj = (txn.adjustments || []);
  const line = (label, value, cls = '') => `<tr class="${cls}"><td colspan="${cols.length - 1}" class="r lbl">${label}</td><td class="r">${value}</td></tr>`;
  const isBill = (txn.items || []).length > 0;
  let tot = '';
  if (isBill) {
    tot += line('Item Subtotal', '₹ ' + inr(txn.subtotal));
    if (txn.discount) tot += line('Discount', '− ₹ ' + inr(txn.discount));
    adj.filter((a) => a.kind === 'charge').forEach((a) => (tot += line(esc(a.name || 'Additional charge'), '₹ ' + inr(a.amount))));
    if (!adj.length && txn.additional_charges) tot += line('Additional charges', '₹ ' + inr(txn.additional_charges));
    if (inc.tax && txn.tax) {
      const g = txn.gst_pct || '';
      tot += line(`CGST ${g ? g / 2 + '%' : ''}`, '₹ ' + inr(txn.tax / 2)) + line(`SGST ${g ? g / 2 + '%' : ''}`, '₹ ' + inr(txn.tax / 2));
    }
    tot += line('Total', '₹ ' + inr(txn.subtotal - (txn.discount || 0) + (txn.additional_charges || 0) + (txn.tax || 0)), 'b');
    adj.filter((a) => a.kind !== 'charge').forEach((a) => (tot += line(esc(a.name || (a.kind === 'retention' ? 'Retention' : 'Deduction')), '− ₹ ' + inr(a.amount))));
    if (!adj.length && txn.deduction) tot += line('Deduction', '− ₹ ' + inr(txn.deduction));
    if (!adj.length && txn.retention) tot += line('Retention', '− ₹ ' + inr(txn.retention));
    if (txn.round_off) tot += line('Round off', '₹ ' + inr(txn.round_off));
    tot += line('Net Amount', '₹ ' + inr(txn.amount), 'b');
    if (['Sales', 'Expense'].includes(txn.category) && format !== 'Proforma') {
      tot += line(txn.category === 'Sales' ? 'Settled Amount' : 'Paid Amount', '₹ ' + inr(m.settled));
      tot += line('Balance Due', '₹ ' + inr(Math.max(0, txn.amount - m.settled)), 'b due');
    }
  } else {
    tot += line('Amount', '₹ ' + inr(txn.amount), 'b');
  }

  const toParty = txn.to_party_id && data.partiesById[txn.to_party_id];
  const addr = (p) => [p.address, p.phone && 'Ph: ' + p.phone, p.gstin && 'GSTIN: ' + p.gstin].filter(Boolean).map(esc).join('<br>');
  const billTo = inc.billing ? `<div><h4>${txn.category === 'Sales' ? 'Bill To' : txn.category === 'Payment' ? (txn.type === 'Payment In' ? 'Received From' : 'Paid To') : 'Party'}</h4><b>${esc(party.name || '—')}</b><br>${addr(party)}</div>` : '';
  const shipTo = inc.shipping && project.name ? `<div><h4>${txn.category === 'Sales' ? 'Ship To / Site' : 'Project'}</h4><b>${esc(project.name)}</b><br>${esc(project.location || '')}</div>` : '';
  const second = toParty ? `<div><h4>${txn.type === 'Journal Entry' ? 'Credit Party' : 'Paid To'}</h4><b>${esc(toParty.name)}</b><br>${addr(toParty)}</div>` : '';
  const due = txn.category === 'Sales' ? addDays(txn.date, 15) : null;

  const meta = [
    [`${m.title.includes('Invoice') ? 'Invoice' : 'Document'} No:`, txn.txn_no],
    ['Date:', d(txn.date)],
    due && format !== 'Proforma' && ['Due Date:', d(due)],
    txn.type === 'Sales Invoice' && ['BOQ No:', project.code],
    wo && ['Work Order:', wo.wo_no],
    txn.document_no && [txn.category === 'Expense' ? 'Vendor Bill No:' : 'Ref No:', txn.document_no],
    txn.reference_no && ['Cheque / UTR:', txn.reference_no],
    txn.payment_method && ['Mode:', txn.payment_method],
  ].filter(Boolean).map(([a, b]) => `<tr><td>${a}</td><td>${esc(b)}</td></tr>`).join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(txn.txn_no)}-${esc((party.name || '').replace(/\s+/g, '-'))}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Noto+Sans+Gujarati:wght@400;600&display=swap" rel="stylesheet">
<style>
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: Inter, 'Noto Sans Gujarati', Arial, sans-serif; color: #111; font-size: 11.5px; margin: 0; }
  .top { display: flex; justify-content: space-between; gap: 24px; align-items: flex-start; }
  .co { display: flex; gap: 12px; }
  .co img { width: 64px; height: 64px; object-fit: contain; }
  .co b { font-size: 14px; } .co div { line-height: 1.5; }
  h1 { font-size: 20px; margin: 0 0 6px; text-align: right; }
  .meta td { padding: 1px 0 1px 12px; text-align: right; } .meta td:first-child { font-weight: 600; }
  .parties { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin: 18px 0 12px; padding: 12px 0; border-top: 1px solid #ddd; border-bottom: 1px solid #ddd; line-height: 1.5; }
  h4 { margin: 0 0 3px; font-size: 10px; text-transform: uppercase; letter-spacing: .05em; color: #666; }
  table.items { width: 100%; border-collapse: collapse; margin-top: 6px; }
  .items th { background: #111; color: #fff; font-weight: 600; text-align: left; padding: 6px 8px; font-size: 11px; }
  .items td { padding: 6px 8px; border-bottom: 1px solid #e5e5e5; vertical-align: top; overflow-wrap: break-word; }
  .items thead { display: table-header-group; } .items tr { page-break-inside: avoid; break-inside: avoid; }
  .parties > div, .co div, .foot > div { min-width: 0; overflow-wrap: break-word; }
  .top > div:first-child { min-width: 0; flex: 1; }
  .items .r { text-align: right; white-space: nowrap; } .items th.r { text-align: right; }
  .items tr.b td { font-weight: 700; } .items tr.due td { background: #f6f6f6; }
  .items td.lbl { border-bottom: 0; } .items tbody + tbody td { border-bottom: 0; padding: 4px 8px; }
  .meas { font-size: 10px; color: #555; margin-top: 3px; line-height: 1.45; }
  .words { margin-top: 14px; } .words b { display: block; margin-bottom: 2px; }
  .foot { display: grid; grid-template-columns: 1fr 220px; gap: 24px; margin-top: 18px; line-height: 1.5; }
  .sig + div { margin-top: 4px; }
  .sig { max-height: 60px; max-width: 200px; margin-top: 6px; object-fit: contain; }
  .sign { text-align: right; padding-top: 40px; } .sign div { border-top: 1px solid #999; padding-top: 4px; margin-top: 36px; }
  .note { margin-top: 10px; color: #444; }
  .pagefoot { margin-top: 24px; font-size: 9.5px; color: #888; text-align: center; border-top: 1px solid #eee; padding-top: 6px; }
</style></head><body>
  <div class="top">
    <div class="co">${company.logo ? `<img src="${company.logo}" alt="">` : ''}<div><b>${esc(company.name)}</b><br>${esc(company.address || '')}<br>${company.phone ? 'Ph: ' + esc(company.phone) + '<br>' : ''}GST: ${esc(company.gstin || 'N/A')}</div></div>
    <div><h1>${esc(m.title)}</h1><table class="meta">${meta}</table></div>
  </div>
  <div class="parties">${billTo}${second}${shipTo}</div>
  <table class="items">
    <thead><tr>${cols.map((c, i) => `<th class="${i > 1 && !['Unit', 'HSN/SAC'].includes(c) ? 'r' : ''}">${c}</th>`).join('')}</tr></thead>
    <tbody>${rows}</tbody>
    <tbody>${tot}</tbody>
  </table>
  <div class="words"><b>Total in words</b>${amountInWords(txn.amount)}</div>
  ${txn.description ? `<div class="note"><b>Note:</b> ${esc(txn.description)}</div>` : ''}
  <div class="foot">
    <div>${txn.terms ? `<h4>Terms &amp; Conditions</h4>${esc(txn.terms)}<br><br>` : ''}${txn.category === 'Sales' && bankText(company, data) ? `<h4>Bank Details</h4>${bankText(company, data)}` : ''}
      ${txn.category === 'Expense' && party.account_no ? `<h4>Vendor Bank</h4>${esc(party.bank_name || '')} · A/c ${esc(party.account_no)} · IFSC ${esc(party.ifsc || '')}` : ''}</div>
    <div class="sign">For ${esc(company.name)}${company.signature ? `<br><img class="sig" src="${company.signature}" alt="">` : ''}<div>Authorised Signatory</div></div>
  </div>
  ${inc.header ? `<div class="pagefoot">${esc(company.name)} · ${esc(m.title)} ${esc(txn.txn_no)} · printed ${d(new Date().toISOString())}</div>` : ''}
</body></html>`;
}

// Print through a hidden frame (works where pop-ups are blocked). Choose "Save as PDF" to download.
// Bank details on sales invoices: the first bank account with details filled in (Finance → Bank & cash),
// else the free-text bank details from Settings.
function bankText(company, data) {
  const a = (data.bank_accounts || []).find((b) => b.type !== 'Cash' && (b.account_no || b.ifsc));
  if (a) {
    return [
      a.holder_name && `A/c holder: ${esc(a.holder_name)}`,
      (a.bank_name || a.name) && `Bank: ${esc(a.bank_name || a.name)}`,
      a.account_no && `A/c no: ${esc(a.account_no)}`,
      a.ifsc && `IFSC: ${esc(a.ifsc)}`,
      a.upi && `UPI: ${esc(a.upi)}`,
      a.bank_address && `Branch: ${esc(a.bank_address)}`,
    ].filter(Boolean).join('<br>');
  }
  return company.bank_details ? esc(company.bank_details) : '';
}

export function printTransaction(txn, data, format = 'PDF', include = DEFAULT_INCLUDE) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(html(txn, data, format, include));
  doc.close();
  const go = () => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60_000);
  };
  // Give the fonts a moment so Gujarati text prints correctly.
  (doc.fonts?.ready || Promise.resolve()).then(() => setTimeout(go, 150));
}

export function transactionHTML(txn, data, format = 'PDF', include = DEFAULT_INCLUDE) {
  return html(txn, data, format, include);
}

function transactionAOA(txn, data, include) {
  const m = model(txn, data, 'Excel');
  const aoa = [
    [m.company.name], [m.company.address || ''], [`GST: ${m.company.gstin || 'N/A'}`], [],
    [m.title, '', 'No.', txn.txn_no], ['Party', m.party.name || '', 'Date', txn.date], ['Project', m.project.name || '', m.wo ? 'Work order' : '', m.wo?.wo_no || ''], [],
  ];
  const head = ['S.No.', 'Item', include.hsn && 'HSN', include.qty && 'Qty', include.unit && 'Unit', include.rate && 'Rate', include.amount && 'Amount'].filter(Boolean);
  aoa.push(head);
  m.items.forEach((i, k) => {
    aoa.push([k + 1, i.name, include.hsn && (i.hsn || ''), include.qty && Number(i.qty), include.unit && i.unit, include.rate && Number(i.rate), include.amount && Number(i.amount)].filter((x) => x !== false));
    if (include.measurement) (i.measurements || []).forEach((r) => aoa.push(['', `   ${r.description || ''} ${r.location || ''}: ${[r.nos, r.length, r.width, r.height].filter((x) => x !== '' && x != null).join(' x ')}`, ...Array(head.length - 3).fill(''), r.qty]));
  });
  aoa.push([]);
  const t = (label, v) => aoa.push([...Array(head.length - 2).fill(''), label, Math.round((Number(v) || 0) * 100) / 100]);
  if (txn.items?.length) {
    t('Item subtotal', txn.subtotal);
    if (txn.discount) t('Discount', -txn.discount);
    if (txn.additional_charges) t('Additional charges', txn.additional_charges);
    if (txn.tax) t('GST', txn.tax);
    if (txn.deduction) t('Deductions', -txn.deduction);
    if (txn.retention) t('Retention', -txn.retention);
    if (txn.round_off) t('Round off', txn.round_off);
  }
  t('Net amount', txn.amount);
  if (['Sales', 'Expense'].includes(txn.category)) { t('Settled', m.settled); t('Balance due', Math.max(0, txn.amount - m.settled)); }
  aoa.push([], ['Total in words: ' + amountInWords(txn.amount)]);
  return { aoa, m };
}

const fileBase = (txn, m) => `${txn.txn_no}_${(m.party.name || 'party').replace(/[^\w]+/g, '_')}`;

export function excelTransaction(txn, data, include = DEFAULT_INCLUDE) {
  const { aoa, m } = transactionAOA(txn, data, include);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 7 }, { wch: 42 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 16 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, txn.txn_no);
  XLSX.writeFile(wb, `${fileBase(txn, m)}.xlsx`);
}

export function csvTransaction(txn, data, include = DEFAULT_INCLUDE) {
  const { aoa, m } = transactionAOA(txn, data, include);
  downloadCSV(aoa, `${fileBase(txn, m)}.csv`);
}
