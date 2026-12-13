import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search, ThumbsUp, Package, FileText, Pin, PinOff } from 'lucide-react';
import { useData, nextNumber } from '../data/hooks.js';
import { createRow, updateRow } from '../data/db.js';
import { moneySummary, projectProgress, PROJECT_STATUSES } from '../data/domain.js';
import { PageHeader, FormDrawer, Loading, ProgressBar, Empty } from '../components/ui.jsx';
import { StatusBadge } from '../components/Cells.jsx';
import { nameOf } from '../reports/common.js';
import { money, moneyShort, todayISO } from '../utils/format.js';
import { initials } from '../components/ProjectHeader.jsx';
import { CORE } from './Dashboard.jsx';
import { partyFields } from './Finance.jsx';

export function projectFields(data) {
  return [
    { key: 'name', label: 'Project name', required: true, placeholder: 'e.g. Patel Bungalow, Amja' },
    { key: 'client_id', label: 'Client', type: 'select', required: true, options: data.parties.filter((p) => p.type === 'Client').map((p) => ({ value: p.id, label: p.name })), help: 'Not in the list? Add a new client here.',
      // "+ Add new client" under the box: saves the client as a party and picks it.
      addNew: {
        label: 'Add new client', title: 'Add party', fields: partyFields(), initial: { type: 'Client', opening_balance: 0 },
        create: (x) => createRow('parties', { ...x, type: x.type || 'Client', pid: nextNumber(data.parties, 'pid', 'PID'), opening_balance: Number(x.opening_balance) || 0 }),
      } },
    { key: 'location', label: 'Location', half: true },
    { key: 'status', label: 'Status', type: 'select', options: PROJECT_STATUSES, half: true, required: true },
    { key: 'start_date', label: 'Start date', type: 'date', half: true, required: true },
    { key: 'end_date', label: 'Planned finish', type: 'date', half: true },
    { key: 'budget', label: 'Contract value / budget', type: 'money', required: true },
  ];
}

export default function Projects() {
  const { data } = useData([...CORE, 'tasks', 'payment_requests', 'material_requests']);
  const [status, setStatus] = useState('Ongoing');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const navigate = useNavigate();

  const list = useMemo(() => {
    if (!data) return [];
    return data.projects
      .filter((p) => (status === 'All' || p.status === status) && (!q || (p.name + p.location).toLowerCase().includes(q.toLowerCase())))
      .map((p) => {
        const m = moneySummary(data.transactions, p.id);
        return { ...p, progress: projectProgress(data.tasks, p.id), sales: m.sales, toReceive: m.toReceive, margin: m.margin, client: nameOf(data.partiesById, p.client_id) };
      });
  }, [data, status, q]);

  if (!data) return <Loading />;
  const pendingReq = data.payment_requests.filter((r) => r.status === 'Pending');
  const pendingMat = data.material_requests.filter((r) => r.status === 'Pending');
  const openBills = data.transactions.filter((t) => t.category === 'Sales' && t.amount - (t.settled_amount || 0) > 0.5);
  const COLORS = ['#5b3fd6', '#16a34a', '#f59e0b', '#e11d48', '#0ea5e9', '#a855f7'];

  return (
    <div className="page">
      <div className="row-between" style={{ marginBottom: 14 }}>
        <h1 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>Projects</h1>
      </div>
      <div className="grid-3eq" style={{ marginBottom: 18 }}>
        <Link to="/finance?tab=requests" className="bal-card"><div><div className="lbl">Approval (Pending)</div><div className="big">{pendingReq.length}</div><div className="sub">Payment requests · {moneyShort(pendingReq.reduce((a, r) => a + r.amount, 0))}</div></div><div className="ico purple"><ThumbsUp /></div></Link>
        <Link to="/materials" className="bal-card"><div><div className="lbl">Material (Pending)</div><div className="big">{pendingMat.length}</div><div className="sub">Material requests to approve</div></div><div className="ico"><Package /></div></Link>
        <Link to="/reports/bill-settlement" className="bal-card"><div><div className="lbl">Invoices (Unpaid)</div><div className="big">{openBills.length}</div><div className="sub">{moneyShort(openBills.reduce((a, t) => a + t.amount - (t.settled_amount || 0), 0))} to receive</div></div><div className="ico pink"><FileText /></div></Link>
      </div>

      <div className="card table-card">
        <div className="table-toolbar">
          <select className="input select-sm" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
            {['Ongoing', 'Completed', 'On Hold', 'All'].map((s) => <option key={s}>{s}</option>)}
          </select>
          <span className="count">{list.length} projects</span>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            <label className="search" style={{ width: 260 }}><Search /><input className="input" placeholder="Search project" value={q} onChange={(e) => setQ(e.target.value)} /></label>
            <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus /> New Project</button>
          </div>
        </div>
        {list.length === 0 ? <Empty title="No projects here" text="Try another status, or add a new project." /> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Progress</th><th className="right">Contract value</th><th className="right">Sales</th><th className="right">To receive</th><th className="right">Margin</th><th>Status</th><th /></tr></thead>
              <tbody>
                {list.map((p, i) => (
                  <tr key={p.id} className="clickable" onClick={() => navigate(`/projects/${p.id}`)}>
                    <td><span className="party-cell"><span className="party-avatar" style={{ borderRadius: 6, background: COLORS[i % COLORS.length] }}>{initials(p.name)}</span>
                      <span><div>{p.name}</div><div className="muted" style={{ fontSize: 12 }}>{[p.location, p.client].filter(Boolean).join(' · ')}</div></span></span></td>
                    <td style={{ minWidth: 140 }}><ProgressBar value={p.progress} /></td>
                    <td className="right num">{money(p.budget)}</td>
                    <td className="right num">{money(p.sales)}</td>
                    <td className="right num">{money(p.toReceive)}</td>
                    <td className={'right num' + (p.margin < 0 ? ' neg-val' : '')}>{money(p.margin)}</td>
                    <td><StatusBadge value={p.status} /></td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <button className="btn btn-ghost icon-btn btn-sm" title={p.pinned ? 'Unpin' : 'Pin to sidebar'} onClick={() => updateRow('projects', p.id, { pinned: !p.pinned })}>{p.pinned ? <PinOff /> : <Pin />}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <FormDrawer
        open={adding}
        title="New project"
        subtitle="You can add BOQ, bills and materials after saving"
        fields={projectFields(data)}
        initial={{ status: 'Ongoing', start_date: todayISO() }}
        submitLabel="Create project"
        onClose={() => setAdding(false)}
        onSubmit={(v) => createRow('projects', { ...v, worker_ids: [], code: nextNumber(data.projects, 'code', 'PRJ'), budget: Number(v.budget) || 0 })}
      />
    </div>
  );
}
