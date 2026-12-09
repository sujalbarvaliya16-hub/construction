import { useMemo, useState } from 'react';
import { Plus, Download } from 'lucide-react';
import { useData, useTabParam, nextNumber } from '../data/hooks.js';
import { createRow, updateRow, deleteRow } from '../data/db.js';
import { moneySummary, PARTY_TYPES, partyStatus, PARTY_STATUSES } from '../data/domain.js';
import { exportExcel } from '../utils/export.js';
import { PageHeader, Tabs, FormDrawer, ListTable, Loading, Drawer } from '../components/ui.jsx';
import { KpiCards, StatusBadge } from '../components/Cells.jsx';
import Transactions, { ProjectMoneyCards } from '../components/Transactions.jsx';
import PaymentRequests from '../components/PaymentRequests.jsx';
import TransactionForm from '../components/TransactionForm.jsx';
import { ledgerRows, nameOf } from '../reports/common.js';
import { money, date, todayISO } from '../utils/format.js';
import { CORE } from './Dashboard.jsx';
import { openAdvances, autoSettle } from '../data/txnLogic.js';

export function partyFields() {
  return [
    { key: 'name', label: 'Name', required: true },
    { key: 'type', label: 'Party type', type: 'select', options: PARTY_TYPES, required: true, half: true },
    { key: 'phone', label: 'Phone', half: true },
    { key: 'opening_balance', label: 'Opening balance', type: 'money', help: 'Positive = they owe you. Negative = you owe them.' },
    { key: 'email', label: 'Email', half: true },
    { key: 'gstin', label: 'GSTIN', half: true },
    { key: 'address', label: 'Address', type: 'textarea' },
    { key: 'bank_name', label: 'Bank name', half: true },
    { key: 'account_no', label: 'Account no.', half: true },
    { key: 'ifsc', label: 'IFSC', half: true },
  ];
}

