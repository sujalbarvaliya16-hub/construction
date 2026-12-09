import { useState } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { LayoutDashboard, FileText, Home, Wallet, IdCard, Package, BookOpen, Settings, Trash2, ChevronDown, ChevronRight, ClipboardList, ArrowLeftRight, CalendarCheck, BarChart3, Pin, LogOut } from 'lucide-react';
import { useData } from '../data/hooks.js';
import { db } from '../data/db.js';
import { logout } from '../data/storage/apiStore.js';
import SyncStatus from './SyncStatus.jsx';
import { useAccess, moduleOfPath } from '../data/access.js';

// Same order as the client's current app (without CRM, Schedule and To-Do, which they do not need).
export const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/reports', label: 'Report', icon: FileText },
  { divider: true },
  { to: '/projects', label: 'Project', icon: Home },
  { divider: true },
  { to: '/finance', label: 'Finance', icon: Wallet },
  { to: '/team', label: 'Payroll', icon: IdCard },
  { to: '/materials', label: 'Material', icon: Package },
  { divider: true },
  { to: '/library', label: 'Library', icon: BookOpen },
  { to: '/settings', label: 'Setting', icon: Settings },
  { divider: true },
  { to: '/delete-logs', label: 'Delete Logs', icon: Trash2 },
];

// Hides links the role cannot open, and any divider left at an edge or doubled.
function visibleNav(nav, canSee) {
  const out = nav.filter((n) => n.divider || canSee(n));
  return out.filter((n, i) => !n.divider || (i > 0 && i < out.length - 1 && !out[i - 1].divider));
}

export default function Sidebar() {
  const { data } = useData(['company', 'projects']);
  const [pinsOpen, setPinsOpen] = useState(true);
  const navigate = useNavigate();
  const company = data?.company?.[0];
  const access = useAccess();
  const canSee = (n) => access.can(moduleOfPath(n.to) || 'x');
  const pinned = (data?.projects || []).filter((p) => p.pinned);
  const quickAll = [
    { label: 'DPR', icon: ClipboardList, to: '/projects' },
    { label: 'Txn', icon: ArrowLeftRight, to: '/finance?tab=transactions' },
    { label: 'Attend.', icon: CalendarCheck, to: '/team' },
    { label: 'Report', icon: BarChart3, to: '/reports' },
  ];
  const quick = quickAll.filter(canSee);

  return (
    <aside className="sidebar">
      {(() => {
        const Wrap = access.can('settings') ? Link : 'div';
        return (
          <Wrap {...(access.can('settings') ? { to: '/settings' } : {})} className="company-switch">
            <span className="co-avatar">{(company?.name || 'SC').split(' ').map((w) => w[0]).join('').slice(0, 2)}</span>
            <span className="co-text"><b>{company?.name || 'Shriji Construction'}</b><small>{access.roleName}</small></span>
            {access.can('settings') && <ChevronDown size={16} />}
          </Wrap>
        );
      })()}
      <nav className="side-nav">
        {visibleNav(NAV, canSee).map((n, i) =>
          n.divider ? <div key={i} className="side-divider" /> : (
            <NavLink key={n.to} to={n.to} className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
              <n.icon /> {n.label}
            </NavLink>
          )
        )}
        {db.name === 'api' && <button className="nav-item" style={{ background: 'none', border: 0, font: 'inherit', cursor: 'pointer', textAlign: 'left' }} onClick={() => confirm('Log out of this browser?') && logout()}><LogOut /> Log out</button>}
        <button className="pins-head" onClick={() => setPinsOpen(!pinsOpen)}>Pinned Projects {pinsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button>
        {pinsOpen && (
          <>
            {pinned.map((p) => (
              <NavLink key={p.id} to={`/projects/${p.id}`} className={({ isActive }) => 'nav-item pin' + (isActive ? ' active' : '')}><Pin size={14} /> <span className="ellipsis">{p.name}</span></NavLink>
            ))}
            <Link to="/projects" className="view-all">View All <ChevronRight size={14} /></Link>
          </>
        )}
      </nav>
      <div className="quick-grid">
        {quick.map((q) => (
          <button key={q.label} className="quick-btn" onClick={() => navigate(q.to)}><q.icon /><span>{q.label}</span></button>
        ))}
      </div>
      <SyncStatus />
      <div className="sidebar-foot">© {company?.name || 'Shriji Construction'} | v1.0</div>
    </aside>
  );
}
