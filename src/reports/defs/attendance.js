// Attendance & payroll reports (the list Onsite has under Report → Attendance). Built from the attendance
// sheet (present / half day / absent, hours and wage per worker per day) and the payments made to workers.
import { nameOf } from '../common.js';
import { sum, groupSum, groupPair, byMonth, SOURCE_DATE, SOURCE_PROJECT } from '../engine.js';
import { downloadPaySlips } from '../../utils/payslip.js';

const col = (key, label, type = 'text', o = {}) => ({ key, label, type, ...o });
// users, cost codes and bank accounts name the columns of the payments listed under "All entries".
const T = ['transactions', 'projects', 'parties', 'attendance', 'users', 'cost_codes', 'bank_accounts'];
const fDate = { key: 'date', label: 'Date', type: 'date' };
const fProject = { key: 'project', label: 'Project', type: 'select' };
const fWorker = { key: 'worker', label: 'Worker', type: 'select' };
const fMonth = { key: 'month', label: 'Month', type: 'select' };
const fStatus = { key: 'status', label: 'Status', type: 'select' };
const fRole = { key: 'designation', label: 'Role', type: 'select' };

const SHIFT = 8;
const days = (a) => (a.status === 'Present' || a.status === 'Paid Leave' ? 1 : a.status === 'Half Day' ? 0.5 : 0);
const WAGE_PAY = ['Payment Out', 'Other Expense'];

// One row per attendance mark, with the worker and project filled in.
function marks(d) {
  return (d.attendance || []).map((a) => {
    const w = d.partiesById[a.worker_id] || {};
    const shift = Number(w.shift_hours) || SHIFT;
    const hours = a.hours || 0;
    return {
      date: a.date, month: a.date.slice(0, 7), worker_id: a.worker_id, worker: w.name || '—', party_id: w.pid, designation: w.designation || '',
      project: nameOf(d.projectsById, a.project_id), status: a.status, days: days(a), hours, shift,
      ot: Math.max(0, hours - shift), wage: a.wage || 0, note: a.note || '',
    };
  });
}

// Wages paid to a worker (not against a bill), grouped by worker|month.
function paidByWorkerMonth(d) {
  const m = {};
  d.transactions.filter((t) => WAGE_PAY.includes(t.type) && !(t.type === 'Payment Out' && t.bill_id) && d.partiesById[t.party_id]?.type === 'Worker').forEach((t) => {
    const k = d.partiesById[t.party_id].name + '|' + t.date.slice(0, 7);
    m[k] = (m[k] || 0) + t.amount;
  });
  return m;
}

// worker x month (x project) summary of the marks
function monthly(d, byProject) {
  const m = {};
  marks(d).forEach((r) => {
    const k = r.worker + '|' + r.month + (byProject ? '|' + r.project : '');
    const x = (m[k] = m[k] || { worker_id: r.worker_id, worker: r.worker, party_id: r.party_id, designation: r.designation, month: r.month, date: r.month + '-01', project: byProject ? r.project : '', present: 0, half: 0, absent: 0, leave: 0, off: 0, days: 0, hours: 0, ot: 0, wage: 0 });
    if (r.status === 'Present') x.present++; else if (r.status === 'Half Day') x.half++; else if (r.status === 'Paid Leave') x.leave++; else if (r.status === 'Week Off') x.off++; else x.absent++;
    x.days += r.days; x.hours += r.hours; x.ot += r.ot; x.wage += r.wage;
  });
  return Object.values(m);
}

