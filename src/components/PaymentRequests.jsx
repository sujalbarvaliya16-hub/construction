import { useState } from 'react';
import { Plus, Check, X, Wallet } from 'lucide-react';
import { ListTable, FormDrawer } from './ui.jsx';
import { createRow, updateRow, deleteRow } from '../data/db.js';
import { nextNumber } from '../data/hooks.js';
import { saveTransaction } from '../data/txnLogic.js';
import { nameOf } from '../reports/common.js';
import { money, todayISO } from '../utils/format.js';

// Payment requests: site asks → admin approves → pay (records a Payment Out).
export default function PaymentRequests({ data, projectId, left }) {
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState(null);
  const rows = (data.payment_requests || [])
    .filter((r) => !projectId || r.project_id === projectId)
    .map((r) => ({ ...r, project: nameOf(data.projectsById, r.project_id), party: nameOf(data.partiesById, r.party_id), requested: nameOf(data.usersById, r.requested_by) }));

  return (
    <>
      {left && <div className="toolbar-row">{left}</div>}
      <ListTable
        rows={rows}
        defaultSort={{ key: 'date', dir: 'desc' }}
        onDelete={(r) => deleteRow('payment_requests', r.id)}
        toolbar={<button className="btn btn-primary" onClick={() => setAdding(true)}><Plus /> Payment Request</button>}
        columns={[
          { key: 'date', label: 'Date', type: 'date' },
          { key: 'req_no', label: 'No.' },
          ...(projectId ? [] : [{ key: 'project', label: 'Project', wrap: true }]),
          { key: 'party', label: 'Pay to', wrap: true },
          { key: 'purpose', label: 'Purpose' },
          { key: 'amount', label: 'Amount', type: 'money' },
          { key: 'requested', label: 'Requested by' },
          { key: 'status', label: 'Status', type: 'status' },
          { key: 'act', label: '', sortable: false, render: (r) => (
            <div className="inline-form" onClick={(e) => e.stopPropagation()}>
              {r.status === 'Pending' && <>
                <button className="btn btn-sm" onClick={() => updateRow('payment_requests', r.id, { status: 'Approved' })}><Check /> Approve</button>
                <button className="btn btn-sm btn-ghost" onClick={() => updateRow('payment_requests', r.id, { status: 'Rejected' })}><X /> Reject</button>
              </>}
              {r.status === 'Approved' && <button className="btn btn-sm btn-primary" onClick={() => setPaying(r)}><Wallet /> Pay</button>}
            </div>
          ) },
        ]}
      />
      {adding && (
        <FormDrawer open title="New payment request" initial={{ date: todayISO(), project_id: projectId || '' }}
          fields={[
            ...(projectId ? [] : [{ key: 'project_id', label: 'Project', type: 'select', required: true, options: data.projects.map((p) => ({ value: p.id, label: p.name })) }]),
            { key: 'party_id', label: 'Pay to', type: 'select', required: true, options: data.parties.map((p) => ({ value: p.id, label: `${p.name} · ${p.type}` })) },
            { key: 'amount', label: 'Amount', type: 'money', required: true, half: true },
            { key: 'date', label: 'Date', type: 'date', required: true, half: true },
            { key: 'purpose', label: 'Purpose', type: 'select', options: ['Labour advance', 'Material payment', 'Running bill', 'Machine rent', 'Other'] },
          ]}
          onClose={() => setAdding(false)}
          onSubmit={(x) => createRow('payment_requests', { ...x, project_id: projectId || x.project_id, amount: Number(x.amount), req_no: nextNumber(data.payment_requests || [], 'req_no', 'PR'), requested_by: data.users[0]?.id, status: 'Pending' })} />
      )}
      {paying && (
        <FormDrawer
          open
          title={`Pay ${paying.req_no}`}
          subtitle={`${paying.party} · ${money(paying.amount)}`}
          initial={{ date: todayISO(), payment_method: 'Bank Transfer', bank_account_id: data.bank_accounts[1]?.id || data.bank_accounts[0]?.id }}
          fields={[
            { key: 'date', label: 'Payment date', type: 'date', required: true, half: true },
            { key: 'payment_method', label: 'Method', type: 'select', options: ['Cash', 'Bank Transfer', 'Cheque', 'UPI'], half: true },
            { key: 'bank_account_id', label: 'From account', type: 'select', options: data.bank_accounts.map((b) => ({ value: b.id, label: b.name })), required: true },
            { key: 'reference_no', label: 'Cheque / UTR no.' },
          ]}
          submitLabel="Record payment"
          onClose={() => setPaying(null)}
          onSubmit={async (x) => {
            await saveTransaction({
              ...x, type: 'Payment Out', category: 'Payment', project_id: paying.project_id, party_id: paying.party_id, amount: paying.amount, subtotal: paying.amount,
              description: `${paying.purpose} (${paying.req_no})`, items: [], bill_id: null,
            }, data);
            await updateRow('payment_requests', paying.id, { status: 'Paid' });
          }}
        />
      )}
    </>
  );
}
