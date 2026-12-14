import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, UserMinus, Users, Search, CalendarDays, IndianRupee, Trash2, AlertCircle } from 'lucide-react';
import { createRow, updateRow, deleteRow } from '../data/db.js';
import { money, todayISO, date } from '../utils/format.js';
import { nextNumber } from '../data/hooks.js';
import { PAY_METHODS } from '../data/domain.js';
import { Drawer, Modal, FormDrawer } from './ui.jsx';
import { initials } from './ProjectHeader.jsx';

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const OFF = ['Absent', 'Paid Leave', 'Week Off']; // the third button: absent, with Paid Leave and Week Off in its menu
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

const STATUS_CODE = { Present: 'P', 'Half Day': 'H', Absent: 'A', 'Paid Leave': 'L', 'Week Off': 'W' };
// Money handed to a worker (advance or wages): a Payment Out to them that is not against a bill.
const isAdvance = (t, workerId, projectId) => t.type === 'Payment Out' && !t.bill_id && t.party_id === workerId && t.project_id === projectId;
const monthShift = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return iso(d).slice(0, 7); };

// One worker's whole month on this project: a calendar of marks, the totals, and Remove from project.
function MonthDrawer({ open, worker, projectId, attendance, transactions, mon, setMon, onPickDay, onAdvance, onClose, onRemove }) {
  if (!open || !worker) return null;
  const [y, m] = mon.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const length = new Date(y, m, 0).getDate();
  const marks = {};
  attendance.filter((a) => a.project_id === projectId && a.worker_id === worker.id && a.date.startsWith(mon)).forEach((a) => (marks[a.date] = a));
  const list = Object.values(marks);
  const n = (s) => list.filter((a) => a.status === s).length;
  const paidDays = n('Present') + n('Half Day') / 2 + n('Paid Leave');
  const wages = list.reduce((a, x) => a + (x.wage || 0), 0);
  const advances = transactions.filter((t) => isAdvance(t, worker.id, projectId) && t.date.startsWith(mon)).sort((a, b) => (a.date < b.date ? -1 : 1));
  const given = advances.reduce((a, t) => a + t.amount, 0);
  const balance = wages - given;
  const cells = [...Array(first.getDay()).fill(null), ...Array.from({ length }, (_, i) => `${mon}-${String(i + 1).padStart(2, '0')}`)];
  const thisMonth = todayISO().slice(0, 7);
  return (
    <Drawer
      open
      title={worker.name}
      subtitle={`${worker.designation || 'Worker'} · attendance on this project`}
      onClose={onClose}
      width={480}
      footer={
        <>
          <button className="btn btn-danger-ghost" onClick={() => onRemove(worker)}><UserMinus /> Remove from project</button>
          <div style={{ flex: 1 }} />
          <button className="btn" onClick={onClose}>Close</button>
        </>
      }
    >
      <div className="month-nav">
        <button className="week-arrow" onClick={() => setMon(monthShift(mon, -1))} aria-label="Previous month"><ChevronLeft /></button>
        <b>{MONTH[m - 1]} {y}</b>
        <button className="week-arrow" onClick={() => setMon(monthShift(mon, 1))} disabled={mon >= thisMonth} aria-label="Next month"><ChevronRight /></button>
      </div>
      <div className="month-grid">
        {DAY.map((d) => <div key={d} className="month-dow">{d}</div>)}
        {cells.map((d, i) => {
          if (!d) return <div key={'e' + i} />;
          const a = marks[d];
          const c = STATUS_CODE[a?.status];
          return (
            <button key={d} className={'month-cell' + (c ? ' ' + c : '')} onClick={() => onPickDay(d)} disabled={d > todayISO()} title={a ? `${a.status}${a.note ? ' · ' + a.note : ''}` : d}>
              <span>{Number(d.slice(8))}</span>
              <b>{c || ''}</b>
            </button>
          );
        })}
      </div>
      <div className="month-stats">
        <div><span>Present</span><b>{n('Present')}</b></div>
        <div><span>Half day</span><b>{n('Half Day')}</b></div>
        <div><span>Absent</span><b>{n('Absent')}</b></div>
        <div><span>Paid leave</span><b>{n('Paid Leave')}</b></div>
        <div><span>Week off</span><b>{n('Week Off')}</b></div>
        <div><span>Paid days</span><b>{paidDays}</b></div>
        <div><span>Wages this month</span><b>{money(wages)}</b></div>
        <div><span>Advance / paid</span><b>{money(given)}</b></div>
        <div><span>{balance < 0 ? 'Extra advance' : 'To pay'}</span><b className={balance < 0 ? 'neg-val' : ''}>{money(Math.abs(balance))}</b></div>
      </div>
      <div className="adv-head"><b>Advance given</b><button type="button" className="btn btn-sm" onClick={() => onAdvance(worker.id)}><IndianRupee /> Give advance</button></div>
      {advances.length === 0 && <p className="muted" style={{ fontSize: 13 }}>No advance in {MONTH[m - 1]}.</p>}
      {advances.map((t) => (
        <div key={t.id} className="adv-row">
          <span>{date(t.date)}<small>{t.payment_method || 'Cash'}{t.description ? ` · ${t.description}` : ''}</small></span>
          <b>{money(t.amount)}</b>
          <button type="button" className="btn btn-ghost icon-btn btn-sm" title="Delete this advance" aria-label="Delete this advance" onClick={() => confirm(`Delete the ${money(t.amount)} advance of ${date(t.date)}? It can be restored from Delete Logs.`) && deleteRow('transactions', t.id)}><Trash2 /></button>
        </div>
      ))}
      <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>P present · H half day · A absent · L paid leave · W week off. Tap a date to open that day.</p>
    </Drawer>
  );
}

