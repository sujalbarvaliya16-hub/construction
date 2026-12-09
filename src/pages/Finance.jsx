import { useMemo, useRef, useState } from 'react';
import { Plus, Download, Landmark, Banknote, Pencil, FileText } from 'lucide-react';
import { useData, useTabParam, nextNumber } from '../data/hooks.js';
import { createRow, updateRow, deleteRow } from '../data/db.js';
import { moneySummary, PARTY_TYPES, partyStatus, PARTY_STATUSES } from '../data/domain.js';
import ExportMenu from '../components/ExportMenu.jsx';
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
  const [statementOf, setStatement] = useState(null); // bank account whose statement is open
  const onScreen = useRef({ rows: null, q: '' }); // rows on screen in the party list, for exports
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
      const opening = Number(a.opening_balance) || 0;
      return { ...a, in: inn, out, opening, balance: opening + inn - out, entries: t.length };
    });
    const requests = data.payment_requests.map((r) => ({ ...r, project: nameOf(data.projectsById, r.project_id), party: nameOf(data.partiesById, r.party_id), requested: nameOf(data.usersById, r.requested_by) }));
    return { parties, accounts, requests, lines, money: moneySummary(data.transactions) };
  }, [data]);

  if (!data) return <Loading />;
  const shownParties = v.parties.filter((p) => (!partyType || p.type === partyType) && (!status || p.status === status));
  // The list reports which rows are on screen (type, status, search and sort all applied); the export uses those.
  const exportParties = () => {
    const columns = [{ key: 'name', label: 'Party', type: 'text' }, { key: 'pid', label: 'ID', type: 'text' }, { key: 'type', label: 'Type', type: 'text' }, { key: 'phone', label: 'Phone', type: 'text' },
      { key: 'debit', label: 'Debit', type: 'money' }, { key: 'credit', label: 'Credit', type: 'money' }, { key: 'balance', label: 'Balance', type: 'money' }, { key: 'status', label: 'Status', type: 'text' }];
    const rows = onScreen.current.rows || shownParties;
    return { company: data.company[0]?.name, logo: data.company[0]?.logo, title: 'Party balances', filterText: [partyType, status, onScreen.current.q && `search “${onScreen.current.q}”`].filter(Boolean).join(', '), rowCount: rows.length, rows, columns };
  };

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
          onShown={(rows, q) => { onScreen.current = { rows, q }; }}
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
              <ExportMenu build={exportParties} className="btn" />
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
        <div className="acct-page">
          <div className="acct-head">
            <h3>Company Cash &amp; Bank Accounts</h3>
            <button className="btn btn-primary" onClick={() => setForm({ kind: 'account' })}><Plus /> New Bank Account</button>
          </div>
          {[['Cash account', v.accounts.filter((a) => a.type === 'Cash')], ['Bank accounts', v.accounts.filter((a) => a.type !== 'Cash')]].map(([label, list]) => (
            <div key={label}>
              <div className="acct-group">{label}</div>
              {list.length === 0 && <div className="card acct-empty">{label === 'Cash account' ? 'No cash account yet.' : 'No bank account yet. Add one with “New Bank Account”.'}</div>}
              {list.map((a) => (
                <div key={a.id} className="card acct-card">
                  <div className="acct-top">
                    <span className={'acct-ico' + (a.type === 'Cash' ? ' cash' : '')}>{a.type === 'Cash' ? <Banknote /> : <Landmark />}</span>
                    <div className="acct-name"><b>{a.bank_name || a.name}</b>{a.bank_name && a.name !== a.bank_name && <small>{a.name}</small>}{a.account_no && <small>A/C: {a.account_no}</small>}</div>
                    <div className={'acct-bal' + (a.balance < 0 ? ' neg-val' : '')}>{money(a.balance)}</div>
                    <button className="btn btn-sm" onClick={() => setStatement(a)}><FileText /> View Statement</button>
                    <button className="btn btn-ghost icon-btn" title="Edit" onClick={() => setForm({ kind: 'account', row: a })}><Pencil /></button>
                  </div>
                  {a.type !== 'Cash' && (
                    <dl className="acct-grid">
                      <div><dt>A/C holder</dt><dd>{a.holder_name || '—'}</dd></div>
                      <div><dt>IFSC code</dt><dd>{a.ifsc || '—'}</dd></div>
                      <div><dt>UPI</dt><dd>{a.upi || '—'}</dd></div>
                      <div><dt>PAN</dt><dd>{a.pan || '—'}</dd></div>
                      <div><dt>Opening balance</dt><dd>{money(a.opening)}</dd></div>
                      <div><dt>Bank address</dt><dd>{a.bank_address || '—'}</dd></div>
                    </dl>
                  )}
                  {a.type === 'Cash' && Number(a.opening) !== 0 && <dl className="acct-grid"><div><dt>Opening balance</dt><dd>{money(a.opening)}</dd></div></dl>}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {form?.kind === 'party' && (
        <FormDrawer open title={form.row ? 'Edit party' : 'New party'} fields={partyFields()} initial={form.row || { type: 'Client', opening_balance: 0 }}
          onClose={() => setForm(null)}
          onSubmit={(x) => form.row ? updateRow('parties', form.row.id, x) : createRow('parties', { ...x, pid: nextNumber(data.parties, 'pid', 'PID'), opening_balance: Number(x.opening_balance) || 0 })}
          onDelete={form.row && !data.transactions.some((t) => t.party_id === form.row.id) ? () => deleteRow('parties', form.row.id) : undefined} />
      )}
      {form?.kind === 'account' && (
        <FormDrawer open title={form.row ? 'Edit account' : 'New bank account'} initial={form.row || { type: 'Bank', opening_balance: 0 }}
          fields={[
            { key: 'name', label: 'Account name', required: true, placeholder: 'e.g. SBI Current A/c' },
            { key: 'type', label: 'Type', type: 'select', options: ['Bank', 'Cash'], required: true, half: true },
            { key: 'opening_balance', label: 'Opening balance', type: 'money', half: true, help: 'What the account held before you started using this app.' },
            { key: 'holder_name', label: 'Account holder name' },
            { key: 'bank_name', label: 'Bank name', half: true },
            { key: 'account_no', label: 'Account number', half: true },
            { key: 'ifsc', label: 'IFSC code', half: true },
            { key: 'pan', label: 'PAN number', half: true },
            { key: 'upi', label: 'UPI ID / number', help: 'e.g. name@bank or a mobile number' },
            { key: 'bank_address', label: 'Bank address', type: 'textarea' },
          ]}
          onClose={() => setForm(null)}
          onSubmit={(x) => {
            const row = { ...x, opening_balance: Number(x.opening_balance) || 0, ifsc: (x.ifsc || '').toUpperCase().trim(), pan: (x.pan || '').toUpperCase().trim() };
            return form.row ? updateRow('bank_accounts', form.row.id, row) : createRow('bank_accounts', row);
          }}
          onDelete={form.row && !data.transactions.some((t) => t.bank_account_id === form.row.id) ? () => deleteRow('bank_accounts', form.row.id) : undefined} />
      )}
      <AccountStatement account={statementOf} data={data} onClose={() => setStatement(null)} />
      <PartyDrawer party={party} data={data} lines={v.lines} onClose={() => setOpenParty(null)} />
    </div>
  );
}

// Every receipt and payment that went through one account, with the running balance.
function AccountStatement({ account, data, onClose }) {
  if (!account) return null;
  const list = data.transactions
    .filter((t) => t.bank_account_id === account.id && ['Payment In', 'I Received', 'Payment Out', 'I Paid'].includes(t.type))
    .sort((a, b) => (a.date === b.date ? String(a.created_at).localeCompare(String(b.created_at)) : a.date < b.date ? -1 : 1));
  let run = Number(account.opening_balance) || 0;
  const rows = list.map((t) => {
    const inn = ['Payment In', 'I Received'].includes(t.type);
    run += inn ? t.amount : -t.amount;
    return { t, inn, bal: run };
  });
  return (
    <Drawer open onClose={onClose} width={720} title={account.name} subtitle={[account.bank_name, account.account_no && `A/C ${account.account_no}`].filter(Boolean).join(' · ') || account.type}>
      <div className="detail-head">
        <div><div className="muted" style={{ fontSize: 13 }}>Current balance</div><div className={'detail-amount ' + (run < 0 ? 'neg-val' : '')}>{money(run)}</div></div>
      </div>
      <table className="mini-table stmt">
        <thead><tr><th className="d-only">Date</th><th>Entry</th><th className="d-only">Party</th><th className="right d-only">In</th><th className="right d-only">Out</th><th className="right m-only">Amount</th><th className="right">Balance</th></tr></thead>
        <tbody>
          <tr><td className="d-only" /><td className="muted">Opening balance</td><td className="d-only" /><td className="d-only" /><td className="d-only" /><td className="m-only" /><td className="right num">{money(Number(account.opening_balance) || 0)}</td></tr>
          {rows.length === 0 && <tr><td colSpan={7} className="muted">No entries through this account yet</td></tr>}
          {[...rows].reverse().map(({ t, inn, bal }) => (
            <tr key={t.id}>
              <td className="nowrap d-only">{date(t.date)}</td>
              <td>{t.type}<div className="muted" style={{ fontSize: 12 }}>{t.txn_no}<span className="m-only"> · {date(t.date)}</span></div>
                <div className="m-only muted" style={{ fontSize: 12 }}>{data.partiesById[t.party_id]?.name || ''}</div></td>
              <td className="d-only" style={{ fontSize: 12.5 }}>{data.partiesById[t.party_id]?.name || ''}</td>
              <td className="right num d-only">{inn ? money(t.amount) : ''}</td>
              <td className="right num d-only">{inn ? '' : money(t.amount)}</td>
              <td className={'right num m-only ' + (inn ? 'pos-val' : 'neg-val')}>{inn ? '+' : '−'}{money(t.amount)}</td>
              <td className={'right num ' + (bal < 0 ? 'neg-val' : '')}>{money(bal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Drawer>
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
  // Statement of this one party: every entry with its running balance, newest first.
  const statement = () => ({
    company: data.company[0]?.name, logo: data.company[0]?.logo, title: `Statement - ${party.name}`,
    filterText: `${party.type}${party.phone ? ' · ' + party.phone : ''} · balance ${money(Math.abs(party.balance))} ${party.status}`, rowCount: mine.length,
    rows: mine.map((l) => ({ ...l, entry: `${l.txn_type} ${l.txn_no || ''}`.trim() })),
    columns: [{ key: 'date', label: 'Date', type: 'date' }, { key: 'entry', label: 'Entry', type: 'text' }, { key: 'project', label: 'Project', type: 'text' },
      { key: 'debit', label: 'Debit', type: 'money' }, { key: 'credit', label: 'Credit', type: 'money' }, { key: 'balance', label: 'Balance', type: 'money' }],
  });
  async function runAuto() {
    const n = await autoSettle(party.id, data);
    alert(n ? `${n} adjustment(s) made. Oldest bills were settled from the oldest advances.` : 'Nothing to adjust: no advance matches an open bill.');
  }
  return (
    <>
      <Drawer open onClose={onClose} width={760} title={party.name} subtitle={`${party.type} · ${party.pid}${party.phone ? ' · ' + party.phone : ''}`}
        footer={<><ExportMenu className="btn" label=" Statement" build={statement} /><div style={{ flex: 1 }} /><button className="btn btn-primary" onClick={() => setAdding(true)}><Plus /> New entry for this party</button></>}>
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
        <table className="mini-table stmt">
          <thead><tr><th className="d-only">Date</th><th>Entry</th><th className="d-only">Project</th><th className="right d-only">Debit</th><th className="right d-only">Credit</th><th className="right m-only">Amount</th><th className="right">Balance</th></tr></thead>
          <tbody>
            {mine.length === 0 && <tr><td colSpan={7} className="muted">No entries yet</td></tr>}
            {mine.map((l, i) => (
              <tr key={i}>
                <td className="nowrap d-only">{date(l.date)}</td>
                <td>{l.txn_type}<div className="muted" style={{ fontSize: 12 }}>{l.txn_no}<span className="m-only"> · {date(l.date)}</span></div>
                  <div className="m-only muted" style={{ fontSize: 12 }}>{l.project}</div></td>
                <td className="d-only" style={{ fontSize: 12.5 }}>{l.project}</td>
                <td className="right num d-only">{l.debit ? money(l.debit) : ''}</td>
                <td className="right num d-only">{l.credit ? money(l.credit) : ''}</td>
                <td className="right num m-only">{l.debit ? <>Dr {money(l.debit)}</> : <>Cr {money(l.credit)}</>}</td>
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