// "All entries" on the salary reports: every attendance day and every payment behind the rows.
const salaryEntries = {
  entryColumns: [col('date', 'Date', 'date'), col('txn_type', 'Entry'), col('party', 'Worker'), col('role', 'Role'), col('project', 'Project'), col('status', 'Status', 'status'),
    col('wage', 'Wage', 'money', { total: true }), col('paid', 'Paid', 'money', { total: true }), col('payment_method', 'Mode'), col('txn_no', 'No.', 'text', { hidden: true }), col('note', 'Note')],
  entries: (d, rows) => {
    const keys = new Set(rows.map((r) => r.worker_id + '|' + (r.month || '')));
    const wanted = (id, day) => keys.has(id + '|' + day.slice(0, 7)) || keys.has(id + '|');
    return [
      ...(d.attendance || []).filter((a) => wanted(a.worker_id, a.date)).map((a) => ({ type: 'Attendance', date: a.date, project_id: a.project_id, party_id: a.worker_id, status: a.status, amount: a.wage || 0, wage: a.wage || 0, description: a.note })),
      ...d.transactions.filter((t) => WAGE_PAY.includes(t.type) && !(t.type === 'Payment Out' && t.bill_id) && wanted(t.party_id, t.date)).map((t) => ({ ...t, status: null, paid: t.amount })),
    ];
  },
  // A4 pay slip for the worker on a row, or for every row shown.
  rowAction: { label: 'Pay slip', run: (d, r) => downloadPaySlips(d, [{ workerId: r.worker_id, month: r.month }]) },
  allAction: { label: 'Pay slips (A4)', run: (d, rows) => downloadPaySlips(d, rows.map((r) => ({ workerId: r.worker_id, month: r.month }))) },
};

const wageCards = (rows) => [
  { label: 'Paid days', value: sum(rows, 'days'), format: 'number' },
  { label: 'Wages earned', value: sum(rows, 'wage'), format: 'money' },
  { label: 'Workers', value: new Set(rows.map((r) => r.worker)).size, format: 'number' },
];

