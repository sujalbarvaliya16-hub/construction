import { useEffect, useState } from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { LayoutDashboard, FileText, Home, Wallet, IdCard, Package, BookOpen, Settings, Trash2, ChevronDown, ChevronRight, ClipboardList, ArrowLeftRight, CalendarCheck, BarChart3, Pin, LogOut, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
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
  const [pinsOpen, setPinsOpen] = useState(() => localStorage.getItem('bl.side.pins') !== '0');
  // Desktop only: fold the sidebar down to a narrow strip of icons (remembered on this device).
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('bl.side.collapsed') === '1');
  useEffect(() => {
    document.documentElement.classList.toggle('side-collapsed', collapsed);
    localStorage.setItem('bl.side.collapsed', collapsed ? '1' : '0');
  }, [collapsed]);
  const togglePins = () => { localStorage.setItem('bl.side.pins', pinsOpen ? '0' : '1'); setPinsOpen(!pinsOpen); };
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
            <NavLink key={n.to} to={n.to} title={collapsed ? n.label : undefined} className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
              <n.icon /> <span className="nav-txt">{n.label}</span>
            </NavLink>
          )
        )}
        <div className="side-divider pins-divider" />
        <button className="pins-head" onClick={togglePins}>Pinned Projects {pinsOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button>
        {pinsOpen && (
          <div className="pins">
            {pinned.map((p) => (
              <NavLink key={p.id} to={`/projects/${p.id}`} className={({ isActive }) => 'nav-item pin' + (isActive ? ' active' : '')}><Pin size={14} /> <span className="ellipsis">{p.name}</span></NavLink>
            ))}
            {pinned.length === 0 && <div className="pins-empty">No pinned project yet</div>}
            <Link to="/projects" className="view-all">View All <ChevronRight size={14} /></Link>
          </div>
        )}
      </nav>
      <div className="quick-grid">
        {quick.map((q) => (
          <button key={q.label} className="quick-btn" title={q.label} onClick={() => navigate(q.to)}><q.icon /><span>{q.label}</span></button>
        ))}
      </div>
      <SyncStatus />
      <div className="side-actions">
        {db.name === 'api' && (
          <button className="side-act" title="Log out" onClick={() => confirm('Log out of this browser?') && logout()}><LogOut /><span className="nav-txt">Log out</span></button>
        )}
        <button className="side-act side-fold" title={collapsed ? 'Open the menu' : 'Close the menu'} aria-label={collapsed ? 'Open the menu' : 'Close the menu'} onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </button>
      </div>
      <div className="sidebar-foot">© {company?.name || 'Shriji Construction'} | v1.0</div>
    </aside>
  );
}
