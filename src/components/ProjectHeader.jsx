import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Pencil, Pin, PinOff, Search } from 'lucide-react';
import { updateRow } from '../data/db.js';
import { PROJECT_STATUSES } from '../data/domain.js';
import { useClickOutside } from '../utils/theme.js';

export const PROJECT_TABS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'boq', label: 'BOQ' },
  { id: 'party', label: 'Party' },
  { id: 'transaction', label: 'Transaction' },
  { id: 'task', label: 'Task' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'material', label: 'Material' },
  { id: 'subcon', label: 'Subcon' },
];

export const initials = (name = '') => name.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

// Top of every project page: avatar, project switcher, tab row, status and actions.
export default function ProjectHeader({ project, projects, tab, onTab, onEdit }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef(null);
  useClickOutside(ref, () => setOpen(false), open);
  const dot = project.status === 'Completed' ? 'done' : project.status === 'On Hold' ? 'hold' : '';
  const list = projects.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="proj-head">
      <div className="proj-avatar">{initials(project.name)}</div>
      <div className="proj-main">
        <div style={{ position: 'relative', display: 'inline-block' }} ref={ref}>
          <button className="proj-name" onClick={() => setOpen(!open)}>{project.name} <ChevronDown size={15} /></button>
          {open && (
            <div className="proj-menu">
              <label className="search" style={{ display: 'block', marginBottom: 6 }}><Search /><input className="input" autoFocus placeholder="Search project" value={q} onChange={(e) => setQ(e.target.value)} /></label>
              {list.map((p) => (
                <Link key={p.id} to={`/projects/${p.id}?tab=${tab}`} className={p.id === project.id ? 'on' : ''} onClick={() => setOpen(false)}>{p.name}</Link>
              ))}
            </div>
          )}
        </div>
        <div className="proj-tabs">
          {PROJECT_TABS.map((t) => (
            <button key={t.id} className={'proj-tab' + (tab === t.id ? ' on' : '')} onClick={() => onTab(t.id)}>{t.label}</button>
          ))}
        </div>
      </div>
      <div className="proj-right">
        <label className="status-pick"><span className={'dot ' + dot} />
          <select value={project.status} onChange={(e) => updateRow('projects', project.id, { status: e.target.value })} aria-label="Project status">
            {PROJECT_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <button className="icon-box" title={project.pinned ? 'Unpin project' : 'Pin to sidebar'} onClick={() => updateRow('projects', project.id, { pinned: !project.pinned })}>{project.pinned ? <PinOff /> : <Pin />}</button>
        <button className="icon-box" title="Edit project" onClick={onEdit}><Pencil /></button>
      </div>
    </div>
  );
}