export default function Finance() {
  const { data } = useData([...CORE, 'payment_requests']);
  const [tab, setTab] = useTabParam('parties');
  const [partyType, setPartyType] = useState('');
  const [status, setStatus] = useState('');
  const [form, setForm] = useState(null);
  const [openParty, setOpenParty] = useState(null);

  const v = useMemo(() => {
    if (!data) return null;
    const lines = ledgerRows(data);
    const per = {};
    lines.forEach((l) => {
      per[l.party] = per[l.party] || { debit: 0, credit: 0, last: null };
      per[l.party].debit += l.debit;
      per[l.party].credit += l.credit;
      if (!per[l.party].last || l.date > per[l.party].last) per[l.party].last = l.date;
    });
    const parties = data.parties.map((p) => {
      const x = per[p.name] || { debit: 0, credit: 0, last: null };
      const balance = (Number(p.opening_balance) || 0) + x.debit - x.credit;
      return { ...p, debit: x.debit, credit: x.credit, balance, status: partyStatus(p.type, balance), last: x.last };
    });
    const accounts = data.bank_accounts.map((a) => {
      const t = data.transactions.filter((x) => x.bank_account_id === a.id);
      const inn = t.filter((x) => ['Payment In', 'I Received'].includes(x.type)).reduce((s, x) => s + x.amount, 0);
      const out = t.filter((x) => ['Payment Out', 'I Paid'].includes(x.type)).reduce((s, x) => s + x.amount, 0);
      return { ...a, in: inn, out, balance: inn - out, entries: t.length };
    });
    const requests = data.payment_requests.map((r) => ({ ...r, project: nameOf(data.projectsById, r.project_id), party: nameOf(data.partiesById, r.party_id), requested: nameOf(data.usersById, r.requested_by) }));
    return { parties, accounts, requests, lines, money: moneySummary(data.transactions) };
  }, [data]);

  if (!data) return <Loading />;
  const shownParties = v.parties.filter((p) => (!partyType || p.type === partyType) && (!status || p.status === status));
  function exportParties() {
    const columns = [{ key: 'name', label: 'Party', type: 'text' }, { key: 'pid', label: 'ID', type: 'text' }, { key: 'type', label: 'Type', type: 'text' }, { key: 'phone', label: 'Phone', type: 'text' },
      { key: 'debit', label: 'Debit', type: 'money' }, { key: 'credit', label: 'Credit', type: 'money' }, { key: 'balance', label: 'Balance', type: 'money' }, { key: 'status', label: 'Status', type: 'text' }];
    exportExcel({ company: data.company[0]?.name, title: 'Party balances', filterText: [partyType, status].filter(Boolean).join(', '), rowCount: shownParties.length, rows: shownParties, columns });
  }

  const tabs = [
    { id: 'parties', label: 'Parties', count: data.parties.length },
    { id: 'transactions', label: 'Transactions', count: data.transactions.length },
    { id: 'requests', label: 'Payment requests', count: v.requests.filter((r) => r.status === 'Pending').length },
    { id: 'accounts', label: 'Bank & cash', count: data.bank_accounts.length },
  ];

  const party = openParty && v.parties.find((p) => p.id === openParty);

  return (
    <div className="page">
      <PageHeader title="Finance" subtitle="Who owes you, whom you owe, and every rupee in and out." />
      <div className="seg-cards four">
        {['Advance Paid', 'To Pay', 'To Receive', 'Advance Received'].map((st) => {
          const list = v.parties.filter((p) => p.status === st);
          const total = Math.abs(list.reduce((a, p) => a + p.balance, 0));
          return (
            <button key={st} className={'seg-card' + (status === st ? ' on' : '')} onClick={() => { setStatus(status === st ? '' : st); setTab('parties'); }}>
              <div><div className="muted">{st}</div><div className={'big ' + (st === 'To Pay' ? 'neg-val' : st === 'To Receive' ? 'pos-val' : '')}>{money(total)}</div>
                <div className="sub">{list.length} parties</div></div>
            </button>
          );
        })}
      </div>
      <Tabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === 'parties' && (
        <ListTable
          rows={shownParties}
          defaultSort={{ key: 'balance', dir: 'desc' }}
          onRowClick={(r) => setOpenParty(r.id)}
          onEdit={(r) => setForm({ kind: 'party', row: r })}
          searchPlaceholder="Search parties…"
          toolbar={
            <>
              <select className="input select-sm" value={partyType} onChange={(e) => setPartyType(e.target.value)} aria-label="Party type">
                <option value="">All types</option>
                {PARTY_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
              <select className="input select-sm" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
                <option value="">All statuses</option>
                {PARTY_STATUSES.map((t) => <option key={t}>{t}</option>)}
              </select>
              <button className="btn" onClick={exportParties} title="Export to Excel"><Download /></button>
              <button className="btn btn-primary" onClick={() => setForm({ kind: 'party' })}><Plus /> New party</button>
            </>
          }
          columns={[
            { key: 'name', label: 'Party', wrap: true },
            { key: 'pid', label: 'ID' },
            { key: 'type', label: 'Type' },
            { key: 'phone', label: 'Phone' },
            { key: 'last', label: 'Last entry', type: 'date' },
            { key: 'balance', label: 'Balance', type: 'money', signed: true },
            { key: 'status', label: '', type: 'status' },
          ]}
        />
      )}

      {tab === 'transactions' && <><ProjectMoneyCards data={data} /><Transactions data={data} rows={data.transactions} title="All transactions" /></>}

      {tab === 'requests' && <PaymentRequests data={data} />}

      {tab === 'accounts' && (
        <ListTable
          rows={v.accounts}
          onEdit={(r) => setForm({ kind: 'account', row: r })}
          toolbar={<button className="btn btn-primary" onClick={() => setForm({ kind: 'account' })}><Plus /> Add account</button>}
          columns={[
            { key: 'name', label: 'Account' },
            { key: 'type', label: 'Type' },
            { key: 'entries', label: 'Entries', type: 'number' },
            { key: 'in', label: 'Money in', type: 'money' },
            { key: 'out', label: 'Money out', type: 'money' },
            { key: 'balance', label: 'Balance', type: 'money', signed: true },
          ]}
        />
      )}

      {form?.kind === 'party' && (
        <FormDrawer open title={form.row ? 'Edit party' : 'New party'} fields={partyFields()} initial={form.row || { type: 'Client', opening_balance: 0 }}
          onClose={() => setForm(null)}
          onSubmit={(x) => form.row ? updateRow('parties', form.row.id, x) : createRow('parties', { ...x, pid: nextNumber(data.parties, 'pid', 'PID'), opening_balance: Number(x.opening_balance) || 0 })}
          onDelete={form.row && !data.transactions.some((t) => t.party_id === form.row.id) ? () => deleteRow('parties', form.row.id) : undefined} />
      )}
      {form?.kind === 'account' && (
        <FormDrawer open title={form.row ? 'Edit account' : 'New account'} initial={form.row || { type: 'Bank' }}
          fields={[{ key: 'name', label: 'Account name', required: true, placeholder: 'e.g. SBI Current A/c ••4021' }, { key: 'type', label: 'Type', type: 'select', options: ['Bank', 'Cash'], required: true }]}
          onClose={() => setForm(null)}
          onSubmit={(x) => form.row ? updateRow('bank_accounts', form.row.id, { name: x.name, type: x.type }) : createRow('bank_accounts', x)} />
      )}
      <PartyDrawer party={party} data={data} lines={v.lines} onClose={() => setOpenParty(null)} />
    </div>
  );
}

