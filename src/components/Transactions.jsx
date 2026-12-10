import { useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Wallet, Download, Pencil, Printer, SlidersHorizontal, CalendarDays, ChevronDown, Search, FileText, Receipt, ArrowDownLeft, ArrowUpRight, Repeat, Truck, Info, CheckCircle2, X } from 'lucide-react';
import { Drawer } from './ui.jsx';
import { StatusBadge } from './Cells.jsx';
import TransactionForm from './TransactionForm.jsx';
import { isOpenBill, moneySummary, TXN_CATEGORIES, TXN_TYPES, TXN_GROUPS, mbTotal, amountInWords } from '../data/domain.js';
import { deleteTransaction, paymentsOfBill, billOfPayment, openAdvances, openBillsFor, advanceTypeFor, isAdvance, settleFromAdvance, unlinkPayment } from '../data/txnLogic.js';
import { printTransaction, excelTransaction, csvTransaction, DEFAULT_INCLUDE } from '../utils/invoice.js';
import ExportMenu from './ExportMenu.jsx';
import { useClickOutside } from '../utils/theme.js';
import { money, date } from '../utils/format.js';
import { db } from '../data/db.js';
import { nameOf } from '../reports/common.js';

const loadTxns = () => db.list('transactions');
const IN_TYPES = ['Payment In', 'I Received'];
const OUT_TYPES = ['Payment Out', 'I Paid'];
const GREEN = ['Payment In', 'I Received'];
const PINK = ['Payment Out', 'I Paid'];
const short = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
const iconOf = (t) => (IN_TYPES.includes(t.type) ? ArrowDownLeft : OUT_TYPES.includes(t.type) ? ArrowUpRight : t.type === 'Material Transfer' ? Truck : t.type === 'Party to Party Payment' || t.type === 'Journal Entry' ? Repeat : t.category === 'Sales' ? FileText : Receipt);
// Same short labels the client's app shows under the party name.
const typeLabel = (t) => (t.type === 'Sub Con Bill' ? 'Subcon Expense' : t.type);

