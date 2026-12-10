import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, ListChecks, UserPlus, ArrowLeft, Search, Building2 } from 'lucide-react';
import { Drawer, Field, validate } from './ui.jsx';
import MeasurementBook from './MeasurementBook.jsx';
import { TXN_TYPES, TXN_GROUPS, txnType, PAY_METHODS, UNITS, PARTY_TYPES, isOpenBill, billStatus, mbTotal } from '../data/domain.js';
import { createRow } from '../data/db.js';
import { nextNumber } from '../data/hooks.js';
import { saveTransaction, payNow, billTotals, adjAmount, advanceFor, settleNewBill } from '../data/txnLogic.js';
import { woProgress } from '../data/workOrders.js';
import { money, todayISO } from '../utils/format.js';

// Picking one of these units opens the Measurement Book at once (size-based units).
const MEASURED_UNITS = ['sqft', 'sqm', 'cum', 'cft', 'rmt', 'mtr', 'brass'];
const blankLine = () => ({ name: '', qty: '', unit: 'nos', rate: '' });
const ADJ_LABEL = { charge: 'Additional charge', deduction: 'Deduction', retention: 'Retention' };
const LIB_KIND = { charge: 'additional_charge', deduction: 'deduction', retention: 'retention' };
const num = (x) => Number(x) || 0;

// Turn an old bill (with only deduction / retention numbers) into adjustment lines for editing.
function adjustmentsOf(t) {
  if (t.adjustments?.length) return t.adjustments.map((a) => ({ ...a, mode: a.mode || 'Fixed', value: a.value ?? a.amount }));
  const out = [];
  if (t.additional_charges) out.push({ kind: 'charge', name: 'Additional charges', mode: 'Fixed', value: t.additional_charges });
  if (t.deduction) out.push({ kind: 'deduction', name: 'Deduction', mode: 'Fixed', value: t.deduction });
  if (t.retention) out.push({ kind: 'retention', name: 'Retention', mode: 'Fixed', value: t.retention });
  return out;
}

