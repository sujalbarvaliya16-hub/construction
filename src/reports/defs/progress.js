import { nameOf } from '../common.js';
import { sum, groupSum, byMonth, groupPair, daysBetween } from '../engine.js';
import { todayISO } from '../../utils/format.js';

const col = (key, label, type = 'text', o = {}) => ({ key, label, type, ...o });
const projectF = { key: 'project', label: 'Project', type: 'select' };
const taskF = { key: 'task', label: 'Task', type: 'select' };
const avg = (rows, k) => (rows.length ? sum(rows, k) / rows.length : 0);

function taskRows(d) {
  return d.tasks.map((t) => {
    const budget = t.budget_labour + t.budget_material;
    const actual = t.actual_labour + t.actual_material;
    const revenue = t.billed_qty * t.rate;
    return {
      project: nameOf(d.projectsById, t.project_id), task: t.name, unit: t.unit, boq_qty: t.boq_qty, done_qty: t.done_qty,
      billed_qty: t.billed_qty, unbilled_qty: Math.max(0, t.done_qty - t.billed_qty), rate: t.rate,
      unbilled_value: Math.max(0, t.done_qty - t.billed_qty) * t.rate,
      billed_value: revenue, boq_value: t.boq_qty * t.rate,
      progress: t.boq_qty ? (t.done_qty / t.boq_qty) * 100 : 0,
      start_date: t.start_date, end_date: t.end_date, actual_end_date: t.actual_end_date, status: t.status,
      budget_labour: t.budget_labour, actual_labour: t.actual_labour, budget_material: t.budget_material, actual_material: t.actual_material,
      budget, actual, variance: budget - actual, variance_pct: budget ? ((actual - budget) / budget) * 100 : 0,
      revenue, expense: actual, profit: revenue - actual, margin: revenue ? ((revenue - actual) / revenue) * 100 : 0,
    };
  });
}