// Party statement: ledger lines, balance, and a quick "new entry" for this party.
function PartyDrawer({ party, data, lines, onClose }) {
  const [adding, setAdding] = useState(false);
  if (!party) return null;
  const mine = lines.filter((l) => l.party === party.name).sort((a, b) => (a.date < b.date ? 1 : -1));
  const advIn = openAdvances(party.id, 'Payment In', data.transactions);
  const advOut = openAdvances(party.id, 'Payment Out', data.transactions);
  const advTotal = [...advIn, ...advOut].reduce((a, t) => a + t.amount, 0);
  const openBills = data.transactions.filter((t) => t.party_id === party.id && ['Sales', 'Expense'].includes(t.category) && t.amount - (t.settled_amount || 0) > 0.5);
  const dueTotal = openBills.reduce((a, t) => a + t.amount - (t.settled_amount || 0), 0);
  async function runAuto() {
    const n = await autoSettle(party.id, data);
    alert(n ? `${n} adjustment(s) made. Oldest bills were settled from the oldest advances.` : 'Nothing to adjust: no advance matches an open bill.');
  }
  return (
    <>
      <Drawer open onClose={onClose} width={760} title={party.name} subtitle={`${party.type} · ${party.pid}${party.phone ? ' · ' + party.phone : ''}`}
        footer={<><div style={{ flex: 1 }} /><button className="btn btn-primary" onClick={() => setAdding(true)}><Plus /> New entry for this party</button></>}>
        <div className="detail-head">
          <div>
            <div className="muted" style={{ fontSize: 13 }}>{party.status}</div>
            <div className={'detail-amount ' + (party.balance < -0.5 ? 'neg-val' : '')}>{money(Math.abs(party.balance))}</div>
          </div>
          <StatusBadge value={party.status} />
        </div>
        <div className="seg-cards">
          <div className="seg-card"><div><div className="muted">Advance not adjusted</div><div className="big">{money(advTotal)}</div>
            <div className="sub">{advIn.length + advOut.length} payment(s) not linked to a bill</div></div></div>
          <div className="seg-card"><div><div className="muted">Open bills due</div><div className="big">{money(dueTotal)}</div>
            <div className="sub">{openBills.length} bill(s) not fully settled</div></div>
            {advTotal > 0.5 && dueTotal > 0.5 && <button className="btn btn-sm btn-primary" style={{ alignSelf: 'center' }} onClick={runAuto}>Auto-adjust</button>}</div>
        </div>
        <table className="mini-table">
          <thead><tr><th>Date</th><th>Entry</th><th>Project</th><th className="right">Debit</th><th className="right">Credit</th><th className="right">Balance</th></tr></thead>
          <tbody>
            {mine.length === 0 && <tr><td colSpan={6} className="muted">No entries yet</td></tr>}
            {mine.map((l, i) => (
              <tr key={i}>
                <td className="nowrap">{date(l.date)}</td>
                <td>{l.txn_type}<div className="muted" style={{ fontSize: 12 }}>{l.txn_no}</div></td>
                <td style={{ fontSize: 12.5 }}>{l.project}</td>
                <td className="right num">{l.debit ? money(l.debit) : ''}</td>
                <td className="right num">{l.credit ? money(l.credit) : ''}</td>
                <td className={'right num ' + (l.balance < 0 ? 'neg-val' : '')}>{money(l.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Drawer>
      <TransactionForm open={adding} onClose={() => setAdding(false)} data={data} defaultPartyId={party.id}
        defaultType={party.type === 'Client' ? 'Payment In' : 'Payment Out'} />
    </>
  );
}
