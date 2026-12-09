const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ₹1,94,041.75
export function money(v) {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  const s = Number.isInteger(n) ? inr.format(Math.abs(n)) : inr2.format(Math.abs(n));
  return (n < 0 ? '−₹' : '₹') + s;
}

// ₹3.93 Cr · ₹15.7 L · ₹53.2 K
export function moneyShort(v) {
  const n = Number(v) || 0;
  const a = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (a >= 1e7) return `${sign}₹${trim(a / 1e7)} Cr`;
  if (a >= 1e5) return `${sign}₹${trim(a / 1e5)} L`;
  if (a >= 1e3) return `${sign}₹${trim(a / 1e3)} K`;
  return `${sign}₹${trim(a)}`;
}
const trim = (x) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2)).replace(/\.?0+$/, '');

export function number(v) {
  if (v === null || v === undefined || v === '') return '—';
  return num.format(Number(v));
}

export function percent(v) {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  return `${num.format(Math.round(Number(v) * 10) / 10)}%`;
}

// 04 Dec 2026
export function date(v) {
  if (!v) return '—';
  const s = String(v).slice(0, 10);
  const [y, m, d] = s.split('-');
  if (!y || !m) return s;
  return `${d} ${MONTHS[Number(m) - 1]} ${y}`;
}

export function monthLabel(ym) {
  const [y, m] = ym.split('-');
  return `${MONTHS[Number(m) - 1]} ${y.slice(2)}`;
}

export function formatValue(v, type) {
  switch (type) {
    case 'money': return money(v);
    case 'number': return number(v);
    case 'percent': return percent(v);
    case 'date': return date(v);
    default: return v === null || v === undefined || v === '' ? '—' : String(v);
  }
}

export function formatCard(v, type) {
  if (type === 'money') return moneyShort(v);
  if (type === 'percent') return percent(v);
  return number(v);
}

export const todayISO = () => {
  const d = new Date();
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
