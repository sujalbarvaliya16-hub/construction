import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, UserMinus } from 'lucide-react';
import { createRow, updateRow, deleteRow } from '../data/db.js';
import { money, todayISO } from '../utils/format.js';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const NEXT = { '': 'Present', Present: 'Half Day', 'Half Day': 'Absent', Absent: '' };
const CODE = { Present: 'P', 'Half Day': 'H', Absent: 'A' };
export const DAILY_WAGE = 650;

function dailyWageFor(w) {
  const amount = Number(w?.salary_amount);
  if (!(amount > 0)) return DAILY_WAGE;
  const type = w.salary_type || 'Daily';
  if (type === 'Monthly') return amount / 26;
  if (type === 'Hourly') return amount * (Number(w.shift_hours) || 8);
  return amount;
}

const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// Week sheet: click a cell to cycle Present → Half day → Absent → blank.
export default function AttendanceSheet({ data, projectId: fixedProject }) {
  const ongoing = data.projects.filter((p) => p.status === 'Ongoing');
  const [projectId, setProjectId] = useState(fixedProject || ongoing[0]?.id || data.projects[0]?.id);
  const [weekEnd, setWeekEnd] = useState(todayISO());
  const removedIds = (p) => (Array.isArray(p.removed_project_ids) ? p.removed_project_ids : []);
  const [showRemoved, setShowRemoved] = useState(false);

  const days = useMemo(() => {
    const end = new Date(weekEnd);
    return Array.from({ length: 7 }, (_, i) => iso(new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6 + i)));
  }, [weekEnd]);

  const hasProject = Boolean(projectId);
  const workers = data.parties.filter((p) => p.type === 'Worker' && !(hasProject && removedIds(p).includes(projectId)));
  const removedWorkers = hasProject ? data.parties.filter((p) => p.type === 'Worker' && removedIds(p).includes(projectId)) : [];
  const marks = useMemo(() => {
    const m = {};
    data.attendance.filter((a) => a.project_id === projectId && days.includes(a.date)).forEach((a) => (m[a.worker_id + '|' + a.date] = a));
    return m;
  }, [data.attendance, projectId, days]);

  async function cycle(workerId, day) {
    const cur = marks[workerId + '|' + day];
    const next = NEXT[cur?.status || ''];
    const worker = data.parties.find((p) => p.id === workerId);
    const pay = dailyWageFor(worker);
    const fields = {
      status: next,
      hours: next === 'Present' ? 8 : next === 'Half Day' ? 4 : 0,
      wage: next === 'Present' ? pay : next === 'Half Day' ? pay / 2 : 0,
    };
    if (!next) await deleteRow('attendance', cur.id);
    else if (cur) await updateRow('attendance', cur.id, fields);
    else await createRow('attendance', { project_id: projectId, task_id: null, worker_id: workerId, date: day, ...fields });
  }

  async function removeFromProject(w) {
    if (!hasProject) return;
    if (!confirm(`Remove ${w.name} from this project? Past attendance and wages are kept.`)) return;
    await updateRow('parties', w.id, { removed_project_ids: [...new Set([...removedIds(w), projectId])] });
  }
  async function addBack(w) {
    await updateRow('parties', w.id, { removed_project_ids: removedIds(w).filter((id) => id !== projectId) });
  }

  const shift = (n) => {
    const d = new Date(weekEnd);
    setWeekEnd(iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)));
  };
  const weekWages = Object.values(marks).reduce((a, m) => a + (m.wage || 0), 0);
  const manDays = Object.values(marks).reduce((a, m) => a + (m.status === 'Present' ? 1 : m.status === 'Half Day' ? 0.5 : 0), 0);

  return (
    <div className="card table-card">
      <div className="table-toolbar">
        {!fixedProject && (
          <select className="input select-sm" value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project">
            {data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <div className="inline-form">
          <button className="btn btn-sm icon-btn" onClick={() => shift(-7)} aria-label="Previous week"><ChevronLeft /></button>
          <span className="count">{days[0]} → {days[6]}</span>
          <button className="btn btn-sm icon-btn" onClick={() => shift(7)} aria-label="Next week" disabled={weekEnd >= todayISO()}><ChevronRight /></button>
        </div>
        <span className="hint">Click a box: P = present, H = half day, A = absent</span>
        {removedWorkers.length > 0 && (
          <button className="btn btn-sm" onClick={() => setShowRemoved((v) => !v)}>Removed ({removedWorkers.length})</button>
        )}
        <span className="count" style={{ marginLeft: 'auto' }}>{manDays} man-days · {money(weekWages)} wages</span>
      </div>
      {showRemoved && removedWorkers.length > 0 && (
        <div style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <span className="muted">No longer shown in this project:</span>
          {removedWorkers.map((w) => (
            <span key={w.id} className="inline-form">
              <span>{w.name}</span>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => addBack(w)}>Add back</button>
            </span>
          ))}
        </div>
      )}
      <div className="table-wrap">
        <table className="att-grid">
          <thead>
            <tr>
              <th style={{ cursor: 'default' }}>Worker</th>
              {days.map((d) => <th key={d} className="right" style={{ textAlign: 'center', cursor: 'default' }}>{DAY[new Date(d).getDay()]}<br /><span className="muted">{d.slice(8)}</span></th>)}
              <th className="right" style={{ cursor: 'default' }}>Days</th>
              <th className="right actions" style={{ cursor: 'default' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {workers.length === 0 && (
              <tr><td colSpan={10} className="muted">No workers on this project.</td></tr>
            )}
            {workers.map((w) => {
              const total = days.reduce((a, d) => { const s = marks[w.id + '|' + d]?.status; return a + (s === 'Present' ? 1 : s === 'Half Day' ? 0.5 : 0); }, 0);
              return (
                <tr key={w.id}>
                  <td className="nowrap">
                    {w.name}
                    {w.designation ? <div className="muted">{w.designation}</div> : null}
                  </td>
                  {days.map((d) => {
                    const s = marks[w.id + '|' + d]?.status;
                    return (
                      <td key={d} className="att">
                        <button className={'att-btn ' + (CODE[s] || '')} onClick={() => cycle(w.id, d)} disabled={d > todayISO()} aria-label={`${w.name} ${d}: ${s || 'not marked'}`}>
                          {CODE[s] || '·'}
                        </button>
                      </td>
                    );
                  })}
                  <td className="right num">{total}</td>
                  <td className="right nowrap row-actions">
                    {hasProject && (
                      <button className="btn btn-ghost icon-btn btn-sm" title="Remove from project" aria-label={`Remove ${w.name} from this project`} onClick={() => removeFromProject(w)}><UserMinus /></button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