// Day sheet: one day at a time. Tap Present / Half Day / Absent for each worker (tap again to clear).
export default function AttendanceSheet({ data, projectId: fixedProject }) {
  const ongoing = data.projects.filter((p) => p.status === 'Ongoing');
  const [projectId, setProjectId] = useState(fixedProject || ongoing[0]?.id || data.projects[0]?.id);
  const [day, setDay] = useState(todayISO());
  const [q, setQ] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [noteEdit, setNoteEdit] = useState(null);
  const [menuFor, setMenuFor] = useState(null);
  const [detail, setDetail] = useState(null); // worker whose month is open
  const [advanceFor, setAdvanceFor] = useState(null); // worker being given an advance
  const [mon, setMon] = useState(todayISO().slice(0, 7));

  useEffect(() => {
    setPickerOpen(false);
    setNoteEdit(null);
    setMenuFor(null);
  }, [projectId, day]);
  useEffect(() => setDetail(null), [projectId]);

  const hasProject = Boolean(projectId);
  const allWorkers = data.parties.filter((p) => p.type === 'Worker');
  const project = data.projects.find((p) => p.id === projectId) || null;
  // Staff are chosen per project: a project with no list yet starts with nobody on it.
  const roster = Array.isArray(project?.worker_ids) ? project.worker_ids : [];
  const workers = allWorkers.filter((w) => roster.includes(w.id));
  const needle = q.trim().toLowerCase();
  const shown = workers.filter((w) => !needle || (w.name || '').toLowerCase().includes(needle));
  const marks = useMemo(() => {
    const m = {};
    data.attendance.filter((a) => a.project_id === projectId && a.date === day).forEach((a) => (m[a.worker_id] = a));
    return m;
  }, [data.attendance, projectId, day]);
  // A worker can't be on two sites at once: who is already working on another project this day.
  const elsewhere = useMemo(() => {
    const m = {};
    data.attendance.filter((a) => a.date === day && a.project_id !== projectId && (a.status === 'Present' || a.status === 'Half Day')).forEach((a) => {
      if (m[a.worker_id]?.status === 'Present') return;
      m[a.worker_id] = { status: a.status, project: data.projects.find((p) => p.id === a.project_id)?.name || 'another project' };
    });
    return m;
  }, [data.attendance, data.projects, projectId, day]);
  // Present elsewhere blocks everything here; half a day elsewhere leaves only the other half.
  // A mark already made here can always be tapped again to clear it.
  const blocked = (workerId, status) => {
    const other = elsewhere[workerId];
    if (!other || marks[workerId]?.status === status) return false;
    return !(other.status === 'Half Day' && status === 'Half Day');
  };

  async function setStatus(workerId, status) {
    const cur = marks[workerId];
    const worker = data.parties.find((p) => p.id === workerId);
    setMenuFor(null);
    if (blocked(workerId, status)) return;
    if (cur?.status === status) { await deleteRow('attendance', cur.id); return; } // tap again to clear
    const pay = dailyWageFor(worker);
    const fields = {
      status, note: null,
      hours: status === 'Present' ? 8 : status === 'Half Day' ? 4 : 0,
      wage: status === 'Present' || status === 'Paid Leave' ? pay : status === 'Half Day' ? pay / 2 : 0, // paid leave is paid; absent and week off are not
    };
    if (cur) await updateRow('attendance', cur.id, fields);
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
    const d = new Date(day);
    const next = iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
    setDay(next > todayISO() ? todayISO() : next);
  };
  const list = workers.map((w) => marks[w.id]).filter(Boolean);
  const count = (s) => list.filter((m) => m.status === s).length;
  const advanceOn = (workerId) => data.transactions.filter((t) => isAdvance(t, workerId, projectId) && t.date === day).reduce((a, t) => a + t.amount, 0);
  const dayAdvance = workers.reduce((a, w) => a + advanceOn(w.id), 0);
  const cashAccount = data.bank_accounts.find((b) => b.type === 'Cash') || data.bank_accounts[0];
  const reasonFor = (workerId) => {
    const m = marks[workerId];
    const worker = data.parties.find((p) => p.id === workerId);
    setMenuFor(null);
    setNoteEdit({ workerId, name: worker?.name || 'Worker', date: day, rowId: m?.id ?? null, note: m?.note || '' });
  };
  const wages = list.reduce((a, m) => a + (m.wage || 0), 0);
  const dt = new Date(day);
  const isToday = day === todayISO();

  return (
    <div className="card table-card">
      <div className="table-toolbar">
        {!fixedProject && (
          <select className="input select-sm" value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project">
            {data.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <div className="week-nav">
          <button className="week-arrow" onClick={() => shift(-1)} aria-label="Previous day"><ChevronLeft /></button>
          <div className="week-chip" title={day}><b>{String(dt.getDate()).padStart(2, '0')}</b><span>{DAY[dt.getDay()]}{isToday ? ' · Today' : ''}</span></div>
          <button className="week-arrow" onClick={() => shift(1)} aria-label="Next day" disabled={day >= todayISO()}><ChevronRight /></button>
          <label className="week-cal" title="Pick a date">
            <CalendarDays />
            <span>{MONTH[dt.getMonth()]} {String(dt.getFullYear()).slice(2)}</span>
            <input type="date" max={todayISO()} value={day} onClick={(e) => e.target.showPicker?.()} onChange={(e) => e.target.value && setDay(e.target.value > todayISO() ? todayISO() : e.target.value)} aria-label="Go to date" />
          </label>
        </div>
        {hasProject && (
          <button className="btn btn-sm" onClick={() => setPickerOpen(true)}><Users /> Select staff</button>
        )}
        <label className="search staff-search" style={{ flex: '1 1 160px', minWidth: 140 }}>
          <Search />
          <input className="input" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <span className="count day-count" style={{ marginLeft: 'auto' }}>
          <b>{count('Present')} Present</b> · {count('Half Day')} Half day · {count('Absent')} Absent · {count('Paid Leave')} Paid leave · {count('Week Off')} Week off · {money(wages)} wages · {money(dayAdvance)} advance
        </span>
      </div>
      <div className="day-list">
        {workers.length === 0 && <div className="staff-empty">No staff on this project yet. Use Select staff to add workers.</div>}
        {workers.length > 0 && shown.length === 0 && <div className="staff-empty">No workers match.</div>}
        {shown.map((w) => {
          const m = marks[w.id];
          const s = m?.status;
          const other = elsewhere[w.id];
          return (
            <div key={w.id} className={'day-row' + (other ? ' busy' : '')}>
              <span className="party-avatar">{initials(w.name)}</span>
              <div className="grow">
                <button type="button" className="day-name" onClick={() => { setDetail(w.id); setMon(day.slice(0, 7)); }} title="Open this month's attendance">{w.name}</button>
                {other && <div className="busy-tag"><AlertCircle size={13} /> {other.status === 'Present' ? 'Present' : 'Half day'} in {other.project}</div>}
                <div className="staff-meta">{w.designation || 'Worker'}{OFF.includes(s) && s !== 'Absent' ? ` · ${s}` : ''}{s === 'Absent' && m?.note ? ` · ${m.note}` : ''}{m?.wage ? ` · ${money(m.wage)}` : ''}{advanceOn(w.id) > 0 ? <b className="adv-tag"> · Advance {money(advanceOn(w.id))}</b> : null}</div>
              </div>
              <div className="day-btns">
                <button type="button" className="day-btn adv" onClick={() => setAdvanceFor(w.id)} aria-label={`${w.name}: give advance`}><IndianRupee size={13} /> Advance</button>
                {[['Present', 'Present', 'P'], ['Half Day', 'Half day', 'H']].map(([st, label, c]) => (
                  <button key={st} className={'day-btn ' + c + (s === st ? ' on' : '')} onClick={() => setStatus(w.id, st)} disabled={day > todayISO() || blocked(w.id, st)} aria-pressed={s === st} aria-label={`${w.name}: ${label}`}>{label}</button>
                ))}
                <span className="day-split">
                  <button className={'day-btn A' + (OFF.includes(s) ? ' on' : '')} onClick={() => setStatus(w.id, OFF.includes(s) ? s : 'Absent')} disabled={day > todayISO() || blocked(w.id, OFF.includes(s) ? s : 'Absent')} aria-pressed={OFF.includes(s)} aria-label={`${w.name}: ${OFF.includes(s) ? s : 'Absent'}`}>{OFF.includes(s) ? s : 'Absent'}</button>
                  <button className={'day-btn A day-caret' + (OFF.includes(s) ? ' on' : '')} onClick={() => setMenuFor(menuFor === w.id ? null : w.id)} disabled={day > todayISO() || (!!other && !OFF.includes(s))} aria-label={`${w.name}: more options`} aria-expanded={menuFor === w.id}><ChevronDown size={14} /></button>
                  {menuFor === w.id && (
                    <div className="day-menu">
                      {OFF.map((o) => <button key={o} className={s === o ? 'on' : ''} disabled={blocked(w.id, o)} onClick={() => setStatus(w.id, o)}>{o}</button>)}
                      {s === 'Absent' && <button onClick={() => reasonFor(w.id)}>{m?.note ? 'Edit reason' : 'Add reason'}</button>}
                    </div>
                  )}
                </span>
              </div>
              <button className="btn btn-ghost icon-btn btn-sm" title="Remove from project" aria-label={`Remove ${w.name} from this project`} onClick={() => removeFromProject(w)}><UserMinus /></button>
            </div>
          );
        })}
      </div>
      <MonthDrawer
        open={!!detail}
        worker={workers.find((w) => w.id === detail) || data.parties.find((p) => p.id === detail)}
        projectId={projectId}
        attendance={data.attendance}
        transactions={data.transactions}
        onAdvance={setAdvanceFor}
        mon={mon}
        setMon={setMon}
        onPickDay={(d) => { setDay(d); setDetail(null); }}
        onClose={() => setDetail(null)}
        onRemove={async (w) => { await removeFromProject(w); setDetail(null); }}
      />
      {advanceFor && (
        <FormDrawer
          open
          title={`Advance to ${data.parties.find((p) => p.id === advanceFor)?.name || 'worker'}`}
          subtitle="Saved as a Payment Out to this worker on this project"
          initial={{ amount: '', date: day, payment_method: 'Cash', bank_account_id: cashAccount?.id, description: 'Advance' }}
          fields={[
            { key: 'amount', label: 'Amount', type: 'money', required: true, half: true },
            { key: 'date', label: 'Date', type: 'date', required: true, half: true },
            { key: 'payment_method', label: 'Method', type: 'select', options: PAY_METHODS, half: true },
            { key: 'bank_account_id', label: 'From account', type: 'select', half: true, options: data.bank_accounts.map((b) => ({ value: b.id, label: b.name })) },
            { key: 'description', label: 'Note' },
          ]}
          submitLabel="Give advance"
          onClose={() => setAdvanceFor(null)}
          onSubmit={(x) => createRow('transactions', {
            ...x, amount: Number(x.amount), subtotal: Number(x.amount), txn_no: nextNumber(data.transactions, 'txn_no', 'CB'), type: 'Payment Out', category: 'Payment', party_id: advanceFor, project_id: projectId,
            created_at: new Date().toISOString(), created_by: data.users?.[0]?.id, items: [], tax: 0, discount: 0, retention: 0, deduction: 0, settled_amount: 0, status: null,
          })}
        />
      )}
      {pickerOpen && <StaffPicker key={projectId} projectId={projectId} workers={allWorkers} roster={roster} onClose={() => setPickerOpen(false)} onSaved={() => setPickerOpen(false)} />}
      <Modal
        open={!!noteEdit}
        title="Reason for absence (optional)"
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
