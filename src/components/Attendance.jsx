import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { createRow, updateRow, deleteRow } from '../data/db.js';
import { money, todayISO } from '../utils/format.js';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const NEXT = { '': 'Present', Present: 'Half Day', 'Half Day': 'Absent', Absent: '' };
const CODE = { Present: 'P', 'Half Day': 'H', Absent: 'A' };
export const DAILY_WAGE = 650;

const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

// Week sheet: click a cell to cycle Present → Half day → Absent → blank.
export default function AttendanceSheet({ data, projectId: fixedProject }) {
  const ongoing = data.projects.filter((p) => p.status === 'Ongoing');
  const [projectId, setProjectId] = useState(fixedProject || ongoing[0]?.id || data.projects[0]?.id);
  const [weekEnd, setWeekEnd] = useState(todayISO());

  const days = useMemo(() => {
    const end = new Date(weekEnd);
    return Array.from({ length: 7 }, (_, i) => iso(new Date(end.getFullYear(), end.getMonth(), end.getDate() - 6 + i)));
  }, [weekEnd]);

  const workers = data.parties.filter((p) => p.type === 'Worker');
  const marks = useMemo(() => {
    const m = {};
    data.attendance.filter((a) => a.project_id === projectId && days.includes(a.date)).forEach((a) => (m[a.worker_id + '|' + a.date] = a));
    return m;
  }, [data.attendance, projectId, days]);

  async function cycle(workerId, day) {
    const cur = marks[workerId + '|' + day];
    const next = NEXT[cur?.status || ''];
    const fields = { status: next, hours: next === 'Present' ? 8 : next === 'Half Day' ? 4 : 0, wage: next === 'Present' ? DAILY_WAGE : next === 'Half Day' ? DAILY_WAGE / 2 : 0 };
    if (!next) await deleteRow('attendance', cur.id);
    else if (cur) await updateRow('attendance', cur.id, fields);
    else await createRow('attendance', { project_id: projectId, task_id: null, worker_id: workerId, date: day, ...fields });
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
        <span className="count" style={{ marginLeft: 'auto' }}>{manDays} man-days · {money(weekWages)} wages</span>
      </div>
      <div className="table-wrap">
        <table className="att-grid">
          <thead>
            <tr>
              <th style={{ cursor: 'default' }}>Worker</th>
              {days.map((d) => <th key={d} className="right" style={{ textAlign: 'center', cursor: 'default' }}>{DAY[new Date(d).getDay()]}<br /><span className="muted">{d.slice(8)}</span></th>)}
              <th className="right" style={{ cursor: 'default' }}>Days</th>
            </tr>
          </thead>
          <tbody>
            {workers.map((w) => {
              const total = days.reduce((a, d) => { const s = marks[w.id + '|' + d]?.status; return a + (s === 'Present' ? 1 : s === 'Half Day' ? 0.5 : 0); }, 0);
              return (
                <tr key={w.id}>
                  <td className="nowrap">{w.name}</td>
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
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
