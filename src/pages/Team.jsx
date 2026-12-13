import { useMemo, useState } from 'react';
import { Plus, Wallet } from 'lucide-react';
import { useData, useTabParam, nextNumber } from '../data/hooks.js';
import { createRow, updateRow } from '../data/db.js';
import { PageHeader, Tabs, FormDrawer, ListTable, Loading } from '../components/ui.jsx';
import { KpiCards } from '../components/Cells.jsx';
import AttendanceSheet from '../components/Attendance.jsx';
import { money, todayISO } from '../utils/format.js';
import { CORE } from './Dashboard.jsx';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const salaryDefaults = (type) => ({
  salary_type: type === 'Staff' ? 'Monthly' : 'Daily',
  salary_amount: type === 'Staff' ? 30000 : 650,
  shift_start: '09:00',
  shift_end: '18:00',
  shift_hours: 8,
  overtime_basis: 'Fixed',
  overtime_rate: 0,
  designation: type === 'Staff' ? 'Staff' : 'Labour',
  employee_id: '',
  leave_template: '',
  cost_code_id: '',
});

export default function Team() {
  const { data } = useData([...CORE, 'attendance']);
  const [tab, setTab] = useTabParam('attendance');
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const [form, setForm] = useState(null);

  const v = useMemo(() => {
    if (!data) return null;
    const people = data.parties.filter((p) => p.type === 'Worker' || p.type === 'Staff');
    const att = data.attendance.filter((a) => a.date.startsWith(month));
    const payroll = people.map((w) => {
      const mine = att.filter((a) => a.worker_id === w.id);
      const earned = mine.reduce((s, a) => s + (a.wage || 0), 0);
      const paid = data.transactions.filter((t) => t.type === 'Payment Out' && t.party_id === w.id && t.date.startsWith(month)).reduce((s, t) => s + t.amount, 0);
      return {
        id: w.id, name: w.name, type: w.type, phone: w.phone,
        designation: w.designation,
        salary_type: w.salary_type,
        salary_amount: w.salary_amount,
        present: mine.filter((a) => a.status === 'Present').length, half: mine.filter((a) => a.status === 'Half Day').length, absent: mine.filter((a) => a.status === 'Absent').length,
        man_days: mine.reduce((s, a) => s + (a.status === 'Present' ? 1 : a.status === 'Half Day' ? 0.5 : 0), 0),
        earned, paid, due: earned - paid, projects: [...new Set(mine.map((a) => a.project_id))].length,
      };
    });
    return { people, payroll };
  }, [data, month]);

  if (!data) return <Loading />;
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); return d.toISOString().slice(0, 7); });
  const label = (ym) => `${MONTHS[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`;

  return (
    <div className="page">
      <PageHeader title="Team & Payroll" subtitle="Mark daily attendance, see wages earned, and pay workers." />
      <KpiCards cards={[
        { label: 'Workers & staff', value: v.people.length, format: 'number' },
        { label: `Man-days · ${label(month)}`, value: v.payroll.reduce((s, p) => s + p.man_days, 0), format: 'number' },
        { label: 'Wages earned', value: v.payroll.reduce((s, p) => s + p.earned, 0), format: 'money' },
        { label: 'Wages still to pay', value: v.payroll.reduce((s, p) => s + Math.max(0, p.due), 0), format: 'money', tone: 'negative' },
      ]} />
      <Tabs tabs={[{ id: 'attendance', label: 'Attendance' }, { id: 'payroll', label: 'Payroll' }, { id: 'people', label: 'Workers & staff', count: v.people.length }]} active={tab} onChange={setTab} />

      {tab === 'attendance' && <AttendanceSheet data={data} />}

      {tab === 'payroll' && (
        <ListTable
          rows={v.payroll}
          defaultSort={{ key: 'due', dir: 'desc' }}
          toolbar={
            <select className="input select-sm" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month">
              {months.map((m) => <option key={m} value={m}>{label(m)}</option>)}
            </select>
          }
          columns={[
            { key: 'name', label: 'Name' },
            { key: 'designation', label: 'Designation', render: (r) => r.designation || '—' },
            { key: 'salary_type', label: 'Payroll type', render: (r) => r.salary_type || '—' },
            { key: 'salary_amount', label: 'Salary', type: 'money', render: (r) => (r.salary_amount === '' || r.salary_amount == null) ? '—' : money(r.salary_amount) },
            { key: 'present', label: 'Present', type: 'number' },
            { key: 'half', label: 'Half days', type: 'number' },
            { key: 'absent', label: 'Absent', type: 'number' },
            { key: 'man_days', label: 'Man-days', type: 'number' },
            { key: 'earned', label: 'Earned', type: 'money' },
            { key: 'paid', label: 'Paid', type: 'money' },
            { key: 'due', label: 'To pay', type: 'money', signed: true, invert: true },
            { key: 'act', label: '', sortable: false, render: (r) => r.due > 0 && (
              <button className="btn btn-sm btn-primary" onClick={(e) => { e.stopPropagation(); setForm({ kind: 'pay', row: r }); }}><Wallet /> Pay</button>
            ) },
          ]}
        />
      )}

      {tab === 'people' && (
        <ListTable
          rows={v.people}
          onEdit={(r) => setForm({ kind: 'person', row: r })}
          toolbar={<button className="btn btn-primary" onClick={() => setForm({ kind: 'person' })}><Plus /> Add worker</button>}
          columns={[
            { key: 'name', label: 'Name' },
            { key: 'pid', label: 'ID' },
            { key: 'type', label: 'Type' },
            { key: 'designation', label: 'Designation', render: (r) => r.designation || '—' },
            { key: 'salary_type', label: 'Payroll type', render: (r) => r.salary_type || '—' },
            { key: 'salary_amount', label: 'Salary', type: 'money', render: (r) => (r.salary_amount === '' || r.salary_amount == null) ? '—' : money(r.salary_amount) },
            { key: 'phone', label: 'Phone' },
          ]}
        />
      )}

      {form?.kind === 'person' && (
        <FormDrawer open title={form.row ? 'Edit worker' : 'Add worker'}
          initial={form.row ? { ...salaryDefaults(form.row.type), ...form.row } : { type: 'Worker', ...salaryDefaults('Worker') }}
          fields={[
            { key: 'name', label: 'Name', required: true },
            { key: 'type', label: 'Type', type: 'select', options: ['Worker', 'Staff'], required: true, half: true },
            { key: 'phone', label: 'Phone', half: true },
            { type: 'section', key: 'sec_salary', label: 'Salary details' },
            { key: 'salary_type', label: 'Payroll type', type: 'select', options: ['Monthly', 'Daily', 'Hourly'], half: true },
            { key: 'salary_amount', label: 'Amount (₹)', type: 'money', required: true, half: true },
            { key: 'shift_start', label: 'Shift start', type: 'time', half: true },
            { key: 'shift_end', label: 'Shift end', type: 'time', half: true },
            { key: 'shift_hours', label: 'Shift hours', type: 'number', required: true, half: true },
            { key: 'overtime_basis', label: 'Overtime basis', type: 'select', options: ['Fixed', 'Salary Based'], half: true },
            { key: 'overtime_rate', label: 'Overtime rate (₹/hr)', type: 'money', half: true },
            { key: 'employee_id', label: 'Employee ID', half: true },
            { key: 'designation', label: 'Designation', required: true, placeholder: 'Labour / Karigar / Staff', half: true },
            { key: 'cost_code_id', label: 'Cost code', type: 'select', half: true, options: data.cost_codes.map((c) => ({ value: c.id, label: c.name })) },
            { key: 'leave_template', label: 'Leave template' },
          ]}
          onClose={() => setForm(null)}
          onSubmit={(x) => form.row ? updateRow('parties', form.row.id, x) : createRow('parties', { ...x, pid: nextNumber(data.parties, 'pid', 'PID'), opening_balance: 0 })} />
      )}
      {form?.kind === 'pay' && (
        <FormDrawer open title={`Pay ${form.row.name}`} subtitle={`${label(month)} · ${money(form.row.due)} due`}
          initial={{ amount: Math.round(form.row.due), date: todayISO(), payment_method: 'Cash', bank_account_id: data.bank_accounts[0]?.id, project_id: data.projects.find((p) => p.status === 'Ongoing')?.id }}
          fields={[
            { key: 'amount', label: 'Amount', type: 'money', required: true, half: true },
            { key: 'date', label: 'Date', type: 'date', required: true, half: true },
            { key: 'project_id', label: 'Charge to project', type: 'select', required: true, options: data.projects.map((p) => ({ value: p.id, label: p.name })) },
            { key: 'payment_method', label: 'Method', type: 'select', options: ['Cash', 'Bank Transfer', 'UPI'], half: true },
            { key: 'bank_account_id', label: 'From account', type: 'select', half: true, options: data.bank_accounts.map((b) => ({ value: b.id, label: b.name })) },
          ]}
          submitLabel="Record payment"
          onClose={() => setForm(null)}
          onSubmit={(x) => createRow('transactions', {
            ...x, amount: Number(x.amount), subtotal: Number(x.amount), txn_no: nextNumber(data.transactions, 'txn_no', 'CB'), type: 'Payment Out', category: 'Payment', party_id: form.row.id,
            description: `Wages ${label(month)}`, created_at: new Date().toISOString(), created_by: data.users[0]?.id, items: [], tax: 0, discount: 0, retention: 0, deduction: 0, settled_amount: 0, status: null,
          })} />
      )}
    </div>
  );
}
