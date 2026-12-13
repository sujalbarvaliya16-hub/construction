import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, UserMinus, Users, Search, CalendarDays } from 'lucide-react';
import { createRow, updateRow, deleteRow } from '../data/db.js';
import { money, todayISO } from '../utils/format.js';
import { Drawer, Modal } from './ui.jsx';
import { initials } from './ProjectHeader.jsx';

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
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const part = (d) => ({ day: d.slice(8), mon: MONTH[Number(d.slice(5, 7)) - 1], year: d.slice(0, 4) });
// "07 – 13" over "Dec 2026"; across two months "28 Nov – 04 Dec" over "2026".
function weekLabel(first, last) {
  const a = part(first), b = part(last);
  if (a.mon === b.mon && a.year === b.year) return { top: `${a.day} – ${b.day}`, bottom: `${b.mon} ${b.year}` };
  return { top: `${a.day} ${a.mon} – ${b.day} ${b.mon}`, bottom: a.year === b.year ? b.year : `${a.year} – ${b.year}` };
}

function StaffPicker({ projectId, workers, roster, onClose, onSaved }) {
  const [checked, setChecked] = useState(() => new Set(roster.filter((id) => workers.some((w) => w.id === id))));
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);

  const needle = q.trim().toLowerCase();
  const list = workers.filter((w) => {
    if (!needle) return true;
    return (w.name || '').toLowerCase().includes(needle) || (w.designation || '').toLowerCase().includes(needle);
  });

  function toggle(id) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    const allVisible = list.every((w) => checked.has(w.id));
    setChecked((prev) => {
      const next = new Set(prev);
      if (allVisible) list.forEach((w) => next.delete(w.id));
      else list.forEach((w) => next.add(w.id));
      return next;
    });
  }

  async function save() {
    setSaving(true);
    try {
      const ids = workers.filter((w) => checked.has(w.id)).map((w) => w.id);
      await updateRow('projects', projectId, { worker_ids: ids });
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  const allChecked = list.length > 0 && list.every((w) => checked.has(w.id));

  return (
    <Drawer
      open
      title="Select site staff payroll"
      subtitle={`${checked.size} of ${workers.length} selected`}
      onClose={onClose}
      width={480}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <div style={{ flex: 1 }} />
          <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
        </>
      }
    >
      <label className="search staff-search" style={{ width: '100%', display: 'flex' }}>
        <Search />
        <input className="input" placeholder="Search workers" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span className="muted">{list.length} workers</span>
        <button className="btn btn-sm" onClick={toggleAll}>{allChecked ? 'None' : 'All'}</button>
      </div>
      <div className="staff-list">
        {list.map((w) => (
          <label key={w.id} className="staff-row">
            <input type="checkbox" checked={checked.has(w.id)} onChange={() => toggle(w.id)} />
            <span className="party-avatar">{initials(w.name)}</span>
            <span className="grow">
              <span style={{ display: 'block', fontWeight: 600 }}>{w.name}</span>
              <span className="staff-meta">{w.designation || 'Worker'}</span>
            </span>
            <span className="staff-pay">{w.salary_type || 'Daily'}</span>
          </label>
        ))}
        {list.length === 0 && <div className="staff-empty">No workers match.</div>}
      </div>
    </Drawer>
  );
}

