import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useData, useTabParam, nextNumber } from '../data/hooks.js';
import { createRow, updateRow, deleteRow } from '../data/db.js';
import { PageHeader, Tabs, FormDrawer, ListTable, Loading } from '../components/ui.jsx';
import { UNITS, LIBRARIES } from '../data/domain.js';
import { nameOf } from '../reports/common.js';
import { partyFields } from './Finance.jsx';


const LIB_FIELD = {
  name: { key: 'name', label: 'Name', required: true },
  mode: { key: 'mode', label: 'Type', type: 'select', options: ['Percent', 'Fixed'], half: true },
  value: { key: 'value', label: 'Value (% or ₹)', type: 'number', half: true },
  unit: { key: 'unit', label: 'Unit', type: 'select', options: UNITS, half: true },
  rate: { key: 'rate', label: 'Rate ₹', type: 'money', half: true },
  hsn: { key: 'hsn', label: 'HSN / SAC', half: true },
};
const LIB_COL = { name: { key: 'name', label: 'Name', wrap: true }, mode: { key: 'mode', label: 'Type' }, value: { key: 'value', label: 'Value', type: 'number' }, unit: { key: 'unit', label: 'Unit' }, rate: { key: 'rate', label: 'Rate', type: 'money' }, hsn: { key: 'hsn', label: 'HSN' } };

// Master lists used everywhere else. Each tab = table + columns + form fields.
function config(data) {
  const used = (table, key) => (id) => data[table].some((r) => r[key] === id);
  return {
    parties: {
      label: 'Parties', table: 'parties', noun: 'party',
      columns: [{ key: 'name', label: 'Name', wrap: true }, { key: 'pid', label: 'ID' }, { key: 'type', label: 'Type' }, { key: 'phone', label: 'Phone' }],
      fields: partyFields(), initial: { type: 'Client', opening_balance: 0 },
      create: (x) => ({ ...x, pid: nextNumber(data.parties, 'pid', 'PID'), opening_balance: Number(x.opening_balance) || 0 }),
      inUse: used('transactions', 'party_id'),
    },
    materials: {
      label: 'Materials', table: 'materials', noun: 'material',
      columns: [{ key: 'name', label: 'Material', wrap: true }, { key: 'unit', label: 'Unit' }, { key: 'category', label: 'Category' }],
      fields: [
        { key: 'name', label: 'Material name', required: true },
        { key: 'unit', label: 'Unit', type: 'select', options: UNITS, required: true, half: true },
        { key: 'category', label: 'Category', type: 'select', half: true, options: ['Cement', 'Aggregates', 'Masonry', 'Steel', 'Plumbing', 'Electrical', 'Finishing', 'Fabrication', 'Other'] },
      ],
      initial: { unit: 'nos', category: 'Other' },
      inUse: (id) => data.material_usage.some((u) => u.material_id === id) || data.material_receipts.some((g) => g.items.some((i) => i.material_id === id)),
    },
    cost_codes: {
      label: 'Cost codes', table: 'cost_codes', noun: 'cost code',
      columns: [{ key: 'name', label: 'Cost code' }, { key: 'parentName', label: 'Under' }],
      rows: data.cost_codes.map((c) => ({ ...c, parentName: nameOf(data.cost_codesById, c.parent_id) || '—' })),
      fields: [
        { key: 'name', label: 'Name', required: true },
        { key: 'parent_id', label: 'Sub-code of (optional)', type: 'select', options: data.cost_codes.filter((c) => !c.parent_id).map((c) => ({ value: c.id, label: c.name })) },
      ],
      create: (x) => ({ ...x, parent_id: x.parent_id || null }),
      inUse: used('transactions', 'cost_code_id'),
    },
    users: {
      label: 'Team members', table: 'users', noun: 'team member',
      columns: [{ key: 'name', label: 'Name' }, { key: 'role', label: 'Role' }],
      fields: [{ key: 'name', label: 'Name', required: true }, { key: 'role', label: 'Role', type: 'select', options: ['Admin', 'Site Engineer', 'Supervisor', 'Accountant', 'Store Keeper'] }],
      initial: { role: 'Supervisor' },
      inUse: used('transactions', 'created_by'),
    },
    ...Object.fromEntries(LIBRARIES.map((l) => [l.kind, {
      label: l.label.replace(' Library', ''), table: 'library_items', noun: l.noun,
      rows: data.library_items.filter((x) => x.kind === l.kind),
      columns: l.fields.map((f) => LIB_COL[f]),
      fields: l.fields.map((f) => LIB_FIELD[f]),
      initial: { mode: 'Percent', unit: 'nos' },
      create: (x) => ({ ...x, kind: l.kind, value: x.value === undefined ? undefined : Number(x.value), rate: x.rate === undefined ? undefined : Number(x.rate) }),
      inUse: () => false,
    }])),
  };
}

export default function Library() {
  const { data } = useData(['parties', 'materials', 'cost_codes', 'users', 'transactions', 'material_usage', 'material_receipts', 'library_items']);
  const [tab, setTab] = useTabParam('parties');
  const [form, setForm] = useState(null);
  if (!data) return <Loading />;

  const cfg = config(data);
  const c = cfg[tab] || cfg.parties;
  const rows = c.rows || data[c.table];

  return (
    <div className="page">
      <PageHeader title="Library" subtitle="Master lists that the rest of the app picks from. Items already used in entries cannot be deleted." />
      <Tabs tabs={Object.entries(cfg).map(([id, x]) => ({ id, label: x.label, count: (x.rows || data[x.table]).length }))} active={tab} onChange={setTab} />
      <ListTable
        key={tab}
        rows={rows}
        columns={c.columns}
        defaultSort={{ key: 'name', dir: 'asc' }}
        onEdit={(r) => setForm({ row: r })}
        onDelete={(r) => (c.inUse(r.id) ? alert(`This ${c.noun} is used in existing entries, so it cannot be deleted.`) : deleteRow(c.table, r.id))}
        toolbar={<button className="btn btn-primary" onClick={() => setForm({})}><Plus /> Add {c.noun}</button>}
      />
      {form && (
        <FormDrawer open title={form.row ? `Edit ${c.noun}` : `Add ${c.noun}`} fields={c.fields} initial={form.row || c.initial || {}}
          onClose={() => setForm(null)}
          onSubmit={(x) => {
            const { parentName, ...clean } = x;
            return form.row ? updateRow(c.table, form.row.id, c.table === 'cost_codes' ? { ...clean, parent_id: clean.parent_id ?? form.row.parent_id } : clean) : createRow(c.table, c.create ? c.create(clean) : clean);
          }} />
      )}
    </div>
  );
}
