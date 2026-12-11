import * as XLSX from 'xlsx';
import { formatValue, formatCard, todayISO } from './format.js';
import { downloadPDF, pdfName } from './pdf.js';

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


// PDF: a clean A4 page with the company logo, the title, the filters used, the summary cards and
// summary table (when ticked), each table with its totals row; downloaded straight as a .pdf file.
const h = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// A text column showing the same value on every row (one project, one unit…) is taken out of the
// table and written once above it, so the table has room for the columns that differ.
export function squeeze(rows, columns) {
  if (rows.length < 2) return { columns, same: [] };
  const same = [];
  const keep = columns.filter((c) => {
    if (c.type !== 'text') return true;
    const v = rows[0][c.key];
    if (v == null || v === '' || !rows.every((r) => r[c.key] === v)) return true;
    same.push([c.label, v]);
    return false;
  });
  return keep.length >= 2 ? { columns: keep, same } : { columns, same: [] };
}

export function reportPdfHTML(opts) {
  const { company, logo, title, filterText, rowCount, rows, columns, totals, cards, includeSummary } = opts;
  const right = (c) => ['money', 'number', 'percent', 'progress'].includes(c.type);
  const sections = (opts.sections || [{ title: null, rows, columns, totals }]).map((x) => ({ ...x, ...squeeze(x.rows, x.columns) }));
  const width = Math.max(...sections.map((x) => x.columns.length));
  const table = ({ rows: rs, columns: cs, totals: ts }) => {
    const head = cs.map((c) => `<th class="${right(c) ? 'r' : ''}">${h(c.label)}</th>`).join('');
    const body = rs.map((r) => `<tr>${cs.map((c) => `<td class="${right(c) ? 'r' : ''}">${h(formatValue(r[c.key], c.type))}</td>`).join('')}</tr>`).join('');
    const foot = ts && Object.keys(ts).length
      ? `<tr class="tot">${cs.map((c, i) => `<td class="${right(c) ? 'r' : ''}">${i === 0 ? 'Total' : c.key in ts ? h(formatValue(ts[c.key], c.type)) : ''}</td>`).join('')}</tr>` : '';
    return `<table><thead><tr>${head}</tr></thead><tbody>${body}${foot}</tbody></table>`;
  };
  const cardHtml = includeSummary && cards?.length
    ? `<div class="cards">${cards.map((c) => `<div class="card"><div class="cl">${h(c.label)}</div><div class="cv">${h(formatCard(c.value, c.format))}</div>${c.note ? `<div class="cn">${h(c.note)}</div>` : ''}</div>`).join('')}</div>` : '';
  const sectionHtml = sections.map((x) => {
    const heading = x.title || x.same.length
      ? `<h3>${x.title ? `${h(x.title)} <small>· ${x.rows.length.toLocaleString('en-IN')} rows</small>` : ''}${x.same.length ? `<span class="same">${x.same.map(([k, v]) => `${h(k)}: ${h(v)}`).join(' · ')}</span>` : ''}</h3>` : '';
    return `<div class="sec">${heading}${table(x)}</div>`;
  }).join('');
  const entries = opts.sections ? opts.sections[opts.sections.length - 1].rows.length : rowCount ?? rows.length;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${h(title)}</title><style>
    @page { size: A4 ${width > 6 ? 'landscape' : 'portrait'}; margin: 10mm; }
    body { font: ${width > 9 ? 9 : width > 7 ? 10 : 11}px/1.4 'Poppins', 'Noto Sans Gujarati', Arial, sans-serif; color: #111; margin: 0; }
    .top { display: flex; align-items: center; gap: 12px; border-bottom: 2px solid #111; padding-bottom: 8px; margin-bottom: 10px; }
    .top img { height: 44px; max-width: 120px; object-fit: contain; }
    h1 { font-size: 16px; margin: 0; } .sub { color: #555; font-size: 10.5px; overflow-wrap: break-word; }
    .cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; margin-bottom: 10px; }
    .card { border: 1px solid #ddd; border-radius: 6px; padding: 6px 8px; }
    .cl { color: #555; font-size: 0.9em; } .cv { font-size: 1.35em; font-weight: 700; } .cn { color: #777; font-size: 0.85em; }
    .sec { margin-bottom: 12px; }
    h3 { font-size: 12px; margin: 4px 0 6px; } h3 small { color: #666; font-weight: 400; }
    .same { display: block; font-weight: 400; color: #444; font-size: 10.5px; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; table-layout: auto; }
    th { background: #f1effc; text-align: left; padding: 5px 6px; border: 1px solid #ccc; font-size: 0.95em; white-space: nowrap; }
    td { padding: 4px 6px; border: 1px solid #ddd; vertical-align: top; overflow-wrap: break-word; }
    th.r, td.r { text-align: right; white-space: nowrap; }
    tbody tr:nth-child(even) td { background: #fafbfc; }
    .tot td { font-weight: 700; background: #f7f7fb; }
  </style></head><body>
    <div class="top">${logo ? `<img src="${logo}" alt="">` : ''}<div><h1>${h(company || '')}</h1><div class="sub">${h(title)} · ${entries} ${opts.sections ? 'entries' : 'rows'} · ${h(formatValue(todayISO(), 'date'))}${filterText ? ' · ' + h(filterText) : ''}</div></div></div>
    ${cardHtml}${sectionHtml}
  </body></html>`;
}

export function exportPDF(opts) {
  return downloadPDF(reportPdfHTML(opts), pdfName(`${opts.title}_${todayISO()}`));
}
