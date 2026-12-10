import * as XLSX from 'xlsx';
import { formatValue, formatCard, todayISO } from './format.js';

const safeName = (s) => s.replace(/[^\w\-]+/g, '_').replace(/_+/g, '_');

// Plain value for a spreadsheet cell: numbers stay numbers, dates stay ISO.
function rawCell(v, type) {
  if (v === null || v === undefined) return '';
  if (['money', 'number', 'percent', 'progress'].includes(type)) return Math.round(Number(v) * 100) / 100;
  return v;
}

function headerBlock({ company, title, filterText, rowCount }) {
  return [
    [company],
    [title],
    [`Generated ${formatValue(todayISO(), 'date')} · ${rowCount} rows`],
    [filterText ? `Filters: ${filterText}` : 'Filters: none'],
    [],
  ];
}

function summaryBlock(cards) {
  return [['Summary'], ...cards.map((c) => [c.label, c.format === 'money' ? Math.round(c.value * 100) / 100 : formatCard(c.value, c.format), c.note || '']), []];
}

// A report with a summary view exports both: its summary table, then all entries.
function bodyBlock({ rows, columns, totals, sections }) {
  if (!sections) return tableBlock(rows, columns, totals);
  return sections.flatMap((x, i) => [...(i ? [[]] : []), [x.title], ...tableBlock(x.rows, x.columns, x.totals)]);
}

function tableBlock(rows, columns, totals) {
  const out = [columns.map((c) => c.label)];
  rows.forEach((r) => out.push(columns.map((c) => rawCell(r[c.key], c.type))));
  if (totals && Object.keys(totals).length) out.push(columns.map((c, i) => (i === 0 ? 'Total' : c.key in totals ? rawCell(totals[c.key], c.type) : '')));
  return out;
}

export function exportExcel(opts) {
  const { title, rows, columns, totals, cards, includeSummary } = opts;
  const aoa = [...headerBlock(opts), ...(includeSummary ? summaryBlock(cards) : []), ...bodyBlock(opts)];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = columns.map((c) => ({ wch: Math.max(c.label.length + 2, c.type === 'text' ? 22 : 14) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  XLSX.writeFile(wb, `${safeName(title)}_${todayISO()}.xlsx`);
}

export function exportCSV(opts) {
  const { title, rows, columns, totals, cards, includeSummary } = opts;
  const aoa = [...headerBlock(opts), ...(includeSummary ? summaryBlock(cards) : []), ...bodyBlock(opts)];
  downloadCSV(aoa, `${safeName(title)}_${todayISO()}.csv`);
}

// Any grid of rows → a .csv file (with a BOM so Excel opens Gujarati text correctly).
export function downloadCSV(aoa, filename) {
  const esc = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = aoa.map((r) => r.map(esc).join(',')).join('\r\n');
  // BOM so Excel opens Gujarati text correctly
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}


// PDF = the browser's print window → "Save as PDF". Prints a clean A4 table with the company logo,
// the title, the filters used, and the totals row.
const h = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export function exportPDF(opts) {
  const { company, logo, title, filterText, rowCount, rows, columns, totals } = opts;
  const right = (c) => ['money', 'number', 'percent', 'progress'].includes(c.type);
  const head = columns.map((c) => `<th class="${right(c) ? 'r' : ''}">${h(c.label)}</th>`).join('');
  const body = rows.map((r) => `<tr>${columns.map((c) => `<td class="${right(c) ? 'r' : ''}">${h(formatValue(r[c.key], c.type))}</td>`).join('')}</tr>`).join('');
  const foot = totals && Object.keys(totals).length
    ? `<tr class="tot">${columns.map((c, i) => `<td class="${right(c) ? 'r' : ''}">${i === 0 ? 'Total' : c.key in totals ? h(formatValue(totals[c.key], c.type)) : ''}</td>`).join('')}</tr>` : '';
  const doc = `<!doctype html><html><head><meta charset="utf-8"><title>${h(title)}</title><style>
    @page { size: A4 ${columns.length > 6 ? 'landscape' : 'portrait'}; margin: 10mm; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font: ${columns.length > 9 ? 9 : columns.length > 7 ? 10 : 11}px/1.4 'Poppins', 'Noto Sans Gujarati', Arial, sans-serif; color: #111; margin: 0; }
    .top { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 10px; }
    .top img { height: 44px; max-width: 120px; object-fit: contain; }
    h1 { font-size: 16px; margin: 0; } .sub { color: #555; font-size: 10.5px; }
    table { width: 100%; border-collapse: collapse; table-layout: auto; }
    th { background: #f1effc; text-align: left; padding: 5px 6px; border: 1px solid #ccc; font-size: 0.95em; }
    td { padding: 4px 6px; border: 1px solid #ddd; vertical-align: top; word-break: normal; overflow-wrap: break-word; }
    td.r, th.r { white-space: nowrap; word-break: normal; overflow-wrap: normal; }
    .sub { overflow-wrap: break-word; }
    th { white-space: nowrap; }
    th.r, td.r { text-align: right; } thead { display: table-header-group; } tr { page-break-inside: avoid; break-inside: avoid; } tbody tr:nth-child(even) td { background: #fafbfc; }
    .tot td { font-weight: 700; background: #f7f7fb; }
  </style></head><body>
    <div class="top">${logo ? `<img src="${logo}" alt="">` : ''}<div><h1>${h(company || '')}</h1><div class="sub">${h(title)} · ${rowCount ?? rows.length} rows · ${h(formatValue(todayISO(), 'date'))}${filterText ? ' · ' + h(filterText) : ''}</div></div></div>
    <table><thead><tr>${head}</tr></thead><tbody>${body}${foot}</tbody></table>
  </body></html>`;
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  const d = frame.contentDocument;
  d.open(); d.write(doc); d.close();
  (d.fonts?.ready || Promise.resolve()).then(() => setTimeout(() => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60_000);
  }, 150));
}