// "+ Transaction" button with the coloured pop-over of every type.
export function NewTxnButton({ onPick }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useClickOutside(ref, () => setOpen(false), open);
  return (
    <div className="txn-pop-wrap" ref={ref}>
      <button className="btn btn-primary" onClick={() => setOpen(!open)}><Plus /> Transaction <ChevronDown size={14} /></button>
      {open && (
        <div className="txn-pop">
          {TXN_GROUPS.map((g) => (
            <div key={g}>
              <h6>{g}</h6>
              <div className="grid">
                {TXN_TYPES.filter((t) => t.group === g).map((t) => (
                  <button key={t.type} className={GREEN.includes(t.type) ? 'green' : PINK.includes(t.type) ? 'pink' : ''} onClick={() => { setOpen(false); onPick(t.type); }}>+ {t.type}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Transaction list like the client's app: date badge, party, details, amount + status.
export default function Transactions({ data, rows, projectId, partyId, showProject = true, left, title = 'Transactions' }) {
  const [cat, setCat] = useState('');
  const [proj, setProj] = useState(''); // '' all, '-' company entries (no project), else a project id
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [showFilter, setShowFilter] = useState(false);
  const [showDates, setShowDates] = useState(false);
  const [limit, setLimit] = useState(40);
  const [adding, setAdding] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [paying, setPaying] = useState(null);
  const [editing, setEditing] = useState(null);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows
      .filter((t) => (!proj || (proj === '-' ? !t.project_id : t.project_id === proj || t.to_project_id === proj)) && (!cat || t.category === cat) && (!type || t.type === type) && (!from || t.date >= from) && (!to || t.date <= to))
      .map((t) => ({
        ...t,
        project: nameOf(data.projectsById, t.project_id),
        party: t.type === 'Material Transfer' ? `${nameOf(data.projectsById, t.project_id)} → ${nameOf(data.projectsById, t.to_project_id)}` : t.to_party_id ? `${nameOf(data.partiesById, t.party_id)} → ${nameOf(data.partiesById, t.to_party_id)}` : nameOf(data.partiesById, t.party_id) || (t.category === 'My Account' ? 'My account' : '—'),
        due: isOpenBill(t) ? t.amount - (t.settled_amount || 0) : null,
      }))
      .filter((t) => !needle || [t.party, t.txn_no, t.type, t.description, t.project].some((x) => String(x || '').toLowerCase().includes(needle)))
      .sort((a, b) => (a.date === b.date ? String(b.created_at).localeCompare(String(a.created_at)) : a.date < b.date ? 1 : -1));
  }, [rows, proj, cat, type, from, to, q, data]);
  const filters = [proj, cat, type, from, to].filter(Boolean).length;
  const projLabel = proj === '-' ? 'Company (no project)' : proj ? nameOf(data.projectsById, proj) : '';
  // Projects that have entries in this list, for the Project filter.
  const projOptions = useMemo(() => [...new Set(rows.map((t) => t.project_id).filter(Boolean))].map((id) => ({ id, name: nameOf(data.projectsById, id) || '—' })).sort((a, b) => a.name.localeCompare(b.name)), [rows, data]);

  const exportOpts = () => {
    const columns = [{ key: 'date', label: 'Date', type: 'date' }, { key: 'txn_no', label: 'No.', type: 'text' }, { key: 'type', label: 'Type', type: 'text' }, { key: 'project', label: 'Project', type: 'text' },
      { key: 'party', label: 'Party', type: 'text' }, { key: 'description', label: 'Note', type: 'text' }, { key: 'amount', label: 'Amount', type: 'money' }, { key: 'status', label: 'Status', type: 'text' }];
    return { company: data.company?.[0]?.name, logo: data.company?.[0]?.logo, title, filterText: [projLabel, cat, type, from && 'from ' + from, to && 'to ' + to].filter(Boolean).join(', '), rowCount: list.length, rows: list, columns };
  };

  const viewingRow = viewing && data.transactionsById[viewing];

  return (
    <>
      <div className="toolbar-row">
        {left}
        <button className={'icon-box' + (filters ? ' on' : '')} title="Filter" onClick={() => setShowFilter(!showFilter)}><SlidersHorizontal />{cat || type ? <span className="bubble">{[cat, type].filter(Boolean).length}</span> : null}</button>
        <button className="icon-box" title="Date range" onClick={() => setShowDates(!showDates)}><CalendarDays />{from || to ? <span className="bubble">1</span> : null}</button>
        {showProject && !projectId && (
          <select className={'input select-sm' + (proj ? ' on' : '')} value={proj} onChange={(e) => setProj(e.target.value)} aria-label="Project">
            <option value="">All projects</option>
            <option value="-">Company (no project)</option>
            {projOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        {filters > 0 && <button className="link-btn" onClick={() => { setProj(''); setCat(''); setType(''); setFrom(''); setTo(''); }}>Clear Filter</button>}
        <label className="search" style={{ flex: '0 1 260px' }}>
          <Search /><input className="input" placeholder="Search party, number…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <div style={{ flex: 1 }} />
        <ExportMenu build={exportOpts} />
        <NewTxnButton onPick={setAdding} />
      </div>
      {(showFilter || showDates) && (
        <div className="toolbar-row">
          {showFilter && (
            <>
              <select className="input select-sm" value={cat} onChange={(e) => { setCat(e.target.value); setType(''); }} aria-label="Category">
                <option value="">All categories</option>
                {TXN_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
              <select className="input select-sm" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
                <option value="">All types</option>
                {TXN_TYPES.filter((t) => !cat || t.category === cat).map((t) => <option key={t.type}>{t.type}</option>)}
              </select>
            </>
          )}
          {showDates && (
            <>
              <input className="input select-sm" type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
              <span className="muted">to</span>
              <input className="input select-sm" type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
            </>
          )}
        </div>
      )}

      <div className="txn-feed">
        <div className="txn-feed-head"><span>Party Name</span><span>Details</span><span style={{ textAlign: 'right' }}>Amount</span></div>
        {list.length === 0 && <div className="empty" style={{ padding: 40 }}><p>No transactions{filters || q ? ' match the filter' : ' yet'}.</p></div>}
        {list.slice(0, limit).map((t) => {
          const Icon = iconOf(t);
          const dir = IN_TYPES.includes(t.type) ? 'in' : OUT_TYPES.includes(t.type) ? 'out' : '';
          const st = t.status === 'Paid' ? 'paid' : t.status === 'Unpaid' ? 'unpaid' : t.status === 'Partly Paid' ? 'partly' : '';
          return (
            <div key={t.id} className="txn-row" onClick={() => setViewing(t.id)}>
              <div className="txn-who">
                <div className={'date-badge ' + dir}><div className="d">{short(t.date)}</div><Icon /></div>
                <div style={{ minWidth: 0 }}>
                  <div className="nm">{t.party}</div>
                  <div className="ty">{typeLabel(t)} | #{t.txn_no}{showProject && t.project ? ` · ${t.project}` : ''}</div>
                </div>
              </div>
              <div className="txn-details">
                {t.description || ''}
                <div><span className="chip-mini">{t.cost_code_id ? nameOf(data.cost_codesById, t.cost_code_id) : t.payment_method || '-'}</span></div>
              </div>
              <div className="txn-amt">
                <div className={'a ' + dir}>{money(t.amount)}</div>
                {t.status && <span className={'st ' + st}>{t.status === 'Partly Paid' ? `due ${money(t.due)}` : t.status.toLowerCase()}</span>}
              </div>
            </div>
          );
        })}
        {list.length > limit && <div style={{ padding: 12, textAlign: 'center' }}><button className="btn btn-sm" onClick={() => setLimit(limit + 60)}>Show more ({list.length - limit} left)</button></div>}
      </div>

      <TransactionForm open={!!adding} onClose={() => setAdding(null)} data={data} projectId={projectId} defaultPartyId={partyId} defaultType={adding} />
      <TransactionForm open={!!paying} onClose={() => setPaying(null)} data={data} againstBill={paying} />
      <TransactionForm open={!!editing} onClose={() => setEditing(null)} data={data} editTxn={editing} />
      <TransactionDetail txn={viewingRow} data={data} onClose={() => setViewing(null)}
        onPay={(t) => { setViewing(null); setPaying(t); }} onEdit={(t) => { setViewing(null); setEditing(t); }} onOpen={(id) => setViewing(id)} />
    </>
  );
}

// Project Balance (in / out) and Margin (sales / expense) cards, as in the client's app.
export function ProjectMoneyCards({ data, projectId }) {
  const list = data.transactions.filter((t) => !projectId || t.project_id === projectId);
  const s = (types) => list.filter((t) => types.includes(t.type)).reduce((a, t) => a + t.amount, 0);
  const inn = s(['Payment In']);
  const out = s(['Payment Out']);
  const sales = s(['Sales Invoice', 'Material Sales']);
  const expense = s(['Material Purchase', 'Sub Con Bill', 'Other Expense', 'Equipment Expense']) - s(['Material Return']);
  return (
    <div className="bal-cards">
      <div className="bal-card">
        <div><div className="lbl">Project Balance</div><div className={'big ' + (inn - out < 0 ? 'neg-val' : '')}>{money(inn - out)}</div>
          <div className="sub">In: {money(inn)} <Info size={12} /> | Out: {money(out)} <Info size={12} /></div></div>
        <div className="ico"><Wallet /></div>
      </div>
      <div className="bal-card">
        <div><div className="lbl">Margin <Info size={12} /></div><div className={'big ' + (sales - expense < 0 ? 'neg-val' : '')}>{money(sales - expense)}</div>
          <div className="sub">Sales: {money(sales)} | Expense: {money(expense)}</div></div>
        <div className="ico purple"><Receipt /></div>
      </div>
    </div>
  );
}

// Company-wide cards on Finance → Transactions:
// Total Invoice = every sales invoice raised, and how much of it is still unpaid.
// Company Balance = opening balances of the cash / bank accounts + all money received − all money paid
// (company payments without a project included).
export function CompanyMoneyCards({ data }) {
  const m = moneySummary(data.transactions);
  const opening = (data.bank_accounts || []).reduce((a, b) => a + (Number(b.opening_balance) || 0), 0);
  const balance = opening + m.received - m.paid;
  return (
    <div className="bal-cards">
      <div className="bal-card">
        <div><div className="lbl">Total Invoice</div><div className="big">{money(m.sales)}</div>
          <div className="sub">Unpaid Invoice: {money(m.toReceive)}</div></div>
        <div className="ico purple"><Receipt /></div>
      </div>
      <div className="bal-card">
        <div><div className="lbl">Company Balance <span title="Opening balances of cash and bank accounts + money received − money paid"><Info size={12} /></span></div>
          <div className={'big ' + (balance < 0 ? 'neg-val' : '')}>{money(balance)}</div>
          <div className="sub">{opening ? <>Opening: {money(opening)} | </> : null}In: {money(m.received)} | Out: {money(m.paid)}</div></div>
        <div className="ico"><Wallet /></div>
      </div>
    </div>
  );
}

const INCLUDE_LABELS = { qty: 'Quantity', unit: 'Unit', rate: 'Rate', amount: 'Amount', hsn: 'HSN code', tax: 'Tax (CGST / SGST)', measurement: 'Measurement', shipping: 'Shipping address / site', billing: 'Billing address', header: 'Header / footer' };
const FORMATS = [
  { id: 'PDF', note: 'Print or save as PDF' },
  { id: 'Excel', note: 'Spreadsheet file (.xlsx)' },
  { id: 'CSV', note: 'Plain table for Excel, Sheets, Tally' },
  { id: 'RA Bill', note: 'Previous, this bill and up-to-date qty' },
  { id: 'Proforma', note: 'Quotation-style, no payments' },
];

export function DownloadOptions({ txn, data, onClose }) {
  const [format, setFormat] = useState('PDF');
  const [inc, setInc] = useState(DEFAULT_INCLUDE);
  if (!txn) return null;
  const isBill = (txn.items || []).length > 0;
  const formats = isBill ? FORMATS : FORMATS.filter((f) => ['PDF', 'Excel', 'CSV'].includes(f.id));
  function go() {
    if (format === 'Excel') excelTransaction(txn, data, inc);
    else if (format === 'CSV') csvTransaction(txn, data, inc);
    else printTransaction(txn, data, format, inc);
    onClose();
  }
  return (
    <Drawer open onClose={onClose} title="Download options" subtitle={`${txn.type} · ${txn.txn_no}`} width={480}
      footer={<><div style={{ flex: 1 }} /><button className="btn" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={go}><Download /> Download</button></>}>
      <div className="form-section" style={{ marginTop: 0 }}>Download format</div>
      <div className="radio-cards">
        {formats.map((f) => (
          <label key={f.id} className={'radio-card' + (format === f.id ? ' on' : '')}>
            <input type="radio" name="fmt" checked={format === f.id} onChange={() => setFormat(f.id)} />
            <span>{f.id}<small>{f.note}</small></span>
          </label>
        ))}
      </div>
      <div className="form-section">Include in document</div>
      <div className="check-grid">
        {Object.keys(INCLUDE_LABELS).map((k) => (
          <label key={k} className="check-field"><input type="checkbox" checked={!!inc[k]} onChange={(e) => setInc({ ...inc, [k]: e.target.checked })} /> {INCLUDE_LABELS[k]}</label>
        ))}
      </div>
      <p className="hint" style={{ marginTop: 16 }}>PDF opens the print window. Choose “Save as PDF” as the printer to download the file.</p>
    </Drawer>
  );
}

export function TransactionDetail({ txn, data, onClose, onPay, onEdit, onOpen }) {
  const [download, setDownload] = useState(false);
  if (!txn) return null;
  const isBillType = ['Sales', 'Expense'].includes(txn.category);
  const payments = isBillType ? paymentsOfBill(txn, data.transactions) : [];
  const settled = txn.settled_amount || 0;
  const due = txn.amount - settled;
  const open = isOpenBill(txn);
  const paysBill = txn.category === 'Payment' ? billOfPayment(txn, data.transactions) : null;
  const wo = txn.work_order_id && data.work_orders?.find((w) => w.id === txn.work_order_id);
  const party = nameOf(data.partiesById, txn.party_id);
  const adj = txn.adjustments || [];
  const advances = isBillType && open ? openAdvances(txn.party_id, advanceTypeFor(txn), data.transactions) : [];
  const advanceTotal = advances.reduce((a, x) => a + x.amount, 0);
  const advanceOf = isAdvance(txn, data.transactions) && txn.amount > 0.005;
  const openBills = advanceOf ? openBillsFor(txn, data.transactions) : [];
  async function adjustAll() {
    let bill = txn;
    for (const a of advances) {
      if (bill.amount - (bill.settled_amount || 0) <= 0.5) break;
      await settleFromAdvance(bill, a, { ...data, transactions: await loadTxns() });
      bill = (await loadTxns()).find((t) => t.id === txn.id);
    }
  }

  async function remove() {
    const extra = payments.length ? `\n\n${payments.length} payment(s) against it will stay, as advance (on account).` : '';
    if (!confirm(`Delete ${txn.txn_no}?${extra}\n\nYou can restore it later from Settings → Delete logs.`)) return;
    await deleteTransaction(txn, data);
    onClose();
  }

  return (
    <>
      <Drawer
        open
        width={560}
        accent
        onClose={onClose}
        title={txn.type.toUpperCase()}
        subtitle={`Entry by ${(nameOf(data.usersById, txn.created_by) || '—').toUpperCase()} · ${txn.txn_no} · ${date(txn.date)}`}
        actions={
          <div className="inline-form">
            <button className="btn btn-ghost icon-btn" title="Print" onClick={() => printTransaction(txn, data)}><Printer /></button>
            <button className="btn btn-ghost icon-btn" title="Download options" onClick={() => setDownload(true)}><Download /></button>
            {txn.type !== 'Material Transfer' && <button className="btn btn-ghost icon-btn" title="Edit" onClick={() => onEdit(txn)}><Pencil /></button>}
            <button className="btn btn-ghost icon-btn" title="Delete" onClick={remove}><Trash2 /></button>
          </div>
        }
        footer={
          <>
            <span className="approved-foot"><CheckCircle2 size={15} /> APPROVED</span>
            <div style={{ flex: 1 }} />
            {open && <button className="btn btn-primary" onClick={() => onPay(txn)}><Wallet /> {txn.category === 'Sales' ? 'Payment In' : 'Settle Bill'}</button>}
          </>
        }
      >
        <div className="detail-head">
          <div>
            <div className="muted" style={{ fontSize: 13 }}>
              {txn.to_party_id ? `${party} → ${nameOf(data.partiesById, txn.to_party_id)}` : txn.type === 'Material Transfer' ? `${nameOf(data.projectsById, txn.project_id)} → ${nameOf(data.projectsById, txn.to_project_id)}` : `${party || '—'} · ${nameOf(data.partiesById, txn.party_id, 'type') || txn.category}`}
            </div>
            <div className="detail-amount">{money(txn.amount)}</div>
          </div>
          {txn.status && <StatusBadge value={txn.status} />}
        </div>

        {txn.items?.length > 0 && (
          <table className="mini-table" style={{ marginBottom: 16 }}>
            <thead><tr><th>Item</th><th className="right">Qty</th><th className="right">Rate</th><th className="right">Amount</th></tr></thead>
            <tbody>
              {txn.items.map((i, k) => (
                <tr key={k}>
                  <td>{i.name}
                    {i.description && <div className="muted" style={{ fontSize: 11.5, whiteSpace: 'pre-wrap' }}>{i.description}</div>}
                    {i.measurements?.length > 0 && <div className="muted" style={{ fontSize: 11.5 }}>Measurement book: {i.measurements.length} lines = {mbTotal(i.measurements, i.unit)} {i.unit}</div>}
                    {i.task_id && <div className="muted" style={{ fontSize: 11.5 }}>BOQ item</div>}
                  </td>
                  <td className="right num">{i.qty} {i.unit}</td><td className="right num">{money(i.rate)}</td><td className="right num">{money(i.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <dl className="kv">
          {txn.items?.length > 0 && txn.type !== 'Material Transfer' && (
            <>
              <dt>Sub total</dt><dd>{money(txn.subtotal)}</dd>
              <dt>Discount</dt><dd>{money(txn.discount || 0)}</dd>
              <dt>Additional charges</dt><dd>{money(txn.additional_charges || 0)}</dd>
              {txn.tax > 0 && <><dt>GST {txn.gst_pct ? `${txn.gst_pct}%` : ''}</dt><dd>{money(txn.tax)}</dd></>}
              <dt><b>Total amount</b></dt><dd><b>{money(txn.subtotal - (txn.discount || 0) + (txn.additional_charges || 0) + (txn.tax || 0))}</b></dd>
              {adj.filter((a) => a.kind === 'deduction').map((a, i) => <FragmentKV key={'d' + i} k={a.name || 'Deduction'} v={'−' + money(a.amount)} />)}
              {adj.filter((a) => a.kind === 'retention').map((a, i) => <FragmentKV key={'r' + i} k={a.name || 'Retention'} v={'−' + money(a.amount)} />)}
              {!adj.length && txn.deduction > 0 && <><dt>Post-tax deductions</dt><dd>{money(txn.deduction)}</dd></>}
              {!adj.length && txn.retention > 0 && <><dt>Retention</dt><dd>−{money(txn.retention)}</dd></>}
              {txn.round_off ? <><dt>Round off</dt><dd>{money(txn.round_off)}</dd></> : null}
              <dt><b>Net amount</b></dt><dd><b>{money(txn.amount)}</b></dd>
            </>
          )}
          {!txn.items?.length && txn.tax > 0 && <><dt>Sub total</dt><dd>{money(txn.subtotal)}</dd><dt>GST {txn.gst_pct}%</dt><dd>{money(txn.tax)}</dd></>}
          {isBillType && (
            <>
              <dt>Settled Amount</dt><dd>{money(settled)}</dd>
            </>
          )}
          {wo && <><dt>Work order</dt><dd>{wo.wo_no} · {wo.title}</dd></>}
          {paysBill && <><dt>Against</dt><dd><button className="link-btn" onClick={() => onOpen(paysBill.id)}>{paysBill.type} {paysBill.txn_no}</button></dd></>}
          {txn.payment_method && <><dt>Method</dt><dd>{txn.payment_method}</dd></>}
          {txn.bank_account_id && <><dt>Account</dt><dd>{nameOf(data.bank_accountsById, txn.bank_account_id)}</dd></>}
          {txn.reference_no && <><dt>Reference</dt><dd>{txn.reference_no}</dd></>}
          {txn.document_no && <><dt>{txn.category === 'Expense' ? 'Vendor bill no.' : 'Document no.'}</dt><dd>{txn.document_no}</dd></>}
          {txn.cost_code_id && <><dt>Cost code</dt><dd>{nameOf(data.cost_codesById, txn.cost_code_id)}</dd></>}
          {txn.task_id && <><dt>Task</dt><dd>{nameOf(data.tasksById, txn.task_id)}</dd></>}
          {txn.description && <><dt>Note</dt><dd>{txn.description}</dd></>}
          <dt>In words</dt><dd style={{ fontSize: 12.5 }}>{amountInWords(txn.amount)}</dd>
        </dl>

        {isBillType && <div className="balance-due-row"><span>Balance Due</span><span>{money(Math.max(0, due))}</span></div>}

        {txn.terms && (
          <>
            <div className="form-section" style={{ margin: '18px 0 6px' }}>Terms & conditions</div>
            <p className="hint" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{txn.terms}</p>
          </>
        )}

        {isBillType && (
          <>
            <div className="form-section" style={{ margin: '18px 0 8px' }}>Settled payments ({payments.length})</div>
            {payments.length === 0 ? <p className="hint" style={{ margin: 0 }}>No payment recorded against this yet.</p> : (
              <table className="mini-table">
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} style={{ cursor: 'pointer' }} onClick={() => onOpen(p.id)}>
                      <td>{date(p.date)}</td><td>{p.txn_no}</td><td>{p.payment_method}</td><td className="right num">{money(p.amount)}</td>
                      <td className="right"><button className="link-btn" title="Take this payment off the bill; it becomes advance again"
                        onClick={(e) => { e.stopPropagation(); if (confirm(`Remove ${p.txn_no} from this bill? It will stay as advance for the party.`)) unlinkPayment(p, data); }}>Remove</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {open && advances.length > 0 && (
              <div className="advance-box">
                <div className="row-between">
                  <b>Advance available: {money(advanceTotal)}</b>
                  <button className="btn btn-sm btn-primary" onClick={adjustAll}>Adjust advance</button>
                </div>
                <p className="hint" style={{ margin: '4px 0 8px' }}>{party} has {advances.length} {txn.category === 'Sales' ? 'payment(s) received' : 'payment(s) made'} not linked to any bill. Use them to settle this bill.</p>
                <table className="mini-table"><tbody>
                  {advances.map((a) => (
                    <tr key={a.id}>
                      <td>{date(a.date)}</td><td>{a.txn_no}</td><td className="right num">{money(a.amount)}</td>
                      <td className="right"><button className="btn btn-sm" onClick={() => settleFromAdvance(txn, a, data)}>Adjust {money(Math.min(a.amount, due))}</button></td>
                    </tr>
                  ))}
                </tbody></table>
              </div>
            )}
          </>
        )}

        {advanceOf && (
          <div className="advance-box">
            <b>Advance (on account): {money(txn.amount)}</b>
            <p className="hint" style={{ margin: '4px 0 8px' }}>This payment is not linked to any bill yet. {openBills.length ? 'Adjust it against an open bill:' : 'There is no open bill for this party right now.'}</p>
            {openBills.length > 0 && (
              <table className="mini-table"><tbody>
                {openBills.map((b) => (
                  <tr key={b.id}>
                    <td>{date(b.date)}</td><td><button className="link-btn" onClick={() => onOpen(b.id)}>{b.txn_no}</button></td><td>{b.type}</td>
                    <td className="right num">due {money(b.amount - (b.settled_amount || 0))}</td>
                    <td className="right"><button className="btn btn-sm" onClick={() => settleFromAdvance(b, txn, data)}>Adjust</button></td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </div>
        )}
      </Drawer>
      {download && <DownloadOptions txn={txn} data={data} onClose={() => setDownload(false)} />}
    </>
  );
}

function FragmentKV({ k, v }) {
  return <><dt>{k}</dt><dd>{v}</dd></>;
}
