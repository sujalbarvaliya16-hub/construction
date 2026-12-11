import { useState } from 'react';
import { Wallet, TrendingUp, Receipt, ArrowDownLeft, ArrowUpRight, Landmark, ChevronRight } from 'lucide-react';
import { Modal } from './ui.jsx';
import { Chart } from './Charts.jsx';
import { moneySummary, projectProgress } from '../data/domain.js';
import { byMonth, sum } from '../reports/engine.js';
import { companyExpenseRows, EXP_TYPE_CARDS } from '../reports/defs/expense.js';
import { useNavigate } from 'react-router-dom';
import { money, date, todayISO } from '../utils/format.js';

// Project "Dashboard" tab with the Operational / Financial switch.
export default function ProjectDashboard({ data, project }) {
  const [view, setView] = useState('operational');
  const [cashOpen, setCashOpen] = useState(false);
  const navigate = useNavigate();
  const id = project.id;
  // Expense breakdown, the same figures as the Company Expense Report for this project.
  const exp = companyExpenseRows(data).filter((r) => r.project === project.name);
  const ofType = (type) => exp.filter((r) => r.txn_type === type);
  const salary = (data.attendance || []).filter((a) => a.project_id === id).reduce((a, x) => a + (x.wage || 0), 0);
  const expCards = [
    ['Total amount', sum(exp, 'total'), `${exp.length} expenses`],
    ['Total deduction', sum(exp, 'deduction'), ''],
    ['Total retention', sum(exp, 'retention'), ''],
    ['Net amount', sum(exp, 'amount'), 'Total − deduction − retention'],
    ['Paid', sum(exp, 'paid'), ''],
    ['Unpaid', sum(exp, 'balance'), `${exp.filter((r) => r.balance > 0).length} expenses`],
    ...EXP_TYPE_CARDS.map((type) => [type, Math.abs(sum(ofType(type), 'total')), `${ofType(type).length} expenses`]),
    ['Salary expense', salary, 'Wages from attendance (not in total)'],
  ];
  const openExpenseReport = () => {
    sessionStorage.setItem('bl.report.company-expense', JSON.stringify({ filters: { project: [project.name] }, search: '' }));
    navigate('/reports/company-expense');
  };
  const tasks = data.tasks.filter((t) => t.project_id === id);
  const progress = projectProgress(data.tasks, id);
  const m = moneySummary(data.transactions, id);
  const late = (t) => t.status !== 'Completed' && t.end_date < todayISO();
  const count = (s) => tasks.filter((t) => t.status === s).length;
  const delayed = (s) => tasks.filter((t) => t.status === s && late(t)).length;
  const actualStart = tasks.map((t) => t.start_date).sort()[0];
  const actualEnd = tasks.every((t) => t.status === 'Completed') && tasks.length ? tasks.map((t) => t.actual_end_date || t.end_date).sort().pop() : null;
  const dpr = data.progress_entries.filter((e) => e.project_id === id).map((e) => ({ ...e, value: e.qty * (data.tasksById[e.task_id]?.rate || 0) }));
  const boqValue = tasks.reduce((a, t) => a + t.boq_qty * t.rate, 0);
  const doneValue = tasks.reduce((a, t) => a + Math.min(t.done_qty, t.boq_qty) * t.rate, 0);
  const billedValue = tasks.reduce((a, t) => a + (t.billed_qty || 0) * t.rate, 0);

  const ring = (pct) => (
    <svg viewBox="0 0 120 120" width="130" height="130" aria-label={`${Math.round(pct)}% done`}>
      <circle cx="60" cy="60" r="50" fill="none" stroke="#eeedf5" strokeWidth="10" />
      <circle cx="60" cy="60" r="50" fill="none" stroke="#5b3fd6" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(pct / 100) * 314} 314`} transform="rotate(-90 60 60)" />
      <text x="60" y="56" textAnchor="middle" fontSize="13" fill="#5b3fd6" fontWeight="600">Project</text>
      <text x="60" y="76" textAnchor="middle" fontSize="15" fill="#1d1b2e">{Math.round(pct)}%</text>
    </svg>
  );

  const fin = [
    { label: 'Estimated Budget', value: project.budget || 0, icon: Landmark, tone: 'purple', note: 'Contract value' },
    { label: 'Total Sales', value: m.sales, icon: TrendingUp, tone: 'green', note: `${data.transactions.filter((t) => t.project_id === id && t.category === 'Sales').length} invoices` },
    { label: 'Total Expense', value: m.expense, icon: Receipt, tone: 'pink', note: 'Purchase, sub-con & other' },
    { label: 'Payment In', value: m.received, icon: ArrowDownLeft, tone: 'green', note: 'Received from client' },
    { label: 'Payment Out', value: m.paid, icon: ArrowUpRight, tone: 'pink', note: 'Paid to vendors' },
    { label: 'Net Cash Position', value: m.cash + m.toReceive - m.toPay, icon: Wallet, tone: '', note: 'View breakdown', click: () => setCashOpen(true) },
  ];

  return (
    <>
      <div className="pill-toggle" style={{ marginBottom: 16 }}>
        <button className={view === 'operational' ? 'on' : ''} onClick={() => setView('operational')}>Operational</button>
        <button className={view === 'financial' ? 'on' : ''} onClick={() => setView('financial')}>Financial</button>
      </div>

      {view === 'operational' ? (
        <>
          <div className="grid-3eq">
            <div className="card" style={{ padding: 16 }}>
              <div className="row-between"><b>Project Status</b><span className="pill">{project.status}</span></div>
              <div style={{ display: 'grid', placeItems: 'center', margin: '10px 0' }}>{ring(progress)}</div>
              <div className="muted" style={{ fontSize: 13 }}>Project Value</div><b>{money(project.budget || boqValue)}</b>
            </div>
            <div className="card" style={{ padding: 16 }}>
              <b>Planned Vs Actual Dates</b>
              <div style={{ marginTop: 14, fontWeight: 500 }}>Planned Dates</div>
              <div className="row-between muted" style={{ fontSize: 13 }}><span>Start</span><span>End</span></div>
              <div className="row-between"><span>{date(project.start_date)}</span><span>{date(project.end_date)}</span></div>
              <div style={{ marginTop: 18, fontWeight: 500 }}>Actual Dates</div>
              <div className="row-between muted" style={{ fontSize: 13 }}><span>Start</span><span>End</span></div>
              <div className="row-between"><span>{actualStart ? date(actualStart) : '--'}</span><span>{actualEnd ? date(actualEnd) : '--'}</span></div>
            </div>
            <div className="card" style={{ padding: 16 }}>
              <b>Task progress</b>
              <div style={{ fontSize: 34, fontWeight: 600, textAlign: 'center', margin: '18px 0' }}>{tasks.length}<div className="muted" style={{ fontSize: 13, fontWeight: 400 }}>tasks</div></div>
              {[['Not Started', '#f59e0b'], ['In Progress', '#3b82f6'], ['Completed', '#16a34a']].map(([s, c]) => (
                <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, margin: '6px 0' }}>
                  <span style={{ width: 10, height: 10, borderRadius: 99, background: c }} /> {s} {count(s)}{s !== 'Completed' && ` | Delayed ${delayed(s)}`}
                </div>
              ))}
            </div>
          </div>
          <div className="card" style={{ padding: 16, marginTop: 16 }}>
            <Chart chart={{ title: 'Month on Month Progress', note: 'Value of work done each month (from daily progress)', kind: 'columns', format: 'money', items: byMonth(dpr, 'date', 'value') }} />
          </div>
        </>
      ) : (
        <>
          <div className="grid-3eq">
            {fin.map((c) => (
              <div key={c.label} className="bal-card" style={c.click ? { cursor: 'pointer' } : undefined} onClick={c.click}>
                <div><div className="lbl">{c.label}</div><div className={'big' + (c.value < 0 ? ' neg-val' : '')}>{money(c.value)}</div>
                  <div className="sub" style={c.click ? { color: 'var(--brand)' } : undefined}>{c.note}{c.click && <ChevronRight size={12} />}</div></div>
                <div className={'ico ' + c.tone}><c.icon /></div>
              </div>
            ))}
          </div>
          <div className="card" style={{ padding: 16, marginTop: 16 }}>
            <div className="row-between">
              <b>Expense breakdown</b>
              <button className="btn btn-sm" onClick={openExpenseReport}>All expenses <ChevronRight size={14} /></button>
            </div>
            <div className="exp-grid">
              {expCards.map(([l, v, n]) => (
                <div key={l} className="exp-cell">
                  <div className="lbl">{l}</div>
                  <div className="val">{money(v)}</div>
                  {n && <div className="sub">{n}</div>}
                </div>
              ))}
            </div>
          </div>
          <div className="card" style={{ padding: 16, marginTop: 16 }}>
            <b>BOQ vs Work Done vs Invoiced</b>
            <p className="muted" style={{ fontSize: 13, margin: '4px 0 12px' }}>Value of the BOQ, how much of it is done, and how much is billed to the client.</p>
            {[['BOQ value', boqValue, '#c4b5fd'], ['Work done', doneValue, '#5b3fd6'], ['Invoiced', billedValue, '#16a34a']].map(([l, v, c]) => (
              <div key={l} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 140px', gap: 12, alignItems: 'center', margin: '8px 0' }}>
                <span style={{ fontSize: 13 }}>{l}</span>
                <div style={{ background: '#f1effc', borderRadius: 4, height: 14 }}><div style={{ width: `${boqValue ? (v / boqValue) * 100 : 0}%`, background: c, height: 14, borderRadius: 4 }} /></div>
                <span className="num" style={{ textAlign: 'right' }}>{money(v)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <Modal open={cashOpen} title="Net Cash Position Breakup" subtitle="Cash in hand plus what is due both ways" onClose={() => setCashOpen(false)} width={440}>
        <dl className="kv">
          <dt>Project Balance <small className="muted">(In − Out)</small></dt><dd>{money(m.cash)}</dd>
          <dt>Receivables <small className="muted">(to receive)</small></dt><dd className="pos-val">{money(m.toReceive)}</dd>
          <dt>Payables <small className="muted">(to pay)</small></dt><dd className="neg-val">{money(m.toPay)}</dd>
          <dt><b>Net Cash Position</b></dt><dd><b>{money(m.cash + m.toReceive - m.toPay)}</b></dd>
        </dl>
      </Modal>
    </>
  );
}