// Week sheet: click a cell to cycle Present → Half day → Absent → blank.
export default function AttendanceSheet({ data, projectId: fixedProject }) {
  const ongoing = data.projects.filter((p) => p.status === 'Ongoing');
  const [projectId, setProjectId] = useState(fixedProject || ongoing[0]?.id || data.projects[0]?.id);
  const [weekEnd, setWeekEnd] = useState(todayISO());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [noteEdit, setNoteEdit] = useState(null);

  useEffect(() => {
    setPickerOpen(false);
    setNoteEdit(null);
  }, [projectId]);

  const days = useMemo(() => {
    const end = new Date(weekEnd);
    return Array.from({ length: 7 }, (_, i) => iso(new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6 + i)));
  }, [weekEnd]);

  const hasProject = Boolean(projectId);
  const allWorkers = data.parties.filter((p) => p.type === 'Worker');
  const project = data.projects.find((p) => p.id === projectId) || null;
  // Staff are chosen per project: a project with no list yet starts with nobody on it.
  const roster = Array.isArray(project?.worker_ids) ? project.worker_ids : [];
  const workers = allWorkers.filter((w) => roster.includes(w.id));
  const marks = useMemo(() => {
    const m = {};
    data.attendance.filter((a) => a.project_id === projectId && days.includes(a.date)).forEach((a) => (m[a.worker_id + '|' + a.date] = a));
    return m;
  }, [data.attendance, projectId, days]);

  async function cycle(workerId, day) {
    const cur = marks[workerId + '|' + day];
    const worker = data.parties.find((p) => p.id === workerId);
    const next = NEXT[cur?.status || ''];
    if (cur?.status === 'Absent') {
      setNoteEdit({ workerId, name: worker?.name || 'Worker', date: day, rowId: cur.id, note: cur.note || '' });
      return;
    }
    if (next === 'Absent') {
      setNoteEdit({ workerId, name: worker?.name || 'Worker', date: day, rowId: cur?.id ?? null, note: '' });
      return;
    }
    const pay = dailyWageFor(worker);
    const fields = { status: next, hours: next === 'Present' ? 8 : next === 'Half Day' ? 4 : 0, wage: next === 'Present' ? pay : next === 'Half Day' ? pay / 2 : 0, note: null };
    if (!next) await deleteRow('attendance', cur.id);
    else if (cur) await updateRow('attendance', cur.id, fields);
    else await createRow('attendance', { project_id: projectId, task_id: null, worker_id: workerId, date: day, ...fields });
  }

  async function saveAbsence() {
    if (!noteEdit) return;
    const note = noteEdit.note.trim() || null;
    const fields = { status: 'Absent', hours: 0, wage: 0, note };
    if (noteEdit.rowId) await updateRow('attendance', noteEdit.rowId, fields);
    else await createRow('attendance', { project_id: projectId, task_id: null, worker_id: noteEdit.workerId, date: noteEdit.date, ...fields });
    setNoteEdit(null);
  }
  async function clearAbsence() {
    if (noteEdit?.rowId) await deleteRow('attendance', noteEdit.rowId);
    setNoteEdit(null);
  }

  async function removeFromProject(w) {
    if (!hasProject) return;
    if (!confirm(`Remove ${w.name} from this project? Past attendance and wages are kept.`)) return;
    const allIds = allWorkers.map((x) => x.id);
    const ids = [...new Set(roster.filter((id) => id !== w.id))].filter((id) => allIds.includes(id));
    await updateRow('projects', projectId, { worker_ids: ids });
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
        <div className="week-nav">
          <button className="week-arrow" onClick={() => shift(-7)} aria-label="Previous week"><ChevronLeft /></button>
          <div className="week-chip" title={`${days[0]} to ${days[6]}`}><b>{weekLabel(days[0], days[6]).top}</b><span>{weekLabel(days[0], days[6]).bottom}</span></div>
          <button className="week-arrow" onClick={() => shift(7)} aria-label="Next week" disabled={weekEnd >= todayISO()}><ChevronRight /></button>
          <label className="week-cal" title="Pick a date">
            <CalendarDays />
            <span>{part(days[6]).mon}</span>
            <input type="date" max={todayISO()} value={weekEnd} onClick={(e) => e.target.showPicker?.()} onChange={(e) => e.target.value && setWeekEnd(e.target.value > todayISO() ? todayISO() : e.target.value)} aria-label="Go to date" />
          </label>
        </div>
        {hasProject && (
          <button className="btn btn-sm" onClick={() => setPickerOpen(true)}><Users /> Select staff</button>
        )}
        <span className="hint">Click a box: P = present, H = half day, A = absent</span>
        <span className="count" style={{ marginLeft: 'auto' }}>{manDays} man-days · {money(weekWages)} wages</span>
      </div>
      <div className="table-wrap">
        <table className="att-grid">
          <thead>
            <tr>
              <th style={{ cursor: 'default' }}>Worker</th>
              {days.map((d) => <th key={d} className="right" style={{ textAlign: 'center', cursor: 'default' }}>{DAY[new Date(d).getDay()]}<br /><span className="muted">{d.slice(8)}{(d === days[0] || d.slice(8) === '01') ? ' ' + part(d).mon : ''}</span></th>)}
              <th className="right" style={{ cursor: 'default' }}>Days</th>
              <th className="right actions" style={{ cursor: 'default' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {workers.length === 0 && (
              <tr><td colSpan={10} className="muted">No staff on this project yet. Use Select staff to add workers.</td></tr>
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
                    const m = marks[w.id + '|' + d];
                    const s = m?.status;
                    return (
                      <td key={d} className="att">
                        <button className={'att-btn ' + (CODE[s] || '') + (s === 'Absent' && m?.note ? ' has-note' : '')} title={s === 'Absent' ? (m.note || 'Absent') : undefined} onClick={() => cycle(w.id, d)} disabled={d > todayISO()} aria-label={`${w.name} ${d}: ${s || 'not marked'}`}>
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
      {pickerOpen && <StaffPicker key={projectId} projectId={projectId} workers={allWorkers} roster={roster} onClose={() => setPickerOpen(false)} onSaved={() => setPickerOpen(false)} />}
      <Modal
        open={!!noteEdit}
        title="Why absent?"
        subtitle={noteEdit ? `${noteEdit.name} · ${noteEdit.date}` : ''}
        width={460}
        onClose={() => setNoteEdit(null)}
        footer={
          <>
            {noteEdit?.rowId ? <button className="btn btn-ghost" onClick={clearAbsence}>Clear</button> : null}
            <div style={{ flex: 1 }} />
            <button className="btn" onClick={() => setNoteEdit(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={saveAbsence}>Save</button>
          </>
        }
      >
        {noteEdit && (
          <>
            <div className="inline-form" style={{ marginBottom: 10 }}>
              {['Sick', 'Personal', 'No show'].map((r) => (
                <button key={r} type="button" className="btn btn-sm" onClick={() => setNoteEdit((n) => ({ ...n, note: r }))}>{r}</button>
              ))}
            </div>
            <textarea className="input" rows={3} autoFocus placeholder="e.g. sick leave, family function, no transport" value={noteEdit.note} onChange={(e) => setNoteEdit((n) => ({ ...n, note: e.target.value }))} />
          </>
        )}
      </Modal>
    </div>
  );
}
