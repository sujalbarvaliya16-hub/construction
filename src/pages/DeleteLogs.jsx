import { RotateCcw } from 'lucide-react';
import { useData } from '../data/hooks.js';
import { restoreDeleted } from '../data/db.js';
import { PageHeader, ListTable, Loading, Empty } from '../components/ui.jsx';

const NAMES = { transactions: 'Transaction', parties: 'Party', projects: 'Project', tasks: 'Task', work_orders: 'Work order', measurements: 'Measurement', materials: 'Material', payment_requests: 'Payment request', library_items: 'Library item' };

// Everything deleted is kept here, so a mistake can be undone.
export default function DeleteLogs() {
  const { data } = useData(['delete_logs']);
  if (!data) return <Loading />;
  const rows = data.delete_logs.map((l) => ({ ...l, what: NAMES[l.table_name] || l.table_name, amount: l.data?.amount ?? null }));
  return (
    <div className="page">
      <PageHeader title="Delete Logs" subtitle="Deleted entries stay here. Restore puts them back exactly as they were." />
      <ListTable
        rows={rows}
        defaultSort={{ key: 'deleted_at', dir: 'desc' }}
        empty={<Empty title="Nothing deleted yet" />}
        columns={[
          { key: 'deleted_at', label: 'Deleted on', type: 'date' },
          { key: 'what', label: 'Type' },
          { key: 'label', label: 'Entry', wrap: true },
          { key: 'amount', label: 'Amount', type: 'money' },
          { key: 'deleted_by', label: 'Deleted by' },
          { key: 'act', label: '', sortable: false, render: (r) => (
            <button className="btn btn-sm" onClick={(e) => { e.stopPropagation(); if (confirm(`Restore ${r.label}?`)) restoreDeleted(r); }}><RotateCcw /> Restore</button>
          ) },
        ]}
      />
    </div>
  );
}