// One form for every transaction in the "+ Transaction" menu.
export default function TransactionForm({ open, onClose, data, projectId, defaultType, defaultPartyId, againstBill, editTxn, workOrderId }) {
  const [picking, setPicking] = useState(false);
  const [choosingProject, setChoosingProject] = useState(false); // first step when no project is known yet
  const [projQ, setProjQ] = useState('');
  const [v, setV] = useState({});
  const [lines, setLines] = useState([blankLine()]);
  const [adj, setAdj] = useState([]);
  const [errors, setErrors] = useState({});
  const [mb, setMb] = useState(null); // line index for the measurement book
  const [boqOpen, setBoqOpen] = useState(false);
  const [quick, setQuick] = useState(null); // { field, name, type, phone }
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({}); setMb(null); setBoqOpen(false); setQuick(null); setSaving(false);
    if (editTxn) {
      const t = editTxn;
      const taxable = (t.subtotal || 0) - (t.discount || 0) + (t.additional_charges || 0);
      setV({ ...t, gst: t.gst_pct ?? (taxable ? Math.round((t.tax / taxable) * 100) : 0), round: !!t.round_off, paid_now: false, amount: t.items?.length ? t.amount : t.subtotal ?? t.amount });
      setLines(t.items?.length ? t.items.map((i) => ({ ...i })) : [blankLine()]);
      setAdj(adjustmentsOf(t));
      setPicking(false); setChoosingProject(false);
      return;
    }
    const wo = workOrderId && data.work_orders?.find((w) => w.id === workOrderId);
    const t = againstBill ? (againstBill.category === 'Sales' ? 'Payment In' : 'Payment Out') : wo ? 'Sub Con Bill' : defaultType || 'Payment In';
    setPicking(!againstBill && !defaultType && !wo);
    // Opened from the dashboard or Finance (no project yet): pick the project first, or Skip for a company entry.
    setChoosingProject(!againstBill && !wo && !projectId);
    setProjQ('');
    setV({
      type: t, date: todayISO(), project_id: againstBill?.project_id || wo?.project_id || projectId || '', party_id: againstBill?.party_id || wo?.vendor_id || defaultPartyId || '',
      bill_id: againstBill?.id || '', amount: againstBill ? Math.round((againstBill.amount - (againstBill.settled_amount || 0)) * 100) / 100 : '',
      payment_method: 'Cash', bank_account_id: data.bank_accounts[0]?.id || '', gst: t === 'Sales Invoice' || t === 'Material Purchase' ? 18 : 0, discount: '',
      paid_now: !!txnType(t)?.paidNow, description: '', terms: t === 'Sales Invoice' ? data.company?.[0]?.terms || '' : '', work_order_id: '',
    });
    setLines([blankLine()]);
    setAdj([]);
    if (wo) loadWorkOrder(wo);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const def = txnType(v.type) || TXN_TYPES[0];
  // Payments and notes can be made by the company without a project; bills and expenses belong to a project.
  const projectOptional = ['payment', 'p2p', 'simple', 'journal', 'mine'].includes(def.kind);
  function chooseProject(id) {
    setV((s) => ({ ...s, project_id: id }));
    setChoosingProject(false);
  }
  const set = (k, val) => setV((s) => ({ ...s, [k]: val }));
  function chooseType(type) {
    const d = txnType(type);
    setV((s) => ({ ...s, type, paid_now: !!d.paidNow, bill_id: '', work_order_id: '', gst: type === 'Sales Invoice' || type === 'Material Purchase' ? 18 : 0,
      terms: type === 'Sales Invoice' ? data.company?.[0]?.terms || '' : '', party_id: d.party && s.party_id && !d.party.includes(data.partiesById[s.party_id]?.type) ? '' : s.party_id }));
    setLines([blankLine()]); setAdj([]); setErrors({}); setPicking(false);
  }

  const partyList = (types) => {
    const list = types ? data.parties.filter((p) => types.includes(p.type)) : data.parties;
    return (list.length ? list : data.parties).map((p) => ({ value: p.id, label: `${p.name} · ${p.type}` })).sort((a, b) => a.label.localeCompare(b.label));
  };
  const projectOptions = data.projects.map((p) => ({ value: p.id, label: p.name }));
  const accountOptions = data.bank_accounts.map((b) => ({ value: b.id, label: b.name }));

  const openBills = useMemo(() => {
    if (def.kind !== 'payment' || !v.party_id) return [];
    const wantSales = v.type === 'Payment In';
    return data.transactions.filter((t) => t.party_id === v.party_id && (isOpenBill(t) || t.id === v.bill_id) && (t.category === 'Sales') === wantSales);
  }, [def, v.party_id, v.type, v.bill_id, data.transactions]);

  const workOrders = useMemo(
    () => (data.work_orders || []).filter((w) => w.project_id === v.project_id && (!v.party_id || w.vendor_id === v.party_id) && w.status === 'Approved'),
    [data.work_orders, v.project_id, v.party_id]
  );

  function loadWorkOrder(wo) {
    const prog = woProgress(wo, data, editTxn?.id);
    setV((s) => ({ ...s, work_order_id: wo.id, party_id: wo.vendor_id, project_id: wo.project_id, gst: wo.gst || 0 }));
    setLines(wo.items.map((it) => ({ name: it.name, unit: it.unit, rate: it.rate, qty: Math.max(0, Math.round(prog[it.id].unbilled * 100) / 100), wo_item_id: it.id, task_id: it.task_id })));
    setAdj(wo.retention_pct ? [{ kind: 'retention', name: `Retention ${wo.retention_pct}%`, mode: 'Percent', value: wo.retention_pct }] : []);
  }

  // Item name suggestions: rate library, BOQ tasks or materials, depending on the type.
  const suggestions = useMemo(() => {
    const lib = (kind) => (data.library_items || []).filter((x) => x.kind === kind).map((x) => ({ name: x.name, unit: x.unit, rate: x.rate, hsn: x.hsn }));
    if (['Material Purchase', 'Material Sales', 'Material Return'].includes(v.type)) return data.materials.map((m) => ({ name: m.name, unit: m.unit, material_id: m.id }));
    if (v.type === 'Sub Con Bill') return lib('subcon_rate');
    return lib('rate');
  }, [v.type, data]);

  const setLine = (i, k, val) => setLines((ls) => ls.map((l, j) => {
    if (j !== i) return l;
    const next = { ...l, [k]: val };
    if (k === 'name') {
      const s = suggestions.find((x) => x.name === val);
      if (s) Object.assign(next, { unit: s.unit || next.unit, rate: s.rate ?? next.rate, material_id: s.material_id, hsn: s.hsn });
    }
    return next;
  }));

  const totals = billTotals(lines, { gst: v.gst, discount: v.discount, round: v.round }, adj);
  const expenseTotals = billTotals([{ qty: 1, rate: num(v.amount) }], { gst: v.gst });

  // BOQ items of the project, with what is done and not yet billed.
  const boq = useMemo(() => {
    if (!v.project_id) return [];
    return data.tasks.filter((t) => t.project_id === v.project_id).map((t) => {
      const inThis = editTxn?.type === 'Sales Invoice' ? (editTxn.items || []).filter((i) => i.task_id === t.id).reduce((a, i) => a + num(i.qty), 0) : 0;
      const billed = (t.billed_qty || 0) - inThis;
      return { ...t, billed, unbilled: Math.max(0, Math.round((t.done_qty - billed) * 100) / 100) };
    });
  }, [data.tasks, v.project_id, editTxn]);

  function addBoq(t) {
    const line = { name: t.name, qty: t.unbilled || '', unit: t.unit, rate: t.rate, task_id: t.id, hsn: '995454' };
    setLines((ls) => [...ls.filter((l) => l.name || l.qty), line]);
  }

  async function createQuickParty() {
    if (!quick.name?.trim()) return;
    const p = await createRow('parties', { name: quick.name.trim(), type: quick.type, phone: quick.phone || '', pid: nextNumber(data.parties, 'pid', 'PID'), opening_balance: 0 });
    set(quick.field, p.id);
    setQuick(null);
  }

  function partyField(key, label, types, required = true) {
    return (
      <>
        <div className="party-pick" style={{ gridColumn: '1 / -1' }}>
          <Field field={{ key, label, type: 'select', options: partyList(types), required }} value={v[key]} error={errors[key]} onChange={(val) => set(key, val)} />
          <button type="button" className="btn" title="Create a new party" onClick={() => setQuick({ field: key, name: '', type: types?.[0] || 'Client', phone: '' })}><UserPlus /> New</button>
        </div>
        {quick?.field === key && (
          <div className="quick-party">
            <Field field={{ key: 'qn', label: 'New party name' }} value={quick.name} onChange={(x) => setQuick({ ...quick, name: x })} />
            <Field field={{ key: 'qt', label: 'Type', type: 'select', options: types || PARTY_TYPES }} value={quick.type} onChange={(x) => setQuick({ ...quick, type: x })} />
            <Field field={{ key: 'qp', label: 'Phone' }} value={quick.phone} onChange={(x) => setQuick({ ...quick, phone: x })} />
            <div className="inline-form" style={{ paddingBottom: 2 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setQuick(null)}>Cancel</button>
              <button type="button" className="btn btn-primary" onClick={createQuickParty}>Add</button>
            </div>
          </div>
        )}
      </>
    );
  }

  // Sales and expense bills can record the money received / paid at the moment they are created.
  const canPayNow = !editTxn && ['Sales', 'Expense'].includes(def.category) && ['bill', 'expense'].includes(def.kind);
  const isSalesBill = def.category === 'Sales';

  async function save() {
    const req = [{ key: 'date', label: 'Date', required: true }];
    if (!projectOptional) req.push({ key: 'project_id', label: 'Project', required: true });
    if (['payment', 'simple', 'bill', 'expense', 'p2p', 'journal'].includes(def.kind)) req.push({ key: 'party_id', label: 'Party', required: true });
    if (['p2p', 'journal'].includes(def.kind)) req.push({ key: 'to_party_id', label: 'Party', required: true });
    if (def.kind === 'transfer') req.push({ key: 'to_project_id', label: 'To project', required: true });
    const errs = validate(req, v);
    const isBill = def.kind === 'bill' || def.kind === 'transfer';
    const goodLines = lines.filter((l) => (l.name || l.material_id) && num(l.qty));
    if (isBill && !goodLines.length) errs.lines = 'Add at least one item with a quantity';
    if (def.kind === 'transfer' && goodLines.some((l) => !l.material_id)) errs.lines = 'Pick a material on every line';
    if (!isBill && !(num(v.amount) > 0)) errs.amount = 'Enter an amount above zero';
    if (['p2p', 'journal'].includes(def.kind) && v.party_id && v.party_id === v.to_party_id) errs.to_party_id = 'Pick two different parties';
    if (def.kind === 'transfer' && v.project_id === v.to_project_id) errs.to_project_id = 'Pick a different project';
    if (canPayNow && v.paid_now) {
      const net = def.kind === 'expense' ? expenseTotals.net : totals.net;
      if (num(v.pay_amount) < 0 || num(v.pay_amount) > net + 0.005) errs.pay_amount = `Cannot be more than the bill (${money(net)})`;
    }
    setErrors(errs);
    if (Object.keys(errs).length || saving) return;
    setSaving(true);

    const row = {
      type: v.type, category: def.category, date: v.date, project_id: v.project_id || null, party_id: v.party_id || null, to_party_id: v.to_party_id || null,
      to_project_id: v.to_project_id || null, description: v.description || null, document_no: v.document_no || null, reference_no: v.reference_no || null,
      cost_code_id: v.cost_code_id || null, task_id: v.task_id || null, items: [], adjustments: [], subtotal: 0, discount: 0, additional_charges: 0, tax: 0, gst_pct: 0,
      deduction: 0, retention: 0, round_off: 0, payment_method: null, bank_account_id: null, bill_id: null, work_order_id: null, terms: null, status: null,
    };
    const settled = editTxn?.settled_amount || 0;
    if (def.kind === 'bill' || def.kind === 'transfer') {
      const items = goodLines.map((l) => {
        const it = { name: l.name || data.materialsById?.[l.material_id]?.name, qty: num(l.qty), unit: l.unit, rate: num(l.rate), amount: Math.round(num(l.qty) * num(l.rate) * 100) / 100 };
        ['task_id', 'wo_item_id', 'material_id', 'hsn', 'description'].forEach((k) => l[k] && (it[k] = l[k]));
        if (l.measurements?.length) { it.measurements = l.measurements; if (l.mb_date) it.mb_date = l.mb_date; }
        return it;
      });
      const t = def.kind === 'transfer' ? billTotals(items, {}) : totals;
      Object.assign(row, {
        items, subtotal: t.subtotal, discount: t.discount, additional_charges: t.charges, tax: t.tax, gst_pct: num(v.gst), deduction: t.deduction, retention: t.retention,
        round_off: t.round_off, amount: t.net, work_order_id: v.work_order_id || null, terms: def.category === 'Sales' ? v.terms || null : null,
        adjustments: adj.map((a) => ({ ...a, amount: adjAmount(a, t.subtotal) })),
        status: ['Sales', 'Expense'].includes(def.category) ? billStatus(t.net, settled) : null,
      });
    } else if (def.kind === 'expense') {
      Object.assign(row, { subtotal: num(v.amount), tax: expenseTotals.tax, gst_pct: num(v.gst), amount: expenseTotals.net, status: billStatus(expenseTotals.net, settled) });
    } else {
      Object.assign(row, { amount: num(v.amount), subtotal: num(v.amount) });
      if (['payment', 'p2p', 'mine'].includes(def.kind)) Object.assign(row, { payment_method: v.payment_method, bank_account_id: v.bank_account_id || null });
      if (def.kind === 'payment' && v.bill_id) {
        row.bill_id = v.bill_id;
        row.description = v.description || `Against ${data.transactionsById[v.bill_id]?.txn_no}`;
      }
    }

    try {
      const saved = await saveTransaction(row, data, editTxn);
      if (!editTxn && canPayNow && v.paid_now) await payNow(saved, data, v);
      // Money already paid to / received from this party on account settles the new bill.
      if (!editTxn && ['Sales', 'Expense'].includes(def.category) && saved.party_id) await settleNewBill(saved.id);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const title = editTxn ? `Edit ${editTxn.type} · ${editTxn.txn_no}` : againstBill ? `Record payment for ${againstBill.txn_no}` : choosingProject ? 'Select project' : picking ? 'New transaction' : `New ${v.type}`;
  const advance = !editTxn && ['Sales', 'Expense'].includes(def.category) && v.party_id ? advanceFor({ party_id: v.party_id, category: def.category }, data.transactions) : 0;
  const projList = data.projects.filter((p) => !projQ.trim() || `${p.name} ${p.location || ''}`.toLowerCase().includes(projQ.trim().toLowerCase()));
  const mbLine = mb !== null ? lines[mb] : null;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={def.kind === 'bill' && !picking ? 760 : 620}
      title={title}
      subtitle={againstBill ? `Balance due ${money(againstBill.amount - (againstBill.settled_amount || 0))}` : choosingProject ? 'Which project is this for?' : picking ? 'What happened?' : def.group}
      footer={choosingProject ? (
        <><div style={{ flex: 1 }} /><button className="btn skip-btn" onClick={() => chooseProject('')}>Skip · company entry</button></>
      ) : !picking && (
        <>
          {(def.kind === 'bill') && <span className="count">Net {money(totals.net)}</span>}
          {def.kind === 'expense' && <span className="count">Total {money(expenseTotals.net)}</span>}
          <div style={{ flex: 1 }} />
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={saving}>{editTxn ? 'Save changes' : `Save ${v.type}`}</button>
        </>
      )}
    >
      {choosingProject ? (
        <div className="proj-pick">
          <div className="proj-search"><Search /><input className="input" placeholder="Search project…" value={projQ} onChange={(e) => setProjQ(e.target.value)} autoFocus aria-label="Search project" /></div>
          <div className="proj-list">
            {projList.map((p) => (
              <button key={p.id} className="proj-opt" onClick={() => chooseProject(p.id)}>
                <span className="proj-av">{p.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>
                <span className="proj-nm">{p.name}{p.location && <small> ({p.location})</small>}</span>
              </button>
            ))}
            {projList.length === 0 && <div className="muted" style={{ padding: 14 }}>No project matches “{projQ}”.</div>}
          </div>
          <button className="proj-opt proj-skip" onClick={() => chooseProject('')}>
            <span className="proj-av company"><Building2 /></span>
            <span className="proj-nm">Skip — company entry<small>Payment from the company, not for one project. It settles in this party’s bill later.</small></span>
          </button>
        </div>
      ) : picking ? (
        <div className="txn-menu">
          {TXN_GROUPS.map((g) => (
            <div key={g}>
              <div className="type-group">{g}</div>
              <div className="type-btns">
                {TXN_TYPES.filter((t) => t.group === g).map((t) => (
                  <button key={t.type} className="chip" onClick={() => chooseType(t.type)}><Plus size={13} /> {t.type}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="form-grid">
          {!againstBill && !editTxn && (
            <div style={{ gridColumn: '1 / -1' }}>
              <button className="link-btn" onClick={() => setPicking(true)}><ArrowLeft size={13} style={{ verticalAlign: -2 }} /> Change type</button>
            </div>
          )}
          <Field field={{ key: 'date', label: 'Date', type: 'date', required: true, half: true }} value={v.date} error={errors.date} onChange={(x) => set('date', x)} />
          <Field field={{ key: 'project_id', label: def.kind === 'transfer' ? 'From project' : 'Project', type: 'select', options: projectOptions, required: !projectOptional, half: true, placeholder: projectOptional ? 'No project (company)' : 'Select…' }}
            value={v.project_id} error={errors.project_id} onChange={(x) => set('project_id', x)} />

          {/* ---- payments, notes ---- */}
          {def.kind === 'payment' && partyField('party_id', v.type === 'Payment In' ? 'Received from' : 'Paid to', def.party)}
          {def.kind === 'simple' && partyField('party_id', 'Party', def.party)}
          {def.kind === 'p2p' && (
            <>
              {partyField('party_id', 'Paid by (party who paid)', null)}
              {partyField('to_party_id', 'Paid to (party who received)', null)}
              <div className="hint" style={{ gridColumn: '1 / -1' }}>Example: the client paid your cement supplier directly. The client’s balance goes down and the supplier is treated as paid.</div>
            </>
          )}
          {def.kind === 'journal' && (
            <>
              {partyField('party_id', 'Debit party (their balance goes up)', null)}
              {partyField('to_party_id', 'Credit party (their balance goes down)', null)}
            </>
          )}
          {def.kind === 'payment' && openBills.length > 0 && (
            <Field
              field={{ key: 'bill_id', label: v.type === 'Payment In' ? 'Against invoice (optional)' : 'Against bill (optional)', type: 'select', placeholder: 'On account / advance',
                options: openBills.map((b) => ({ value: b.id, label: `${b.txn_no} · ${b.date} · due ${money(b.amount - (b.settled_amount || 0))}` })) }}
              value={v.bill_id}
              onChange={(val) => { const b = data.transactionsById[val]; setV((s) => ({ ...s, bill_id: val, amount: b ? Math.round((b.amount - (b.settled_amount || 0)) * 100) / 100 : s.amount })); }}
            />
          )}
          {['payment', 'simple', 'p2p', 'journal', 'mine'].includes(def.kind) && (
            <Field field={{ key: 'amount', label: 'Amount', type: 'money', required: true, half: true }} value={v.amount} error={errors.amount} onChange={(x) => set('amount', x)} />
          )}
          {['payment', 'p2p', 'mine'].includes(def.kind) && (
            <>
              <Field field={{ key: 'payment_method', label: 'Method', type: 'select', options: PAY_METHODS, half: true }} value={v.payment_method} onChange={(x) => set('payment_method', x)} />
              {def.kind !== 'p2p' && <Field field={{ key: 'bank_account_id', label: 'Account', type: 'select', options: accountOptions, half: true }} value={v.bank_account_id} onChange={(x) => set('bank_account_id', x)} />}
              <Field field={{ key: 'reference_no', label: 'Cheque / UTR no.', half: true }} value={v.reference_no} onChange={(x) => set('reference_no', x)} />
            </>
          )}

          {/* ---- quick expenses ---- */}
          {def.kind === 'expense' && (
            <>
              {partyField('party_id', 'Party name', def.party)}
              {advance > 0 && <div className="hint adv-hint" style={{ gridColumn: '1 / -1' }}>{money(advance)} already {def.category === 'Sales' ? 'received from' : 'paid to'} this party on account. It will be adjusted in this bill when you save.</div>}
              <Field field={{ key: 'amount', label: 'Sub total', type: 'money', required: true, half: true }} value={v.amount} error={errors.amount} onChange={(x) => set('amount', x)} />
              <Field field={{ key: 'gst', label: 'GST %', type: 'select', options: ['0', '5', '12', '18', '28'], half: true }} value={String(v.gst ?? 0)} onChange={(x) => set('gst', Number(x))} />
              <Field field={{ key: 'task_id', label: 'Tag task (optional)', type: 'select', half: true, options: data.tasks.filter((t) => t.project_id === v.project_id).map((t) => ({ value: t.id, label: t.name })) }} value={v.task_id} onChange={(x) => set('task_id', x)} />
              <Field field={{ key: 'document_no', label: 'Bill no.', half: true }} value={v.document_no} onChange={(x) => set('document_no', x)} />
            </>
          )}

          {/* ---- material transfer ---- */}
          {def.kind === 'transfer' && (
            <>
              <Field field={{ key: 'to_project_id', label: 'To project', type: 'select', options: projectOptions.filter((p) => p.value !== v.project_id), required: true }} value={v.to_project_id} error={errors.to_project_id} onChange={(x) => set('to_project_id', x)} />
              <div className="form-section">Materials to move</div>
              <div className="lines">
                <div className="line line-head" style={{ gridTemplateColumns: '1fr 90px 100px 110px 30px' }}><span>Material</span><span>Qty</span><span>Rate ₹</span><span style={{ textAlign: 'right' }}>Value</span><span /></div>
                {lines.map((l, i) => (
                  <div key={i} className="line" style={{ gridTemplateColumns: '1fr 90px 100px 110px 30px' }}>
                    <select className="input" value={l.material_id || ''} onChange={(e) => { const m = data.materialsById[e.target.value]; setLines((ls) => ls.map((x, j) => (j === i ? { ...x, material_id: e.target.value, name: m?.name, unit: m?.unit } : x))); }}>
                      <option value="">Select…</option>
                      {data.materials.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.unit})</option>)}
                    </select>
                    <input className="input" placeholder="Qty" aria-label="Qty" type="number" step="any" value={l.qty} onChange={(e) => setLine(i, 'qty', e.target.value)} />
                    <input className="input" placeholder="Rate ₹" aria-label="Rate ₹" type="number" step="any" value={l.rate} onChange={(e) => setLine(i, 'rate', e.target.value)} />
                    <span className="amt">{money(num(l.qty) * num(l.rate))}</span>
                    <button className="btn btn-ghost icon-btn btn-sm" aria-label="Remove line" onClick={() => setLines(lines.length > 1 ? lines.filter((_, j) => j !== i) : [blankLine()])}><Trash2 /></button>
                  </div>
                ))}
                {errors.lines && <div className="field-error">{errors.lines}</div>}
                <div><button className="btn btn-sm" onClick={() => setLines([...lines, blankLine()])}><Plus /> Add material</button></div>
              </div>
            </>
          )}

          {/* ---- bills & invoices ---- */}
          {def.kind === 'bill' && (
            <>
              {partyField('party_id', def.category === 'Sales' ? 'Client' : 'Vendor', def.party)}
              {advance > 0 && <div className="hint adv-hint" style={{ gridColumn: '1 / -1' }}>{money(advance)} already {def.category === 'Sales' ? 'received from' : 'paid to'} this party on account. It will be adjusted in this bill when you save.</div>}
              {v.type === 'Sub Con Bill' && (
                <Field
                  field={{ key: 'work_order_id', label: 'Work order', type: 'select', placeholder: workOrders.length ? 'Without work order' : 'No approved work order for this vendor',
                    options: workOrders.map((w) => ({ value: w.id, label: `${w.wo_no} · ${w.title}` })), help: 'Picks the work order items with their measured, not-yet-billed quantity' }}
                  value={v.work_order_id}
                  onChange={(id) => { const w = workOrders.find((x) => x.id === id); if (w) loadWorkOrder(w); else set('work_order_id', ''); }}
                />
              )}
              <div className="form-section row-between" style={{ gridColumn: '1 / -1' }}>
                <span>Items</span>
                {v.type === 'Sales Invoice' && (
                  <button className="btn btn-sm" onClick={() => setBoqOpen(!boqOpen)} disabled={!v.project_id}><ListChecks /> Select BOQ items</button>
                )}
              </div>
              {boqOpen && (
                <div className="picker-list" style={{ gridColumn: '1 / -1' }}>
                  {boq.length === 0 && <div className="picker-row disabled">This project has no BOQ items yet.</div>}
                  {boq.map((t) => {
                    const added = lines.some((l) => l.task_id === t.id);
                    return (
                      <div key={t.id} className={'picker-row' + (added ? ' disabled' : '')} onClick={() => !added && addBoq(t)}>
                        <input type="checkbox" checked={added} readOnly />
                        <div>{t.name}<small>Done {t.done_qty} {t.unit} · Billed {Math.round(t.billed * 100) / 100} · Un-billed {t.unbilled} {t.unit}</small></div>
                        <span className="num">{money(t.rate)}/{t.unit}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="lines">
                <div className="line line-head"><span>Item / work</span><span>Qty</span><span>Unit</span><span>Rate ₹</span><span style={{ textAlign: 'right' }}>Amount</span><span /></div>
                {lines.map((l, i) => (
                  <div key={i} className="line">
                    <input className="input" list="txn-items" placeholder="Type or pick an item" value={l.name || ''} onChange={(e) => {
                      const val = e.target.value;
                      setLine(i, 'name', val);
                      // Picking a library item measured by size (sqft, cft, rmt…) opens the Measurement Book at once.
                      const s = suggestions.find((x) => x.name === val);
                      if (s && MEASURED_UNITS.includes(s.unit) && !l.measurements?.length && !num(l.qty)) setMb(i);
                    }} />
                    <input className="input" placeholder="Qty" aria-label="Qty" type="number" step="any" value={l.qty} onChange={(e) => setLine(i, 'qty', e.target.value)} />
                    <select className="input" value={l.unit} onChange={(e) => { const u = e.target.value; setLine(i, 'unit', u); if (MEASURED_UNITS.includes(u) && !l.measurements?.length) setMb(i); }}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
                    <input className="input" placeholder="Rate ₹" aria-label="Rate ₹" type="number" step="any" value={l.rate} onChange={(e) => setLine(i, 'rate', e.target.value)} />
                    <span className="amt">{money(num(l.qty) * num(l.rate))}</span>
                    <button className="btn btn-ghost icon-btn btn-sm" aria-label="Remove line" onClick={() => setLines(lines.length > 1 ? lines.filter((_, j) => j !== i) : [blankLine()])}><Trash2 /></button>
                    {(l.task_id || l.wo_item_id) && (
                      <div className="line-sub">{[l.task_id && 'BOQ item', l.wo_item_id && 'Work order item'].filter(Boolean).join(' · ')}</div>
                    )}
                    {(l.showDesc || l.description) && (
                      <div className="line-desc">
                        <textarea className="input" autoFocus={!!l.showDesc && !l.description} placeholder="Description (shown under the item on the bill)" value={l.description || ''} onChange={(e) => setLine(i, 'description', e.target.value)} />
                      </div>
                    )}
                    <div className="line-links">
                      {!(l.showDesc || l.description) ? <button type="button" onClick={() => setLine(i, 'showDesc', true)}>+ Add Description</button> : <span />}
                      <button type="button" className={l.measurements?.length ? 'mb-done' : ''} onClick={() => setMb(i)}>
                        {l.measurements?.length ? `Measurement (${l.measurements.length}) · ${mbTotal(l.measurements, l.unit)} ${l.unit} · Edit` : '+ Add Measurement'}
                      </button>
                    </div>
                  </div>
                ))}
                <datalist id="txn-items">{suggestions.map((s) => <option key={s.name} value={s.name} />)}</datalist>
                {errors.lines && <div className="field-error">{errors.lines}</div>}
                <div><button className="btn btn-sm" onClick={() => setLines([...lines, blankLine()])}><Plus /> Add item</button></div>
              </div>

              <Field field={{ key: 'gst', label: 'GST %', type: 'select', options: ['0', '5', '12', '18', '28'], half: true }} value={String(v.gst ?? 0)} onChange={(x) => set('gst', Number(x))} />
              <Field field={{ key: 'discount', label: 'Discount (before tax)', type: 'money', half: true }} value={v.discount} onChange={(x) => set('discount', x)} />

              {adj.length > 0 && (
                <div style={{ gridColumn: '1 / -1', display: 'grid', gap: 6 }}>
                  {adj.map((a, i) => {
                    const choices = (data.library_items || []).filter((x) => x.kind === LIB_KIND[a.kind]);
                    const upd = (patch) => setAdj((as) => as.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                    return (
                      <div key={i} className="adj-row">
                        <input className="input" list={'adj-' + a.kind} placeholder={ADJ_LABEL[a.kind]} value={a.name}
                          onChange={(e) => { const c = choices.find((x) => x.name === e.target.value); upd(c ? { name: c.name, mode: c.mode, value: c.value } : { name: e.target.value }); }} />
                        <select className="input" value={a.mode} onChange={(e) => upd({ mode: e.target.value })}><option>Fixed</option><option>Percent</option></select>
                        <input className="input" type="number" step="any" value={a.value} onChange={(e) => upd({ value: e.target.value })} aria-label="Value" />
                        <span className="amt">{a.kind === 'charge' ? '+' : '−'}{money(adjAmount(a, totals.subtotal))}</span>
                        <button className="btn btn-ghost icon-btn btn-sm" aria-label="Remove" onClick={() => setAdj(adj.filter((_, j) => j !== i))}><Trash2 /></button>
                        <datalist id={'adj-' + a.kind}>{choices.map((c) => <option key={c.id} value={c.name} />)}</datalist>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="link-btns" style={{ gridColumn: '1 / -1' }}>
                {['charge', 'deduction', 'retention'].map((k) => (
                  <button key={k} className="link-btn" onClick={() => setAdj([...adj, { kind: k, name: '', mode: k === 'charge' ? 'Fixed' : 'Percent', value: '' }])}>+ {ADJ_LABEL[k]}</button>
                ))}
              </div>

              <div className="totals-box">
                <div><span>Item subtotal</span><span>{money(totals.subtotal)}</span></div>
                {totals.discount > 0 && <div><span>Discount</span><span>−{money(totals.discount)}</span></div>}
                {totals.charges > 0 && <div><span>Additional charges</span><span>{money(totals.charges)}</span></div>}
                <div><span>GST {v.gst || 0}%</span><span>{money(totals.tax)}</span></div>
                <div><span><b>Total amount</b></span><span><b>{money(totals.total)}</b></span></div>
                {totals.deduction > 0 && <div><span>Post-tax deductions</span><span>−{money(totals.deduction)}</span></div>}
                {totals.retention > 0 && <div><span>Post-tax retentions</span><span>−{money(totals.retention)}</span></div>}
                {totals.round_off !== 0 && <div><span>Round off</span><span>{money(totals.round_off)}</span></div>}
                <div className="grand"><span>Net amount</span><span>{money(totals.net)}</span></div>
              </div>
              <Field field={{ key: 'round', label: 'Round off net amount', type: 'checkbox' }} value={v.round} onChange={(x) => set('round', x)} />
              <Field field={{ key: 'document_no', label: def.category === 'Sales' ? 'Invoice ref.' : 'Vendor bill no.', half: true }} value={v.document_no} onChange={(x) => set('document_no', x)} />
              {def.category === 'Sales' && <Field field={{ key: 'terms', label: 'Terms & conditions', type: 'textarea' }} value={v.terms} onChange={(x) => set('terms', x)} />}
            </>
          )}

          {def.category === 'Expense' && (
            <Field field={{ key: 'cost_code_id', label: 'Cost code', type: 'select', half: true, options: data.cost_codes.map((c) => ({ value: c.id, label: c.parent_id ? `  ↳ ${c.name}` : c.name })) }} value={v.cost_code_id} onChange={(x) => set('cost_code_id', x)} />
          )}
          {canPayNow && (() => {
            const net = def.kind === 'expense' ? expenseTotals.net : totals.net;
            const paying = v.pay_amount === '' || v.pay_amount == null ? net : Math.min(num(v.pay_amount), net);
            return (
              <div className="pay-now">
                <Field field={{ key: 'paid_now', label: isSalesBill ? 'Payment received now (also records a Payment In)' : 'Payment made now (also records a Payment Out)', type: 'checkbox' }} value={v.paid_now} onChange={(x) => set('paid_now', x)} />
                {v.paid_now && (
                  <>
                    <Field field={{ key: 'pay_amount', label: isSalesBill ? 'Amount received' : 'Amount paid', type: 'number', half: true, placeholder: `Full ${money(net)}` }} value={v.pay_amount ?? ''} onChange={(x) => set('pay_amount', x)} error={errors.pay_amount} />
                    <Field field={{ key: 'payment_method', label: isSalesBill ? 'Received by' : 'Paid by', type: 'select', options: PAY_METHODS, half: true }} value={v.payment_method} onChange={(x) => set('payment_method', x)} />
                    <Field field={{ key: 'bank_account_id', label: isSalesBill ? 'Into account' : 'From account', type: 'select', options: accountOptions, half: true }} value={v.bank_account_id} onChange={(x) => set('bank_account_id', x)} />
                    <div className="pay-summary">
                      <span>{isSalesBill ? 'Received' : 'Paid'} <b>{money(paying)}</b></span>
                      <span>Balance {paying >= net - 0.005 ? <b className="settled">settled</b> : <b>{money(net - paying)} still due</b>}</span>
                    </div>
                  </>
                )}
              </div>
            );
          })()}
          <Field field={{ key: 'description', label: 'Note', type: 'textarea', placeholder: 'Optional' }} value={v.description} onChange={(x) => set('description', x)} />
        </div>
      )}

      <MeasurementBook
        open={mb !== null}
        title={mbLine ? `${mbLine.name || 'Item'} (${mbLine.unit})` : ''}
        unit={mbLine?.unit}
        rows={mbLine?.measurements}
        onClose={() => setMb(null)}
        date={mbLine?.mb_date || v.date}
        onSave={(rows, total, day) => { setLines((ls) => ls.map((l, j) => (j === mb ? { ...l, measurements: rows, qty: rows.length ? total : l.qty, mb_date: day } : l))); setMb(null); }}
      />
    </Drawer>
  );
}
