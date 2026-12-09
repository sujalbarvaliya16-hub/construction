import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, AlertTriangle, Package, Clock, ChevronRight } from 'lucide-react';
import { useData } from '../data/hooks.js';
import { moneySummary, projectProgress, stockByMaterial } from '../data/domain.js';
import { PageHeader, Section, Loading, ProgressBar } from '../components/ui.jsx';
import { KpiCards, StatusBadge } from '../components/Cells.jsx';
import { Chart } from '../components/Charts.jsx';
import TransactionForm from '../components/TransactionForm.jsx';
import { TransactionDetail } from '../components/Transactions.jsx';
import { byMonth } from '../reports/engine.js';
import { nameOf } from '../reports/common.js';
import { money, moneyShort, date, todayISO } from '../utils/format.js';

export const CORE = ['company', 'transactions', 'projects', 'parties', 'users', 'cost_codes', 'bank_accounts', 'tasks', 'work_orders', 'measurements', 'materials', 'material_receipts', 'library_items'];

export default function Dashboard() {
  const { data } = useData([...CORE, 'tasks', 'payment_requests', 'materials', 'material_receipts', 'material_usage']);
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState(null);
  const navigate = useNavigate();

  const view = useMemo(() => {
    if (!data) return null;
    const today = todayISO();
    const fyStart = `${new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1}-04-01`;
    const all = moneySummary(data.transactions);
    // What the cash and bank accounts held before this app was used (set per account in Finance → Bank & cash).
    const opening = data.bank_accounts.reduce((a, b) => a + (Number(b.opening_balance) || 0), 0);
    const fy = moneySummary(data.transactions.filter((t) => t.date >= fyStart));
    const active = data.projects.filter((p) => p.status === 'Ongoing');
    const payments = data.transactions.filter((t) => t.category === 'Payment').map((t) => ({ ...t, net: t.type === 'Payment In' ? t.amount : -t.amount }));
    return {
      cards: [
        { label: 'Cash position', value: all.cash + opening, format: 'money', signed: true, note: opening ? 'Opening balances + received − paid' : 'All money received − paid' },
        { label: 'To receive', value: all.toReceive, format: 'money', tone: 'positive', note: 'Unpaid client invoices' },
        { label: 'To pay', value: all.toPay, format: 'money', tone: 'negative', note: 'Unpaid vendor bills' },
        { label: 'Sales this year', value: fy.sales, format: 'money', note: `Since ${date(fyStart)}` },
        { label: 'Expense this year', value: fy.expense, format: 'money', note: `Margin ${moneyShort(fy.sales - fy.expense)}` },
        { label: 'Active projects', value: active.length, format: 'number', note: `${data.projects.length} in total` },
      ],
      projects: active.map((p) => ({ ...p, progress: projectProgress(data.tasks, p.id), money: moneySummary(data.transactions, p.id) })),
      flow: { title: 'Net cash flow by month', kind: 'columns', format: 'money', signed: true, items: byMonth(payments, 'date', 'net', 8) },
      lateTasks: data.tasks.filter((t) => t.status !== 'Completed' && t.end_date < today),
      pendingRequests: data.payment_requests.filter((r) => r.status === 'Pending'),
      lowStock: stockByMaterial(data).filter((s) => s.level === 'Low'),
      recent: [...data.transactions].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '') || b.date.localeCompare(a.date)).slice(0, 8),
    };
  }, [data]);

  if (!view) return <Loading />;
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const attention = [
    { icon: Clock, label: 'Tasks running late', count: view.lateTasks.length, to: '/reports/task-delay' },
    { icon: AlertTriangle, label: 'Payment requests waiting', count: view.pendingRequests.length, to: '/finance?tab=requests' },
    { icon: Package, label: 'Materials running low', count: view.lowStock.length, to: '/materials' },
  ];

  return (
    <div className="page">
      <PageHeader
        title={`${hello}, ${data.users[0]?.name.split(' ')[0] || 'there'}`}
        subtitle={`Here is how ${data.company[0]?.name || 'the company'} stands today, ${date(todayISO())}.`}
        actions={<button className="btn btn-primary" onClick={() => setAdding(true)}><Plus /> New transaction</button>}
      />
      <KpiCards cards={view.cards} />

      <div className="grid-3">
        <Section title="Ongoing projects" subtitle="Work done (by BOQ value) and money position" actions={<Link className="btn btn-sm" to="/projects">All projects</Link>} flush>
          <div className="list">
            {view.projects.map((p) => (
              <Link key={p.id} to={`/projects/${p.id}`} className="list-row dash-proj-row">
                <div className="grow">
                  <div className="title">{p.name}</div>
                  <div className="meta">{p.location} · {nameOf(data.partiesById, p.client_id)}</div>
                </div>
                <ProgressBar value={p.progress} />
                <div style={{ textAlign: 'right' }}><div className="meta">To receive</div><div className="amount">{moneyShort(p.money.toReceive)}</div></div>
                <div style={{ textAlign: 'right' }}><div className="meta">Margin</div><div className={'amount ' + (p.money.margin < 0 ? 'neg-val' : '')}>{moneyShort(p.money.margin)}</div></div>
                <ChevronRight size={16} className="muted" />
              </Link>
            ))}
          </div>
        </Section>
        <Section title="Needs attention" flush>
          <div className="list">
            {attention.map(({ icon: Icon, label, count, to }) => (
              <Link key={label} to={to} className="list-row">
                <div className="avatar" style={count ? { background: 'var(--warn-bg)', color: 'var(--warn)' } : {}}><Icon size={16} /></div>
                <div className="grow title">{label}</div>
                <span className="amount">{count}</span>
                <ChevronRight size={16} className="muted" />
              </Link>
            ))}
          </div>
        </Section>
      </div>

      <div className="grid-3">
        <Section title="Recent transactions" actions={<Link className="btn btn-sm" to="/finance?tab=transactions">View all</Link>} flush>
          <div className="list">
            {view.recent.map((t) => (
              <button key={t.id} className="list-row" style={{ border: 0, borderBottom: '1px solid var(--border)', background: 'none', textAlign: 'left', cursor: 'pointer', width: '100%' }} onClick={() => setViewing(t.id)}>
                <div className="grow">
                  <div className="title">{nameOf(data.partiesById, t.party_id)}</div>
                  <div className="meta">{t.type} · {t.txn_no} · {date(t.date)} · {nameOf(data.projectsById, t.project_id)}</div>
                </div>
                {t.status && <StatusBadge value={t.status} />}
                <span className={'amount ' + (t.type === 'Payment In' ? 'pos-val' : '')}>{money(t.amount)}</span>
              </button>
            ))}
          </div>
        </Section>
        <Chart chart={view.flow} />
      </div>

      <TransactionForm open={adding} onClose={() => setAdding(false)} data={data} />
      <TransactionDetail txn={viewing && data.transactionsById[viewing]} data={data} onClose={() => setViewing(null)} onPay={() => { setViewing(null); navigate('/finance?tab=transactions'); }} />
    </div>
  );
}