export const attendanceReports = [
  {
    id: 'attendance-salary', group: 'payroll', title: 'Attendance & Salary Report',
    description: 'Each worker, month by month: days present, half days, absent, hours, wages earned, wages paid and what is left to pay.',
    tables: T,
    build: (d) => { const paid = paidByWorkerMonth(d); return monthly(d, false).map((r) => ({ ...r, paid: paid[r.worker + '|' + r.month] || 0, balance: r.wage - (paid[r.worker + '|' + r.month] || 0) })); },
    columns: [col('month', 'Month'), col('worker', 'Worker'), col('designation', 'Role'), col('present', 'Present', 'number', { total: true }), col('half', 'Half day', 'number', { total: true }),
      col('absent', 'Absent', 'number', { total: true }), col('leave', 'Paid leave', 'number', { total: true }), col('off', 'Week off', 'number', { total: true }), col('days', 'Paid days', 'number', { total: true }), col('hours', 'Hours', 'number', { total: true }),
      col('wage', 'Wages earned', 'money', { total: true }), col('paid', 'Paid', 'money', { total: true }), col('balance', 'Balance', 'money', { total: true, signed: true })],
    filters: [SOURCE_DATE, SOURCE_PROJECT, fWorker, fRole, fMonth], defaultSort: { key: 'month', dir: 'desc' }, ...salaryEntries,
    cards: (rows) => [...wageCards(rows), { label: 'Paid', value: sum(rows, 'paid'), format: 'money', tone: 'positive' }, { label: 'Balance', value: sum(rows, 'balance'), format: 'money', signed: true }],
    charts: (rows) => [{ title: 'Earned vs paid by month', kind: 'pair', format: 'money', legend: ['Earned', 'Paid'], items: groupPair([...rows].sort((a, b) => (a.month < b.month ? -1 : 1)), 'month', 'wage', 'paid', 12) }],
  },
  {
    id: 'ot-shift', group: 'payroll', title: 'OT & Shift Report',
    description: 'Hours worked against each worker’s shift, and the overtime hours beyond it.',
    tables: T, build: marks,
    columns: [col('date', 'Date', 'date'), col('worker', 'Worker'), col('project', 'Project'), col('status', 'Status', 'status'), col('shift', 'Shift hours', 'number'),
      col('hours', 'Hours worked', 'number', { total: true }), col('ot', 'OT hours', 'number', { total: true })],
    filters: [fDate, fProject, fWorker, fStatus], defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [{ label: 'Hours worked', value: sum(rows, 'hours'), format: 'number' }, { label: 'OT hours', value: sum(rows, 'ot'), format: 'number' }, { label: 'Entries with OT', value: rows.filter((r) => r.ot > 0).length, format: 'number' }],
    charts: (rows) => [{ title: 'OT hours by worker', kind: 'bars', format: 'number', items: groupSum(rows, 'worker', 'ot') }],
  },
  {
    id: 'company-attendance', group: 'payroll', title: 'Company Attendance',
    description: 'Day by day across all projects: how many workers were present, on half day or absent, and the wages for the day.',
    tables: T,
    build: (d) => {
      const m = {};
      marks(d).forEach((r) => {
        const x = (m[r.date] = m[r.date] || { date: r.date, present: 0, half: 0, absent: 0, marked: 0, hours: 0, wage: 0 });
        if (r.status === 'Present') x.present++; else if (r.status === 'Half Day') x.half++; else x.absent++;
        x.marked++; x.hours += r.hours; x.wage += r.wage;
      });
      return Object.values(m);
    },
    columns: [col('date', 'Date', 'date'), col('present', 'Present', 'number', { total: true }), col('half', 'Half day', 'number', { total: true }), col('absent', 'Absent', 'number', { total: true }),
      col('marked', 'Marked', 'number', { total: true }), col('hours', 'Hours', 'number', { total: true }), col('wage', 'Wages', 'money', { total: true })],
    filters: [fDate, SOURCE_PROJECT], defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [{ label: 'Present', value: sum(rows, 'present'), format: 'number', tone: 'positive' }, { label: 'Half day', value: sum(rows, 'half'), format: 'number' }, { label: 'Absent', value: sum(rows, 'absent'), format: 'number', tone: 'negative' }, { label: 'Wages', value: sum(rows, 'wage'), format: 'money' }],
    charts: (rows) => [{ title: 'Wages by month', kind: 'columns', format: 'money', items: byMonth(rows, 'date', 'wage') }],
  },
  {
    id: 'staff-salary-slip', group: 'payroll', title: 'Staff Monthly Salary Slip',
    description: 'One slip per worker per month: days, wages earned, advance or wages paid in that month and the net payable.',
    tables: T,
    build: (d) => { const paid = paidByWorkerMonth(d); return monthly(d, false).map((r) => { const p = paid[r.worker + '|' + r.month] || 0; return { ...r, paid: p, net: r.wage - p }; }); },
    columns: [col('month', 'Month'), col('worker', 'Worker'), col('party_id', 'ID', 'text', { hidden: true }), col('designation', 'Role'), col('present', 'Present', 'number'), col('half', 'Half day', 'number'),
      col('absent', 'Absent', 'number'), col('leave', 'Paid leave', 'number'), col('days', 'Paid days', 'number', { total: true }), col('wage', 'Gross wages', 'money', { total: true }), col('paid', 'Advance / paid', 'money', { total: true }),
      col('net', 'Net payable', 'money', { total: true, signed: true })],
    filters: [SOURCE_DATE, SOURCE_PROJECT, fWorker, fRole, fMonth], defaultSort: { key: 'month', dir: 'desc' }, ...salaryEntries,
    cards: (rows) => [{ label: 'Gross wages', value: sum(rows, 'wage'), format: 'money' }, { label: 'Advance / paid', value: sum(rows, 'paid'), format: 'money' }, { label: 'Net payable', value: sum(rows, 'net'), format: 'money', signed: true }],
    charts: (rows) => [{ title: 'Net payable by worker', kind: 'bars', format: 'money', items: groupSum(rows, 'worker', 'net') }],
  },
  {
    id: 'staff-salary', group: 'payroll', title: 'Staff Salary Report',
    description: 'Each worker’s pay rate, days worked, wages earned and what has been paid so far.',
    tables: T,
    build: (d) => {
      const earned = {}, dayCount = {}, hrs = {};
      (d.attendance || []).forEach((a) => { earned[a.worker_id] = (earned[a.worker_id] || 0) + (a.wage || 0); dayCount[a.worker_id] = (dayCount[a.worker_id] || 0) + days(a); hrs[a.worker_id] = (hrs[a.worker_id] || 0) + (a.hours || 0); });
      return d.parties.filter((p) => p.type === 'Worker').map((p) => {
        const paid = d.transactions.filter((t) => t.party_id === p.id && WAGE_PAY.includes(t.type) && !(t.type === 'Payment Out' && t.bill_id)).reduce((s, t) => s + t.amount, 0);
        return { worker_id: p.id, worker: p.name, party_id: p.pid, designation: p.designation || '', salary_type: p.salary_type || 'Daily', rate: Number(p.salary_amount) || 0, days: dayCount[p.id] || 0, hours: hrs[p.id] || 0, wage: earned[p.id] || 0, paid, balance: (earned[p.id] || 0) - paid };
      }).filter((r) => !d.scoped || r.days || r.wage || r.paid);
    },
    columns: [col('worker', 'Worker'), col('party_id', 'ID', 'text', { hidden: true }), col('designation', 'Role'), col('salary_type', 'Pay type'), col('rate', 'Rate', 'money'), col('days', 'Paid days', 'number', { total: true }),
      col('hours', 'Hours', 'number', { total: true }), col('wage', 'Wages earned', 'money', { total: true }), col('paid', 'Paid', 'money', { total: true }), col('balance', 'Balance', 'money', { total: true, signed: true })],
    filters: [SOURCE_DATE, SOURCE_PROJECT, fWorker, fRole], defaultSort: { key: 'wage', dir: 'desc' }, ...salaryEntries,
    cards: (rows) => [...wageCards(rows), { label: 'Paid', value: sum(rows, 'paid'), format: 'money', tone: 'positive' }],
    charts: (rows) => [{ title: 'Earned vs paid', kind: 'pair', format: 'money', legend: ['Earned', 'Paid'], items: groupPair(rows, 'worker', 'wage', 'paid') }],
  },
  {
    id: 'staff-punch', group: 'payroll', title: 'Staff Punch Report',
    description: 'Every attendance mark with its hours. This app records the day’s status and hours, not clock-in and clock-out times.',
    tables: T, build: marks,
    columns: [col('date', 'Date', 'date'), col('worker', 'Worker'), col('project', 'Project'), col('status', 'Status', 'status'), col('hours', 'Hours', 'number', { total: true }), col('note', 'Note')],
    filters: [fDate, fProject, fWorker, fStatus], defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [{ label: 'Marks', value: rows.length, format: 'number' }, { label: 'Hours', value: sum(rows, 'hours'), format: 'number' }, { label: 'Absent', value: rows.filter((r) => r.status === 'Absent').length, format: 'number', tone: 'negative' }],
    charts: (rows) => [{ title: 'Hours by project', kind: 'bars', format: 'number', items: groupSum(rows, 'project', 'hours') }],
  },
  {
    id: 'attendance-register', group: 'payroll', title: 'Attendance Register',
    description: 'The full register: every day marked for every worker, with status, hours, wage and absence reason.',
    tables: T, build: marks,
    columns: [col('date', 'Date', 'date'), col('worker', 'Worker'), col('designation', 'Role', 'text', { hidden: true }), col('project', 'Project'), col('status', 'Status', 'status'), col('days', 'Paid day', 'number', { total: true }),
      col('hours', 'Hours', 'number', { total: true }), col('wage', 'Wage', 'money', { total: true }), col('note', 'Reason / note')],
    filters: [fDate, fProject, fWorker, fStatus], defaultSort: { key: 'date', dir: 'desc' },
    cards: wageCards,
    charts: (rows) => [{ title: 'Wages by project', kind: 'bars', format: 'money', items: groupSum(rows, 'project', 'wage') }],
  },
  {
    id: 'staff-hours', group: 'payroll', title: 'Staff Working Hours Analysis',
    description: 'Days worked, total hours, average hours a day and overtime for each worker.',
    tables: T,
    build: (d) => {
      const m = {};
      marks(d).filter((r) => r.status === 'Present' || r.status === 'Half Day').forEach((r) => {
        const x = (m[r.worker] = m[r.worker] || { worker: r.worker, party_id: r.party_id, marks: 0, days: 0, hours: 0, ot: 0 });
        x.marks++; x.days += r.days; x.hours += r.hours; x.ot += r.ot;
      });
      return Object.values(m).map((x) => ({ ...x, avg: x.marks ? x.hours / x.marks : 0 }));
    },
    columns: [col('worker', 'Worker'), col('marks', 'Days attended', 'number', { total: true }), col('days', 'Paid days', 'number', { total: true }), col('hours', 'Total hours', 'number', { total: true }),
      col('avg', 'Avg hours / day', 'number'), col('ot', 'OT hours', 'number', { total: true })],
    filters: [SOURCE_DATE, SOURCE_PROJECT, fWorker], defaultSort: { key: 'hours', dir: 'desc' },
    cards: (rows) => [{ label: 'Total hours', value: sum(rows, 'hours'), format: 'number' }, { label: 'OT hours', value: sum(rows, 'ot'), format: 'number' }, { label: 'Workers', value: rows.length, format: 'number' }],
    charts: (rows) => [{ title: 'Hours by worker', kind: 'bars', format: 'number', items: groupSum(rows, 'worker', 'hours') }],
  },
  {
    id: 'leave-application', group: 'payroll', title: 'Leave Application Report',
    description: 'Every day a worker was marked absent, with the reason written when it was marked.',
    tables: T, build: (d) => marks(d).filter((r) => r.status === 'Absent' || r.status === 'Paid Leave'),
    columns: [col('date', 'Date', 'date'), col('worker', 'Worker'), col('project', 'Project'), col('status', 'Type', 'status'), col('note', 'Reason')],
    filters: [fDate, fProject, fWorker], defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [{ label: 'Leave days', value: rows.length, format: 'number' }, { label: 'Workers', value: new Set(rows.map((r) => r.worker)).size, format: 'number' }, { label: 'Without a reason', value: rows.filter((r) => !r.note).length, format: 'number' }],
    charts: (rows) => [{ title: 'Leave days by worker', kind: 'bars', format: 'number', items: groupSum(rows, 'worker', null) }],
  },
  {
    id: 'project-ot', group: 'payroll', title: 'Project Wise OT Report',
    description: 'Overtime hours and workers with overtime for each project, month by month.',
    tables: T,
    build: (d) => {
      const m = {};
      marks(d).forEach((r) => {
        const k = r.project + '|' + r.month;
        const x = (m[k] = m[k] || { project: r.project, month: r.month, date: r.month + '-01', hours: 0, ot: 0, workers: new Set() });
        x.hours += r.hours; x.ot += r.ot; if (r.ot > 0) x.workers.add(r.worker);
      });
      return Object.values(m).map((x) => ({ ...x, workers: x.workers.size }));
    },
    columns: [col('month', 'Month'), col('project', 'Project'), col('hours', 'Hours worked', 'number', { total: true }), col('ot', 'OT hours', 'number', { total: true }), col('workers', 'Workers with OT', 'number')],
    filters: [SOURCE_DATE, fProject, fMonth], defaultSort: { key: 'month', dir: 'desc' },
    cards: (rows) => [{ label: 'OT hours', value: sum(rows, 'ot'), format: 'number' }, { label: 'Hours worked', value: sum(rows, 'hours'), format: 'number' }],
    charts: (rows) => [{ title: 'OT hours by project', kind: 'bars', format: 'number', items: groupSum(rows, 'project', 'ot') }],
  },
  {
    id: 'labour-deployment', group: 'payroll', title: 'Labour Deployment Report',
    description: 'How many workers were on site each day, project by project, with their man-days and wages.',
    tables: T,
    build: (d) => {
      const m = {};
      marks(d).filter((r) => r.status === 'Present' || r.status === 'Half Day').forEach((r) => {
        const k = r.project + '|' + r.date;
        const x = (m[k] = m[k] || { date: r.date, project: r.project, workers: 0, man_days: 0, hours: 0, wage: 0 });
        x.workers++; x.man_days += r.days; x.hours += r.hours; x.wage += r.wage;
      });
      return Object.values(m);
    },
    columns: [col('date', 'Date', 'date'), col('project', 'Project'), col('workers', 'Workers on site', 'number'), col('man_days', 'Man-days', 'number', { total: true }), col('hours', 'Hours', 'number', { total: true }), col('wage', 'Wages', 'money', { total: true })],
    filters: [fDate, fProject], defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [{ label: 'Man-days', value: sum(rows, 'man_days'), format: 'number' }, { label: 'Wages', value: sum(rows, 'wage'), format: 'money' }, { label: 'Days with labour', value: rows.length, format: 'number' }],
    charts: (rows) => [{ title: 'Man-days by project', kind: 'bars', format: 'number', items: groupSum(rows, 'project', 'man_days') }],
  },
];