export const progressReports = [
  {
    id: 'daily-progress',
    group: 'progress',
    title: 'Daily Progress Report',
    description: 'Work done each day on site: quantity, labour count and remarks.',
    tables: ['progress_entries', 'projects', 'tasks', 'users'],
    build: (d) =>
      d.progress_entries.map((p) => ({
        date: p.date, project: nameOf(d.projectsById, p.project_id), task: nameOf(d.tasksById, p.task_id), qty: p.qty,
        unit: nameOf(d.tasksById, p.task_id, 'unit'), workers: p.workers, remarks: p.remarks, created_by: nameOf(d.usersById, p.created_by),
      })),
    columns: [
      col('date', 'Date', 'date'), col('project', 'Project'), col('task', 'Task'), col('qty', 'Qty done', 'number'), col('unit', 'Unit'),
      col('workers', 'Labour', 'number', { total: true }), col('remarks', 'Remarks'), col('created_by', 'Reported by'),
    ],
    filters: [{ key: 'date', label: 'Date', type: 'date', defaultPreset: 'last3m' }, projectF, taskF, { key: 'created_by', label: 'Reported by', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Progress entries', value: rows.length, format: 'number' },
      { label: 'Days reported', value: new Set(rows.map((r) => r.date)).size, format: 'number' },
      { label: 'Average labour per entry', value: avg(rows, 'workers'), format: 'number' },
      { label: 'Total labour (man-days)', value: sum(rows, 'workers'), format: 'number' },
    ],
    charts: (rows) => [
      { title: 'Labour by month', kind: 'columns', format: 'number', items: byMonth(rows, 'date', 'workers') },
      { title: 'Entries by project', kind: 'bars', format: 'number', items: groupSum(rows, 'project') },
    ],
  },
  {
    id: 'task-report',
    group: 'progress',
    title: 'Task Report',
    description: 'Each BOQ task with planned dates, quantity done and % complete.',
    tables: ['tasks', 'projects'],
    build: taskRows,
    columns: [
      col('project', 'Project'), col('task', 'Task'), col('unit', 'Unit'), col('boq_qty', 'BOQ qty', 'number'), col('done_qty', 'Done qty', 'number'),
      col('progress', 'Progress', 'progress'), col('start_date', 'Start', 'date'), col('end_date', 'Planned end', 'date'), col('status', 'Status', 'status'),
    ],
    filters: [projectF, { key: 'status', label: 'Status', type: 'select' }, taskF, { key: 'start_date', label: 'Start date', type: 'date' }],
    defaultSort: { key: 'start_date', dir: 'asc' },
    cards: (rows) => [
      { label: 'Tasks', value: rows.length, format: 'number' },
      { label: 'Completed', value: rows.filter((r) => r.status === 'Completed').length, format: 'number', tone: 'positive' },
      { label: 'In progress', value: rows.filter((r) => r.status === 'In Progress').length, format: 'number' },
      { label: 'Average progress', value: avg(rows, 'progress'), format: 'percent' },
    ],
    charts: (rows) => [
      { title: 'Tasks by status', kind: 'bars', format: 'number', items: groupSum(rows, 'status') },
      { title: 'Average progress by project', kind: 'bars', format: 'percent', max: 100,
        items: groupSum(rows, 'project', 'progress').map((i) => ({ ...i, value: i.value / rows.filter((r) => r.project === i.label).length })) },
    ],
  },
  {
    id: 'task-measurement-book',
    group: 'progress',
    title: 'Task Measurement Book',
    description: 'Site measurements (L × W × H) recorded against each task.',
    tables: ['measurements', 'projects', 'tasks'],
    build: (d) =>
      d.measurements.map((m) => ({
        date: m.date, project: nameOf(d.projectsById, m.project_id), task: nameOf(d.tasksById, m.task_id), location: m.location,
        description: m.description, nos: m.nos, length: m.length, width: m.width, height: m.height, qty: m.qty, unit: m.unit,
      })),
    columns: [
      col('date', 'Date', 'date'), col('project', 'Project'), col('task', 'Task'), col('location', 'Location'), col('nos', 'Nos', 'number'),
      col('length', 'Length', 'number'), col('width', 'Width', 'number'), col('height', 'Height', 'number'), col('qty', 'Quantity', 'number'), col('unit', 'Unit'),
    ],
    filters: [{ key: 'date', label: 'Date', type: 'date' }, projectF, taskF, { key: 'location', label: 'Location', type: 'select' }, { key: 'unit', label: 'Unit', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' },
    note: 'Quantities are in different units, so the table has no grand total. Filter by one task or unit to compare.',
    cards: (rows) => [
      { label: 'Measurements', value: rows.length, format: 'number' },
      { label: 'Tasks measured', value: new Set(rows.map((r) => r.project + r.task)).size, format: 'number' },
      { label: 'Locations', value: new Set(rows.map((r) => r.location)).size, format: 'number' },
    ],
    charts: (rows) => [{ title: 'Measurements by location', kind: 'bars', format: 'number', items: groupSum(rows, 'location') }],
  },
  {
    id: 'task-material',
    group: 'progress',
    title: 'Task Material Report',
    description: 'Materials used on each task.',
    tables: ['material_usage', 'projects', 'tasks', 'materials'],
    build: (d) =>
      d.material_usage.map((u) => ({
        date: u.date, project: nameOf(d.projectsById, u.project_id), task: nameOf(d.tasksById, u.task_id),
        material: nameOf(d.materialsById, u.material_id), qty: u.qty, unit: nameOf(d.materialsById, u.material_id, 'unit'),
      })),
    columns: [col('date', 'Date', 'date'), col('project', 'Project'), col('task', 'Task'), col('material', 'Material'), col('qty', 'Qty used', 'number'), col('unit', 'Unit')],
    filters: [{ key: 'date', label: 'Date', type: 'date' }, projectF, taskF, { key: 'material', label: 'Material', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Usage entries', value: rows.length, format: 'number' },
      { label: 'Materials used', value: new Set(rows.map((r) => r.material)).size, format: 'number' },
      { label: 'Tasks', value: new Set(rows.map((r) => r.project + r.task)).size, format: 'number' },
    ],
    charts: (rows) => [{ title: 'Usage entries by material', kind: 'bars', format: 'number', items: groupSum(rows, 'material') }],
  },
  {
    id: 'task-resource-budget',
    group: 'progress',
    title: 'Task Resource Budget Vs Actual Report',
    description: 'Planned labour and material cost against what was actually spent.',
    tables: ['tasks', 'projects'],
    build: taskRows,
    columns: [
      col('project', 'Project'), col('task', 'Task'), col('budget_labour', 'Labour budget', 'money', { total: true }), col('actual_labour', 'Labour actual', 'money', { total: true }),
      col('budget_material', 'Material budget', 'money', { total: true }), col('actual_material', 'Material actual', 'money', { total: true }),
      col('budget', 'Total budget', 'money', { total: true }), col('actual', 'Total actual', 'money', { total: true }),
      col('variance', 'Remaining', 'money', { total: true, signed: true }), col('variance_pct', 'Over / under', 'percent', { signed: true, invert: true }),
    ],
    filters: [projectF, { key: 'status', label: 'Status', type: 'select' }, taskF],
    defaultSort: { key: 'variance', dir: 'asc' },
    cards: (rows) => [
      { label: 'Total budget', value: sum(rows, 'budget'), format: 'money' },
      { label: 'Spent so far', value: sum(rows, 'actual'), format: 'money' },
      { label: 'Remaining budget', value: sum(rows, 'variance'), format: 'money', signed: true },
      { label: 'Tasks over budget', value: rows.filter((r) => r.variance < 0).length, format: 'number', tone: 'negative' },
    ],
    charts: (rows) => [
      { title: 'Budget vs actual by project', kind: 'pair', format: 'money', legend: ['Budget', 'Actual'], items: groupPair(rows, 'project', 'budget', 'actual') },
      { title: 'Most over budget', kind: 'bars', format: 'money', tone: 'negative',
        items: rows.filter((r) => r.variance < 0).sort((a, b) => a.variance - b.variance).slice(0, 8).map((r) => ({ label: `${r.task} · ${r.project}`, value: -r.variance })) },
    ],
  },
  {
    id: 'site-inspection',
    group: 'progress',
    title: 'Site Inspection Report',
    description: 'Quality checks done on site and their result.',
    tables: ['inspections', 'projects', 'users'],
    build: (d) =>
      d.inspections.map((i) => ({
        date: i.date, project: nameOf(d.projectsById, i.project_id), area: i.area, inspector: nameOf(d.usersById, i.inspector_id),
        checks_total: i.checks_total, checks_passed: i.checks_passed, score: (i.checks_passed / i.checks_total) * 100, result: i.result, remarks: i.remarks,
      })),
    columns: [
      col('date', 'Date', 'date'), col('project', 'Project'), col('area', 'Area checked'), col('inspector', 'Inspector'), col('checks_total', 'Checks', 'number', { total: true }),
      col('checks_passed', 'Passed', 'number', { total: true }), col('score', 'Score', 'progress'), col('result', 'Result', 'status'), col('remarks', 'Remarks'),
    ],
    filters: [{ key: 'date', label: 'Date', type: 'date' }, projectF, { key: 'result', label: 'Result', type: 'select' }, { key: 'inspector', label: 'Inspector', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Inspections', value: rows.length, format: 'number' },
      { label: 'Passed', value: rows.filter((r) => r.result === 'Passed').length, format: 'number', tone: 'positive' },
      { label: 'Need rework / failed', value: rows.filter((r) => r.result !== 'Passed').length, format: 'number', tone: 'negative' },
      { label: 'Average score', value: avg(rows, 'score'), format: 'percent' },
    ],
    charts: (rows) => [
      { title: 'Results', kind: 'bars', format: 'number', items: groupSum(rows, 'result') },
      { title: 'Inspections by project', kind: 'bars', format: 'number', items: groupSum(rows, 'project') },
    ],
  },
  {
    id: 'task-revenue-expense',
    group: 'progress',
    title: 'Task Revenue & Expense Report',
    description: 'What each task has earned (billed) against what it cost.',
    tables: ['tasks', 'projects'],
    build: taskRows,
    columns: [
      col('project', 'Project'), col('task', 'Task'), col('revenue', 'Revenue (billed)', 'money', { total: true }), col('expense', 'Expense', 'money', { total: true }),
      col('profit', 'Profit', 'money', { total: true, signed: true }), col('margin', 'Margin', 'percent', { signed: true }),
    ],
    filters: [projectF, { key: 'status', label: 'Status', type: 'select' }, taskF],
    defaultSort: { key: 'profit', dir: 'desc' },
    cards: (rows) => {
      const rev = sum(rows, 'revenue'), exp = sum(rows, 'expense');
      return [
        { label: 'Revenue', value: rev, format: 'money', tone: 'positive' },
        { label: 'Expense', value: exp, format: 'money', tone: 'negative' },
        { label: 'Profit', value: rev - exp, format: 'money', signed: true },
        { label: 'Margin', value: rev ? ((rev - exp) / rev) * 100 : 0, format: 'percent' },
      ];
    },
    charts: (rows) => [
      { title: 'Revenue vs expense by project', kind: 'pair', format: 'money', legend: ['Revenue', 'Expense'], items: groupPair(rows, 'project', 'revenue', 'expense') },
      { title: 'Profit by task', kind: 'diverging', format: 'money', legend: ['Profit', 'Loss'], items: groupSum(rows, 'task', 'profit', 10) },
    ],
  },
  {
    id: 'task-boq-billed-unbilled',
    group: 'progress',
    title: 'Task BOQ Billed & Unbilled Qty Report',
    description: 'Work done but not yet billed to the client, by task.',
    tables: ['tasks', 'projects'],
    build: taskRows,
    columns: [
      col('project', 'Project'), col('task', 'Task'), col('unit', 'Unit'), col('boq_qty', 'BOQ qty', 'number'), col('done_qty', 'Done qty', 'number'),
      col('billed_qty', 'Billed qty', 'number'), col('unbilled_qty', 'Unbilled qty', 'number'), col('rate', 'Rate', 'money'),
      col('billed_value', 'Billed value', 'money', { total: true }), col('unbilled_value', 'Unbilled value', 'money', { total: true }),
    ],
    filters: [projectF, { key: 'status', label: 'Status', type: 'select' }, taskF],
    defaultSort: { key: 'unbilled_value', dir: 'desc' },
    cards: (rows) => [
      { label: 'BOQ value', value: sum(rows, 'boq_value'), format: 'money' },
      { label: 'Billed', value: sum(rows, 'billed_value'), format: 'money', tone: 'positive' },
      { label: 'Done, not billed', value: sum(rows, 'unbilled_value'), format: 'money', tone: 'negative', note: `${rows.filter((r) => r.unbilled_qty > 0).length} tasks` },
    ],
    charts: (rows) => [{ title: 'Unbilled value by project', kind: 'bars', format: 'money', items: groupSum(rows, 'project', 'unbilled_value') }],
  },
  {
    id: 'task-attendance',
    group: 'progress',
    title: 'Task Attendance Report',
    description: 'Worker attendance by day and task, with wages.',
    tables: ['attendance', 'projects', 'tasks', 'parties'],
    build: (d) =>
      d.attendance.map((a) => ({
        date: a.date, project: nameOf(d.projectsById, a.project_id), task: nameOf(d.tasksById, a.task_id) || '—', worker: nameOf(d.partiesById, a.worker_id),
        status: a.status, man_days: a.status === 'Present' ? 1 : a.status === 'Half Day' ? 0.5 : 0, hours: a.hours, wage: a.wage,
      })),
    columns: [
      col('date', 'Date', 'date'), col('worker', 'Worker'), col('project', 'Project'), col('task', 'Task'), col('status', 'Attendance', 'status'),
      col('hours', 'Hours', 'number', { total: true }), col('man_days', 'Man-days', 'number', { total: true }), col('wage', 'Wage', 'money', { total: true }),
    ],
    filters: [{ key: 'date', label: 'Date', type: 'date', defaultPreset: 'last30' }, projectF, { key: 'worker', label: 'Worker', type: 'select' }, { key: 'status', label: 'Attendance', type: 'select' }, taskF],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Man-days', value: sum(rows, 'man_days'), format: 'number' },
      { label: 'Wages', value: sum(rows, 'wage'), format: 'money' },
      { label: 'Absent days', value: rows.filter((r) => r.status === 'Absent').length, format: 'number', tone: 'negative' },
      { label: 'Workers', value: new Set(rows.map((r) => r.worker)).size, format: 'number' },
    ],
    charts: (rows) => [
      { title: 'Wages by worker', kind: 'bars', format: 'money', items: groupSum(rows, 'worker', 'wage') },
      { title: 'Man-days by project', kind: 'bars', format: 'number', items: groupSum(rows, 'project', 'man_days') },
    ],
  },
  {
    id: 'task-delay',
    group: 'progress',
    title: 'Task Delay Report',
    description: 'Tasks finished late or still running past their planned end date.',
    tables: ['tasks', 'projects'],
    build: (d) => {
      const today = todayISO();
      return taskRows(d)
        .map((t) => {
          const finish = t.actual_end_date || (t.status !== 'Completed' ? today : null);
          const delay = finish ? daysBetween(t.end_date, finish) : 0;
          return { ...t, delay, delay_type: t.status === 'Completed' ? 'Finished late' : 'Running late' };
        })
        .filter((t) => t.delay > 0 && (t.status !== 'Not Started' || t.start_date < today));
    },
    columns: [
      col('project', 'Project'), col('task', 'Task'), col('start_date', 'Planned start', 'date'), col('end_date', 'Planned end', 'date'),
      col('actual_end_date', 'Actual end', 'date'), col('progress', 'Progress', 'progress'), col('delay_type', 'Delay type', 'status'), col('delay', 'Days late', 'number'),
    ],
    filters: [projectF, { key: 'delay_type', label: 'Delay type', type: 'select' }, { key: 'end_date', label: 'Planned end', type: 'date' }],
    defaultSort: { key: 'delay', dir: 'desc' },
    cards: (rows) => [
      { label: 'Delayed tasks', value: rows.length, format: 'number', tone: 'negative' },
      { label: 'Still running late', value: rows.filter((r) => r.delay_type === 'Running late').length, format: 'number' },
      { label: 'Average delay', value: avg(rows, 'delay'), format: 'number', note: 'days' },
      { label: 'Longest delay', value: rows.reduce((m, r) => Math.max(m, r.delay), 0), format: 'number', note: 'days' },
    ],
    charts: (rows) => [
      { title: 'Longest delays (days)', kind: 'bars', format: 'number', tone: 'negative',
        items: [...rows].sort((a, b) => b.delay - a.delay).slice(0, 8).map((r) => ({ label: `${r.task} · ${r.project}`, value: r.delay })) },
      { title: 'Delayed tasks by project', kind: 'bars', format: 'number', items: groupSum(rows, 'project') },
    ],
  },
];
