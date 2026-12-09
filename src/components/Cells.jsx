import { formatValue, formatCard } from '../utils/format.js';

const GOOD = ['Paid', 'Completed', 'Passed', 'Won', 'Done', 'Approved', 'Received', 'OK', 'In', 'To receive', 'To Receive', 'Advance Paid', 'Billed', 'Present', 'Ordered'];
const WARN = ['Partly Paid', 'In Progress', 'Needs Rework', 'Pending', 'Open', 'Partly Received', 'Low', 'Half Day', 'Negotiation', 'Quotation Sent', 'Site Visit', 'Medium', '31–60 days', 'Finished late'];
const BAD = ['Unpaid', 'Overdue', 'Failed', 'Lost', 'Rejected', 'Absent', 'To pay', 'Not billed', 'Running late', 'Out', 'High', 'To Pay', '61–90 days', '90+ days', 'No stock', 'Used'];
const INFO = ['New', 'Contacted', '0–30 days', 'Not Started', 'Advance Received'];

export function StatusBadge({ value }) {
  if (value === null || value === undefined || value === '') return <span className="muted">—</span>;
  const tone = GOOD.includes(value) ? 'good' : WARN.includes(value) ? 'warn' : BAD.includes(value) ? 'bad' : INFO.includes(value) ? 'info' : 'neutral';
  return <span className={'badge ' + tone}>{value}</span>;
}

export function Cell({ col, value }) {
  if (col.type === 'status') return <StatusBadge value={value} />;
  if (col.type === 'progress') {
    const v = Math.max(0, Math.min(100, Number(value) || 0));
    return (
      <div className="progress">
        <div className="bar"><i style={{ width: `${v}%` }} /></div>
        <span>{Math.round(Number(value) || 0)}%</span>
      </div>
    );
  }
  const text = formatValue(value, col.type);
  if (col.signed && Number(value)) {
    const bad = col.invert ? value > 0 : value < 0;
    return <span className={bad ? 'neg-val' : 'pos-val'}>{text}</span>;
  }
  return text;
}

export function KpiCards({ cards }) {
  return (
    <div className="kpis">
      {cards.map((c) => {
        const tone = c.signed ? (c.value < 0 ? 'negative' : 'positive') : c.tone || 'neutral';
        return (
          <div key={c.label} className="card kpi">
            <div className="label"><span className={'tone ' + tone} />{c.label}</div>
            <div className={'value num' + (c.signed && c.value < 0 ? ' tone-negative' : '')} title={c.format === 'money' ? formatValue(c.value, 'money') : undefined}>
              {formatCard(c.value, c.format)}
            </div>
            {c.note && <div className="sub">{c.note}</div>}
          </div>
        );
      })}
    </div>
  );
}
