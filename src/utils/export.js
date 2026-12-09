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

function tableBlock(rows, columns, totals) {
  const out = [columns.map((c) => c.label)];
  rows.forEach((r) => out.push(columns.map((c) => rawCell(r[c.key], c.type))));
  if (totals && Object.keys(totals).length) out.push(columns.map((c, i) => (i === 0 ? 'Total' : c.key in totals ? rawCell(totals[c.key], c.type) : '')));
  return out;
}

export function exportExcel(opts) {
  const { title, rows, columns, totals, cards, includeSummary } = opts;
  const aoa = [...headerBlock(opts), ...(includeSummary ? summaryBlock(cards) : []), ...tableBlock(rows, columns, totals)];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = columns.map((c) => ({ wch: Math.max(c.label.length + 2, c.type === 'text' ? 22 : 14) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Report');
  XLSX.writeFile(wb, `${safeName(title)}_${todayISO()}.xlsx`);
}

export function exportCSV(opts) {
  const { title, rows, columns, totals, cards, includeSummary } = opts;
  const aoa = [...headerBlock(opts), ...(includeSummary ? summaryBlock(cards) : []), ...tableBlock(rows, columns, totals)];
  const esc = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = aoa.map((r) => r.map(esc).join(',')).join('\r\n');
  // BOM so Excel opens Gujarati text correctly
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${safeName(title)}_${todayISO()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
