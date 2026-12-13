import { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useData } from '../data/hooks.js';
import { restoreDeleted, deleteRow } from '../data/db.js';
import { PageHeader, ListTable, Loading, Empty } from '../components/ui.jsx';

const NAMES = { transactions: 'Transaction', parties: 'Party', projects: 'Project', tasks: 'Task', work_orders: 'Work order', measurements: 'Measurement', materials: 'Material', payment_requests: 'Payment request', library_items: 'Library item' };

// Everything deleted is kept here, so a mistake can be undone.
export default function DeleteLogs() {
  const { data } = useData(['delete_logs', 'parties']);
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading />;
  // An attendance entry is labelled with whose it was, not only the date.
  const labelOf = (l) => (l.table_name === 'attendance'
    ? [data.parties.find((p) => p.id === l.data?.worker_id)?.name, l.label, l.data?.status].filter(Boolean).join(' · ')
    : l.label);
  const rows = data.delete_logs.map((l) => ({ ...l, label: labelOf(l), what: NAMES[l.table_name] || l.table_name, amount: l.data?.amount ?? null }));
  // Removing a log entry is permanent: the copy kept for Restore is gone.
  const forget = (r) => { if (confirm(`Delete "${r.label}" permanently? It cannot be restored after this.`)) deleteRow('delete_logs', r.id); };
  const forgetAll = async () => {
    if (!confirm(`Delete all ${rows.length} entries permanently? None of them can be restored after this.`)) return;
    setBusy(true);
    try { for (const r of rows) await deleteRow('delete_logs', r.id); } finally { setBusy(false); }
  };
  return (
    <div className="page">
      <PageHeader
        title="Delete Logs"
        subtitle="Deleted entries stay here. Restore puts them back exactly as they were; Delete forever removes them for good."
        actions={rows.length > 0 && <button className="btn btn-danger-ghost" onClick={forgetAll} disabled={busy}><Trash2 /> {busy ? 'Deleting…' : 'Delete all permanently'}</button>}
      />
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
            <span style={{ display: 'inline-flex', gap: 6 }}>
              {/* Restore from the stored copy, not the labelled row shown here */}
              <button className="btn btn-sm" onClick={(e) => { e.stopPropagation(); if (confirm(`Restore ${r.label}?`)) restoreDeleted(data.delete_logs.find((l) => l.id === r.id)); }}><RotateCcw /> Restore</button>
              <button className="btn btn-sm btn-danger-ghost" onClick={(e) => { e.stopPropagation(); forget(r); }}><Trash2 /> Delete forever</button>
            </span>
          ) },
        ]}
      />
    </div>
  );
}
