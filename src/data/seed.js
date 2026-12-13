// Demo data so every report has something to show. Shape matches supabase/schema.sql.
// Uses a fixed random seed, so the numbers stay the same each time demo data is reset.

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const uid = () =>
  crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => ((Math.random() * 16) | 0).toString(16));

const ymd = (d) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
};
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function buildSeedData() {
  const r = rng(20261208);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const int = (a, b) => Math.floor(a + r() * (b - a + 1));
  const round = (n, step = 1) => Math.round(n / step) * step;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysAgo = (n) => addDays(today, -n);

  // ---------- master data ----------
  const company = [{ id: uid(), name: 'Shriji Construction', address: 'Sathvara Rakeshbhai Gandabhai, Amja, Gandhinagar, Gujarat', phone: '98253 84030', gstin: '24ABCDE1234F1Z5',
    terms: 'Late payments may attract interest. Please report any error in this invoice within 7 days. All disputes are subject to Gandhinagar jurisdiction only.',
    bank_details: 'SBI Current A/c 32562308870 · IFSC SBIN0001234 · Amja branch' }];

  const users = [
    { id: uid(), name: 'Rakesh Sathvara', role: 'Admin' },
    { id: uid(), name: 'Mahesh Patel', role: 'Site Engineer' },
    { id: uid(), name: 'Jignesh Prajapati', role: 'Supervisor' },
    { id: uid(), name: 'Komal Shah', role: 'Accountant' },
  ];

  const partySeed = [
    ['Sajaybhai Chaudhari', 'Client'], ['Amthabhai Indrapura', 'Client'], ['Ashokbhai Mistri', 'Client'],
    ['Nisant Chudhat', 'Client'], ['Bhikhabhai Natubhai', 'Client'], ['Jagabhai Manilala', 'Client'],
    ['Manishbhai Balva', 'Client'],
    ['Vinod Aluminium Works', 'Contractor'], ['Rameshbhai Rajasthani (Patharkam)', 'Contractor'],
    ['Govindbhai Plumber', 'Contractor'], ['Dipakbhai Sub Contractor', 'Labour Contractor'], ['Konaji Soja', 'Labour Contractor'],
    ['Aarvindbhai Cement', 'Material Supplier'], ['Sk Sureshbhai Traders', 'Material Supplier'], ['Karnavati Steel, Gandhinagar', 'Material Supplier'],
    ['Ronak Patel Charada', 'Material Supplier'], ['Bardevbhai Brick Works', 'Material Supplier'], ['Joy Ambe Hardware', 'Material Supplier'],
    ['Gayatri JCB Services', 'Equipment Supplier'], ['Adhar Expenses', 'Other Vendor'],
    ['Rajubhai Raval', 'Worker'], ['Rokadi Majur', 'Worker'], ['Pankajbhai Thakor', 'Worker'], ['Kevin Dhedhi', 'Worker'],
    ['Opalbhai Jayvir', 'Worker'], ['Bhaveshbhai Rathod', 'Worker'], ['Kiranben Vaghela', 'Worker'], ['Sureshbhai Desai', 'Staff'],
    ['Hiteshbhai Investor', 'Investor'],
  ];
  const parties = partySeed.map(([name, type], i) => ({
    id: uid(), pid: 'PID-' + (21 + i), name, type,
    phone: '9' + String(int(100000000, 999999999)), opening_balance: 0,
    address: pick(['Amja, Gandhinagar', 'Kalol, Gandhinagar', 'Sector 21, Gandhinagar', 'Indrapura, Mansa', 'Rampura, Dehgam']),
    ...(['Contractor', 'Labour Contractor', 'Material Supplier'].includes(type)
      ? { bank_name: pick(['SBI', 'Bank of Baroda', 'HDFC Bank']), account_no: String(int(10000000, 99999999)) + String(int(1000, 9999)), ifsc: pick(['SBIN0001234', 'BARB0AMJAXX', 'HDFC0004321']) } : {}),
    ...(['Worker', 'Staff'].includes(type) ? {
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
      cost_code_id: null,
    } : {}),
  }));
  const byType = (t) => parties.filter((p) => p.type === t);
  const clients = byType('Client');
  const contractors = [...byType('Contractor'), ...byType('Labour Contractor')];
  const suppliers = byType('Material Supplier');
  const workers = byType('Worker');

  const projectSeed = [
    ['Sajaybhai Bapubhai Bungalow', 'Amja', 0, 'Ongoing', 9_50_000],
    ['Idrpura Amthabhai Residence', 'Indrapura', 1, 'Ongoing', 42_00_000],
    ['Ashokbhai Mistri House', 'Gandhinagar', 2, 'Ongoing', 18_00_000],
    ['Bhikhabhai Natubhai (Jojabhai) Project', 'Amja', 4, 'Ongoing', 24_00_000],
    ['Balva House', 'Balva', 6, 'Completed', 12_00_000],
    ['Jagabhai Farm House', 'Rampura', 5, 'On Hold', 15_00_000],
  ];
  const projects = projectSeed.map(([name, location, ci, status, budget], i) => ({
    id: uid(), code: 'PRJ-' + (101 + i), name, client_id: clients[ci].id, location, status,
    start_date: ymd(daysAgo(int(260, 360))), end_date: ymd(addDays(today, int(-30, 200))), budget,
    worker_ids: [],
  }));
  const active = projects.filter((p) => p.status !== 'On Hold');

  const ccNames = ['Excavation', 'Foundation', 'RCC Work', 'Brick Work', 'Plaster', 'Plumbing', 'Electrical', 'Flooring', 'Fabrication', 'Painting', 'Site Expenses'];
  const cost_codes = ccNames.map((name) => ({ id: uid(), name, parent_id: null }));
  const subCc = [
    ['Dhabani Bharai', 'Excavation'], ['Labour Charges', 'Brick Work'], ['Sub Contractor', 'RCC Work'], ['Tiles Fitting', 'Flooring'],
  ].map(([name, parent]) => ({ id: uid(), name, parent_id: cost_codes.find((c) => c.name === parent).id }));
  cost_codes.push(...subCc);
  const cc = (name) => cost_codes.find((c) => c.name === name);

  const bank_accounts = [
    { id: uid(), name: 'Cash in Hand', type: 'Cash' },
    { id: uid(), name: 'SBI Current A/c ••4021', type: 'Bank' },
    { id: uid(), name: 'HDFC Current A/c ••7788', type: 'Bank' },
  ];

  const matSeed = [
    ['Cement (OPC 53)', 'bag', 'Cement', 380], ['Sand', 'brass', 'Aggregates', 4200], ['Grit 20mm', 'brass', 'Aggregates', 3800],
    ['Red Bricks', 'nos', 'Masonry', 9], ['Fly Ash Blocks', 'nos', 'Masonry', 42], ['TMT Steel 12mm', 'kg', 'Steel', 62],
    ['TMT Steel 8mm', 'kg', 'Steel', 64], ['Binding Wire', 'kg', 'Steel', 85], ['PVC Pipe 1"', 'mtr', 'Plumbing', 95],
    ['Electrical Wire 2.5mm', 'roll', 'Electrical', 1850], ['Vitrified Tiles 2x2', 'box', 'Finishing', 640], ['Wall Putty', 'bag', 'Finishing', 720],
    ['Aluminium Section', 'kg', 'Fabrication', 310], ['Granite Slab', 'sqft', 'Finishing', 140],
  ];
  const materials = matSeed.map(([name, unit, category, rate]) => ({ id: uid(), name, unit, category, _rate: rate }));

  // ---------- tasks (BOQ lines) ----------
  const taskSeed = [
    ['Excavation', 'cum', 180, 'Excavation'], ['PCC Foundation', 'cum', 3200, 'Foundation'], ['Column & Footing RCC', 'cum', 6500, 'RCC Work'],
    ['Slab RCC', 'sqft', 210, 'RCC Work'], ['Brick Masonry 9"', 'sqft', 95, 'Brick Work'], ['Internal Plaster', 'sqft', 32, 'Plaster'],
    ['External Plaster', 'sqft', 38, 'Plaster'], ['Plumbing Lines', 'pt', 1800, 'Plumbing'], ['Electrical Wiring', 'pt', 950, 'Electrical'],
    ['Flooring Tiles', 'sqft', 55, 'Flooring'], ['Aluminium Windows', 'sqft', 420, 'Fabrication'], ['Painting', 'sqft', 22, 'Painting'],
  ];
  const tasks = [];
  projects.forEach((p) => {
    const start = new Date(p.start_date);
    taskSeed.forEach(([name, unit, rate, ccName], i) => {
      const boq = unit === 'cum' ? int(40, 160) : unit === 'pt' ? int(30, 90) : int(1200, 6000);
      const s = addDays(start, i * int(14, 22));
      const e = addDays(s, int(12, 35));
      const progress = p.status === 'Completed' ? 1 : e < today ? (r() < 0.75 ? 1 : 0.6 + r() * 0.35) : s < today ? r() * 0.8 : 0;
      const done = round(boq * progress, 0.5);
      const status = progress >= 1 ? 'Completed' : progress > 0 ? 'In Progress' : 'Not Started';
      const late = r() < 0.35 ? int(2, 20) : int(-4, 0);
      const bl = round(boq * rate * 0.35, 100), bm = round(boq * rate * 0.45, 100);
      tasks.push({
        id: uid(), project_id: p.id, name, unit, boq_qty: boq, rate, done_qty: done,
        billed_qty: round(done * (0.6 + r() * 0.4), 0.5),
        start_date: ymd(s), end_date: ymd(e), actual_end_date: status === 'Completed' ? ymd(addDays(e, late)) : null, status,
        budget_labour: bl, budget_material: bm,
        actual_labour: round(bl * progress * (0.85 + r() * 0.35), 100), actual_material: round(bm * progress * (0.85 + r() * 0.35), 100),
        _cc: cc(ccName).id,
      });
    });
  });
  const tasksOf = (pid) => tasks.filter((t) => t.project_id === pid);

  // ---------- transactions ----------
  const transactions = [];
  const work_orders = [];
  const measurements = [];
  const locations = ['Ground Floor', 'First Floor', 'Terrace', 'Kitchen', 'Bedroom 1', 'Bedroom 2', 'Hall', 'Toilet Block', 'Parking'];
  const counters = {};
  const nextNo = (prefix) => `${prefix}-${(counters[prefix] = (counters[prefix] || 100) + 1)}`;
  const descs = {
    'Payment In': ['Advance received for slab work', 'Running bill payment', 'Payment by cheque', 'Part payment against invoice'],
    'Payment Out': ['Paid by company', 'Labour weekly payment', 'Advance to contractor', 'Supplier payment'],
    'Other Expense': ['Diesel for site', 'Tea & snacks for labour', 'Transport charges', 'Site electricity bill', 'Hath usina'],
    'Equipment Expense': ['JCB hire – 6 hrs', 'Mixer machine rent', 'Tractor trolley hire'],
  };
  const addTxn = (t) => {
    const created = addDays(new Date(t.date), int(0, 3));
    const row = {
      id: uid(), created_at: (created > today ? today : created).toISOString(), created_by: pick(users).id,
      document_no: null, reference_no: null, sub_cost_code_id: null, bank_account_id: null, payment_method: null,
      items: [], subtotal: t.amount, tax: 0, discount: 0, deduction: 0, retention: 0, settled_amount: 0, status: null, ...t,
    };
    transactions.push(row);
    return row;
  };
  // Money actually received / paid against an invoice or bill, as its own payment entry.
  const settle = (bill) => {
    if (!(bill.settled_amount > 0)) return;
    const inbound = bill.category === 'Sales';
    const method = bill.payment_method || pick(['Cash', 'Bank Transfer', 'Cheque', 'UPI']);
    let d = addDays(new Date(bill.date), bill.type === 'Other Expense' || bill.type === 'Equipment Expense' ? 0 : int(2, 25));
    if (d > today) d = today;
    addTxn({
      txn_no: nextNo(inbound ? 'PI' : 'CB'), type: inbound ? 'Payment In' : 'Payment Out', category: 'Payment', date: ymd(d),
      project_id: bill.project_id, party_id: bill.party_id, amount: bill.settled_amount, description: `Against ${bill.txn_no}`,
      payment_method: method, bank_account_id: method === 'Cash' ? bank_accounts[0].id : pick(bank_accounts.slice(1)).id,
      reference_no: method === 'Cheque' ? String(int(100000, 999999)) : null, status: null,
    });
  };

  active.forEach((p) => {
    const span = Math.min(330, Math.round((today - new Date(p.start_date)) / 864e5));
    const ptasks = tasksOf(p.id);
    // Sales invoices for work done (running bills)
    const invCount = int(3, 6);
    for (let k = 0; k < invCount; k++) {
      const date = ymd(daysAgo(int(5, span)));
      const lines = ptasks.filter((t) => t.billed_qty > 0);
      if (!lines.length) continue;
      const items = lines.map((t) => {
        const qty = round(t.billed_qty / invCount, 0.25);
        return { name: t.name, qty, unit: t.unit, rate: t.rate, amount: round(qty * t.rate, 0.01), task_id: t.id };
      });
      const subtotal = items.reduce((s, i) => s + i.amount, 0);
      const tax = round(subtotal * 0.18, 0.01);
      const retention = r() < 0.4 ? round(subtotal * 0.05, 1) : 0;
      const deduction = r() < 0.25 ? round(subtotal * 0.01, 1) : 0;
      const amount = round(subtotal + tax - retention - deduction, 0.01);
      const settled = r() < 0.5 ? amount : round(amount * r(), 1);
      settle(addTxn({
        txn_no: nextNo('INV'), type: 'Sales Invoice', category: 'Sales', date, project_id: p.id, party_id: p.client_id,
        description: 'Running bill', items, subtotal, tax, retention, deduction, amount, settled_amount: settled,
        status: settled >= amount ? 'Paid' : settled > 0 ? 'Partly Paid' : 'Unpaid', document_no: String(int(1, 60)),
      }));
    }
    // Material purchases
    for (let k = 0; k < int(11, 18); k++) {
      const vendor = pick(suppliers);
      const items = Array.from({ length: int(1, 2) }, () => {
        const m = pick(materials);
        const qty = m.unit === 'nos' ? int(2000, 9000) : m.unit === 'kg' ? int(400, 2400) : m.unit === 'brass' ? int(4, 16) : int(20, 140);
        return { name: m.name, material_id: m.id, qty, unit: m.unit, rate: m._rate, amount: qty * m._rate };
      });
      const subtotal = items.reduce((s, i) => s + i.amount, 0);
      const tax = round(subtotal * pick([0, 0.05, 0.18]), 0.01);
      const amount = subtotal + tax;
      const settled = r() < 0.7 ? amount : round(amount * r(), 1);
      const ccId = pick([cc('Foundation'), cc('RCC Work'), cc('Brick Work'), cc('Plaster'), cc('Flooring')]).id;
      settle(addTxn({
        txn_no: nextNo('MP'), type: 'Material Purchase', category: 'Expense', date: ymd(daysAgo(int(1, span))), project_id: p.id,
        party_id: vendor.id, items, subtotal, tax, amount, settled_amount: settled, cost_code_id: ccId,
        status: settled >= amount ? 'Paid' : settled > 0 ? 'Partly Paid' : 'Unpaid', description: items.map((i) => i.name).join(', '),
        document_no: String(int(1, 400)),
      }));
    }
    // Sub-contractor work orders, the work measured against them, and bills
    for (let k = 0; k < int(2, 3); k++) {
      const vendor = contractors[(k + projects.indexOf(p)) % contractors.length];
      const picked = ptasks.filter((t) => t.done_qty > 0).sort(() => r() - 0.5).slice(0, int(1, 3));
      if (!picked.length) continue;
      const gst = pick([0, 0, 18]);
      const retention_pct = pick([0, 5, 5]);
      const items = picked.map((t) => ({ id: uid(), name: t.name + ' (labour)', unit: t.unit, qty: t.boq_qty, rate: round(t.rate * 0.35, 1), task_id: t.id }));
      const woDate = daysAgo(int(90, span));
      const wo = {
        id: uid(), wo_no: 'WO-' + (counters.WO = (counters.WO || 17) + 1), project_id: p.id, vendor_id: vendor.id,
        title: picked.map((t) => t.name).join(', '), date: ymd(woDate), status: r() < 0.85 ? 'Approved' : 'Pending', gst, retention_pct,
        note: 'Rates include labour and tools. Material by company.', created_at: woDate.toISOString(),
        milestones: [
          { id: uid(), name: 'Start of work', percent: 10, due_date: ymd(addDays(woDate, 7)), done: true },
          { id: uid(), name: 'Half of work done', percent: 40, due_date: ymd(addDays(woDate, 40)), done: r() < 0.7 },
          { id: uid(), name: 'Work complete & checked', percent: 50, due_date: ymd(addDays(woDate, 80)), done: false },
        ],
        items,
      };
      work_orders.push(wo);
      // Measured work done per item (measurement book lines)
      const measured = {};
      items.forEach((it) => {
        const t = ptasks.find((x) => x.id === it.task_id);
        const target = round(it.qty * Math.min(1, t.done_qty / t.boq_qty), 0.01);
        const n = int(1, 3);
        measured[it.id] = 0;
        for (let m = 0; m < n; m++) {
          const width = it.unit === 'cum' ? round(1 + r() * 3, 0.25) : round(8 + r() * 12, 0.25);
          const height = it.unit === 'cum' ? round(0.3 + r() * 0.9, 0.05) : 1;
          const length = round(target / n / width / height, 0.01);
          const qty = round(length * width * height, 0.01);
          measured[it.id] += qty;
          measurements.push({ id: uid(), project_id: p.id, task_id: t.id, work_order_id: wo.id, wo_item_id: it.id, date: ymd(addDays(woDate, int(5, 60))),
            description: t.name, location: pick(locations), nos: 1, length, width, height, qty, unit: it.unit, deduct: false });
        }
      });
      // 1–2 running bills, each billing part of what was measured
      let billedShare = 0;
      for (let b = 0; b < int(1, 2); b++) {
        const share = b === 0 ? 0.4 + r() * 0.3 : Math.min(0.25, 1 - billedShare);
        billedShare += share;
        const billItems = items.map((it) => {
          const qty = round(measured[it.id] * share, 0.01);
          return { name: it.name, qty, unit: it.unit, rate: it.rate, amount: round(qty * it.rate, 0.01), wo_item_id: it.id, task_id: it.task_id };
        }).filter((x) => x.qty > 0);
        if (!billItems.length) continue;
        const subtotal = billItems.reduce((a, x) => a + x.amount, 0);
        const tax = round(subtotal * gst / 100, 0.01);
        const retention = round(subtotal * retention_pct / 100, 1);
        const deduction = r() < 0.3 ? round(subtotal * 0.01, 1) : 0;
        const adjustments = [
          ...(deduction ? [{ kind: 'deduction', name: 'TDS 1%', amount: deduction }] : []),
          ...(retention ? [{ kind: 'retention', name: `Retention ${retention_pct}%`, amount: retention }] : []),
        ];
        const amount = round(subtotal + tax - retention - deduction, 0.01);
        const settled = r() < 0.6 ? amount : round(amount * r(), 1);
        let bd = addDays(woDate, int(30, 120));
        if (bd > today) bd = daysAgo(int(1, 10));
        settle(addTxn({
          txn_no: nextNo('SC'), type: 'Sub Con Bill', category: 'Expense', date: ymd(bd), project_id: p.id, party_id: vendor.id,
          work_order_id: wo.id, items: billItems, subtotal, tax, retention, deduction, adjustments, amount, settled_amount: settled,
          cost_code_id: picked[0]._cc, sub_cost_code_id: r() < 0.4 ? pick(subCc).id : null,
          status: settled >= amount ? 'Paid' : settled > 0 ? 'Partly Paid' : 'Unpaid', description: `${wo.wo_no} running bill ${b + 1}`,
          document_no: String(int(1, 90)),
        }));
      }
    }
    // A few party-to-party payments and journal entries
    if (r() < 0.6) addTxn({ txn_no: nextNo('PP'), type: 'Party to Party Payment', category: 'Payment', date: ymd(daysAgo(int(5, span))), project_id: p.id,
      party_id: p.client_id, to_party_id: pick(suppliers).id, amount: round(int(10_000, 60_000), 500), payment_method: 'Bank Transfer',
      description: 'Client paid supplier directly' });
    if (r() < 0.4) addTxn({ txn_no: nextNo('JE'), type: 'Journal Entry', category: 'Adjustment', date: ymd(daysAgo(int(5, span))), project_id: p.id,
      party_id: pick(contractors).id, to_party_id: pick(suppliers).id, amount: round(int(2_000, 20_000), 100),
      description: 'Material given to contractor, adjusted against supplier' });
    // Other & equipment expenses
    for (let k = 0; k < int(6, 14); k++) {
      const equip = r() < 0.3;
      const amount = round(int(500, equip ? 25_000 : 9_000), 50);
      settle(addTxn({
        txn_no: nextNo(equip ? 'EQ' : 'OE'), type: equip ? 'Equipment Expense' : 'Other Expense', category: 'Expense',
        date: ymd(daysAgo(int(1, span))), project_id: p.id,
        party_id: equip ? byType('Equipment Supplier')[0].id : pick([byType('Other Vendor')[0], ...workers]).id,
        amount, settled_amount: amount, status: 'Paid', cost_code_id: cc(equip ? 'Excavation' : 'Site Expenses').id,
        description: pick(descs[equip ? 'Equipment Expense' : 'Other Expense']), payment_method: 'Cash', bank_account_id: bank_accounts[0].id,
      }));
    }
    // Occasional returns, notes, material sales
    if (r() < 0.7) {
      const m = pick(materials);
      const qty = int(5, 40);
      addTxn({ txn_no: nextNo('MR'), type: 'Material Return', category: 'Adjustment', date: ymd(daysAgo(int(1, span))), project_id: p.id,
        party_id: pick(suppliers).id, amount: qty * m._rate, items: [{ name: m.name, material_id: m.id, qty, unit: m.unit, rate: m._rate, amount: qty * m._rate }],
        description: 'Excess material returned' });
    }
    if (r() < 0.6) addTxn({ txn_no: nextNo('DN'), type: 'Debit Note', category: 'Adjustment', date: ymd(daysAgo(int(1, span))), project_id: p.id,
      party_id: pick(suppliers).id, amount: round(int(1000, 15000), 100), description: 'Rate difference' });
    if (r() < 0.5) addTxn({ txn_no: nextNo('CN'), type: 'Credit Note', category: 'Adjustment', date: ymd(daysAgo(int(1, span))), project_id: p.id,
      party_id: p.client_id, amount: round(int(2000, 20000), 100), description: 'Discount allowed' });
    if (r() < 0.5) {
      const m = pick(materials);
      const qty = int(10, 60);
      addTxn({ txn_no: nextNo('MS'), type: 'Material Sales', category: 'Sales', date: ymd(daysAgo(int(1, span))), project_id: p.id,
        party_id: p.client_id, amount: qty * m._rate * 1.1, subtotal: qty * m._rate * 1.1, settled_amount: 0, status: 'Unpaid',
        items: [{ name: m.name, material_id: m.id, qty, unit: m.unit, rate: m._rate * 1.1, amount: qty * m._rate * 1.1 }], description: 'Extra material supplied' });
    }
  });

  // ---------- site data ----------
  const progress_entries = [];
  const material_usage = [];
  const attendance = [];
  const remarks = ['Work going as planned', 'Material shortage, slow progress', 'Rain stopped work after lunch', 'Extra labour added', 'Curing in progress', 'Shuttering done'];

  tasks.forEach((t) => {
    if (t.done_qty <= 0) return;
    const s = new Date(t.start_date);
    const e = t.actual_end_date ? new Date(t.actual_end_date) : today;
    const days = Math.max(1, Math.round((Math.min(e, today) - s) / 864e5));
    const n = Math.min(days, int(3, 8));
    for (let k = 0; k < n; k++) {
      const date = ymd(addDays(s, Math.floor((days * k) / n)));
      progress_entries.push({ id: uid(), project_id: t.project_id, task_id: t.id, date, qty: round(t.done_qty / n, 0.5), workers: int(3, 14), remarks: pick(remarks), created_by: pick(users).id });
      const l = round(5 + r() * 25, 0.25), w = round(3 + r() * 12, 0.25), h = t.unit === 'cum' ? round(0.3 + r() * 1.2, 0.05) : 1;
      measurements.push({ id: uid(), project_id: t.project_id, task_id: t.id, work_order_id: null, wo_item_id: null, deduct: false, date, description: t.name, location: pick(locations), nos: 1, length: l, width: w, height: h, qty: round(l * w * h, 0.01), unit: t.unit });
    }
    const usable = materials.filter((m) => ['Cement', 'Aggregates', 'Masonry', 'Steel', 'Finishing'].includes(m.category));
    for (let k = 0; k < int(1, 3); k++) {
      const m = pick(usable);
      material_usage.push({ id: uid(), project_id: t.project_id, task_id: t.id, material_id: m.id, date: ymd(addDays(s, int(0, days))), qty: m.unit === 'nos' ? int(500, 4000) : m.unit === 'kg' ? int(100, 1500) : int(3, 60) });
    }
  });

  // attendance: last 45 days on ongoing projects
  projects.filter((p) => p.status === 'Ongoing').forEach((p) => {
    const crew = workers.slice().sort(() => r() - 0.5).slice(0, int(3, 6));
    p.worker_ids = crew.map((w) => w.id);
    const ptasks = tasksOf(p.id).filter((t) => t.status === 'In Progress');
    for (let d = 45; d >= 1; d--) {
      const date = daysAgo(d);
      if (date.getDay() === 0) continue;
      crew.forEach((w) => {
        const x = r();
        const status = x < 0.8 ? 'Present' : x < 0.9 ? 'Half Day' : 'Absent';
        const wage = status === 'Present' ? 650 : status === 'Half Day' ? 325 : 0;
        attendance.push({ id: uid(), project_id: p.id, task_id: ptasks.length ? pick(ptasks).id : null, worker_id: w.id, date: ymd(date), status, hours: status === 'Present' ? 8 : status === 'Half Day' ? 4 : 0, wage });
      });
    }
  });

  // ---------- procurement ----------
  const material_requests = [];
  const purchase_orders = [];
  const material_receipts = [];
  let mr = 300, po = 500, grn = 700;
  active.forEach((p) => {
    for (let k = 0; k < int(4, 8); k++) {
      const date = daysAgo(int(5, 200));
      const items = Array.from({ length: int(1, 4) }, () => {
        const m = pick(materials);
        const qty = m.unit === 'nos' ? int(1000, 6000) : m.unit === 'kg' ? int(200, 2000) : int(5, 80);
        return { material_id: m.id, qty, approved_qty: r() < 0.85 ? qty : Math.round(qty * 0.7) };
      });
      const status = pick(['Pending', 'Approved', 'Approved', 'Ordered', 'Ordered', 'Rejected']);
      material_requests.push({ id: uid(), mr_no: 'MR-' + ++mr, project_id: p.id, date: ymd(date), requested_by: pick(users).id, status, items });
      if (status === 'Ordered') {
        const vendor = pick(suppliers);
        const poItems = items.map((i) => {
          const m = materials.find((x) => x.id === i.material_id);
          const rec = r() < 0.6 ? i.approved_qty : r() < 0.5 ? Math.round(i.approved_qty * r()) : 0;
          return { material_id: i.material_id, qty: i.approved_qty, rate: m._rate, received_qty: rec };
        });
        const totalRec = poItems.reduce((s, i) => s + i.received_qty, 0);
        const full = poItems.every((i) => i.received_qty >= i.qty);
        const order = { id: uid(), po_no: 'PO-' + ++po, project_id: p.id, vendor_id: vendor.id, date: ymd(addDays(date, int(1, 4))), status: full ? 'Received' : totalRec > 0 ? 'Partly Received' : 'Open', items: poItems };
        purchase_orders.push(order);
        if (totalRec > 0) {
          material_receipts.push({ id: uid(), grn_no: 'GRN-' + ++grn, project_id: p.id, vendor_id: vendor.id, po_id: order.id, date: ymd(addDays(date, int(5, 12))), billed: r() < 0.7,
            items: poItems.filter((i) => i.received_qty > 0).map((i) => ({ material_id: i.material_id, qty: i.received_qty, rate: i.rate })) });
        }
      }
    }
    // receipts without PO
    for (let k = 0; k < int(1, 4); k++) {
      const m = pick(materials);
      material_receipts.push({ id: uid(), grn_no: 'GRN-' + ++grn, project_id: p.id, vendor_id: pick(suppliers).id, po_id: null, date: ymd(daysAgo(int(3, 150))), billed: r() < 0.4,
        items: [{ material_id: m.id, qty: m.unit === 'nos' ? int(500, 3000) : int(5, 50), rate: m._rate }] });
    }
  });

  // ---------- people & admin ----------
  const areas = ['Footing reinforcement', 'Slab shuttering', 'Column alignment', 'Brick wall plumb', 'Plaster finish', 'Waterproofing', 'Electrical conduits', 'Plumbing pressure test'];
  const inspections = Array.from({ length: 28 }, () => {
    const total = int(8, 15);
    const passed = Math.max(0, total - (r() < 0.6 ? 0 : int(1, 4)));
    return { id: uid(), project_id: pick(active).id, date: ymd(daysAgo(int(1, 180))), inspector_id: pick(users).id, area: pick(areas), checks_total: total, checks_passed: passed,
      result: passed === total ? 'Passed' : passed >= total - 2 ? 'Needs Rework' : 'Failed', remarks: passed === total ? 'All good' : 'Corrections required' };
  });

  const payment_requests = Array.from({ length: 30 }, (_, i) => ({
    id: uid(), req_no: 'PR-' + (801 + i), project_id: pick(active).id, party_id: pick([...contractors, ...suppliers]).id, requested_by: pick(users).id,
    date: ymd(daysAgo(int(1, 120))), amount: round(int(5_000, 1_50_000), 500), purpose: pick(['Labour advance', 'Material payment', 'Running bill', 'Machine rent']),
    status: pick(['Pending', 'Approved', 'Paid', 'Paid', 'Rejected']),
  }));

  // Make sure each site received at least what it used (opening stock deliveries).
  const flow = {};
  material_receipts.forEach((g) => g.items.forEach((i) => {
    const k = g.project_id + '|' + i.material_id;
    flow[k] = flow[k] || { rec: 0, used: 0, first: null };
    flow[k].rec += i.qty;
  }));
  material_usage.forEach((u) => {
    const k = u.project_id + '|' + u.material_id;
    flow[k] = flow[k] || { rec: 0, used: 0, first: null };
    flow[k].used += u.qty;
    if (!flow[k].first || u.date < flow[k].first) flow[k].first = u.date;
  });
  Object.entries(flow).forEach(([k, f]) => {
    if (f.used <= f.rec) return;
    const [project_id, material_id] = k.split('|');
    const m = materials.find((x) => x.id === material_id);
    const qty = Math.ceil((f.used - f.rec) * (1.1 + r() * 0.3));
    material_receipts.push({ id: uid(), grn_no: 'GRN-' + ++grn, project_id, vendor_id: pick(suppliers).id, po_id: null,
      date: ymd(addDays(new Date(f.first), -int(1, 5))), billed: r() < 0.85, items: [{ material_id, qty, rate: m._rate }] });
  });

  // ---------- library lists ----------
  const lib = (kind, rows) => rows.map((x) => ({ id: uid(), kind, ...x }));
  const library_items = [
    ...lib('deduction', [{ name: 'TDS 1%', mode: 'Percent', value: 1 }, { name: 'TDS 2%', mode: 'Percent', value: 2 }, { name: 'Labour cess 1%', mode: 'Percent', value: 1 },
      { name: 'Water & electricity', mode: 'Fixed', value: 2000 }, { name: 'Penalty for delay', mode: 'Fixed', value: 5000 }]),
    ...lib('additional_charge', [{ name: 'Transport', mode: 'Fixed', value: 1500 }, { name: 'Loading / unloading (hamali)', mode: 'Fixed', value: 800 }, { name: 'Machine charges', mode: 'Fixed', value: 3000 }]),
    ...lib('retention', [{ name: 'Retention 5%', mode: 'Percent', value: 5 }, { name: 'Security deposit 10%', mode: 'Percent', value: 10 }]),
    ...lib('rate', [
      { name: 'રેતી એક ગાડી 6 mm 30 ટન', unit: 'cft', rate: 45, hsn: '2505' }, { name: 'પી સી સી', unit: 'sqft', rate: 20, hsn: '995454' },
      { name: 'પાર્કિંગ સ્ટાઇલ', unit: 'sqft', rate: 55, hsn: '995454' }, { name: 'પ્લાસ્ટર', unit: 'sqft', rate: 32, hsn: '995454' },
      { name: 'ચણતર કામ', unit: 'sqft', rate: 95, hsn: '995454' }, { name: 'Slab RCC', unit: 'sqft', rate: 210, hsn: '995454' },
      { name: 'Excavation', unit: 'cum', rate: 180, hsn: '995454' }, { name: 'Wall', unit: 'sqft', rate: 325, hsn: '995454' },
      { name: 'Lebal (levelling)', unit: 'sqft', rate: 10, hsn: '995454' }, { name: 'Aluminium window', unit: 'sqft', rate: 420, hsn: '7610' },
    ]),
    ...lib('subcon_rate', [{ name: 'Brick work labour', unit: 'sqft', rate: 18 }, { name: 'Plaster labour', unit: 'sqft', rate: 12 }, { name: 'Slab shuttering & casting labour', unit: 'sqft', rate: 70 },
      { name: 'Tiles fitting labour', unit: 'sqft', rate: 16 }, { name: 'Plumbing per point', unit: 'pt', rate: 650 }]),
    ...lib('material_category', ['Cement', 'Aggregates', 'Masonry', 'Steel', 'Plumbing', 'Electrical', 'Finishing', 'Fabrication'].map((name) => ({ name }))),
    ...lib('progress', [{ name: 'Plinth level', value: 15 }, { name: 'Lintel level', value: 35 }, { name: 'Slab casting', value: 55 }, { name: 'Plaster', value: 75 }, { name: 'Finishing & handover', value: 100 }]),
    ...lib('workforce', [{ name: 'Mason (kadiya)', rate: 900 }, { name: 'Helper (majur)', rate: 550 }, { name: 'Carpenter', rate: 850 }, { name: 'Bar bender', rate: 800 }, { name: 'Electrician', rate: 900 }]),
  ];

  // drop internal helper fields
  materials.forEach((m) => delete m._rate);
  tasks.forEach((t) => delete t._cc);

  return {
    company, users, parties, projects, cost_codes, bank_accounts, transactions, tasks, progress_entries, measurements,
    materials, material_requests, purchase_orders, material_receipts, material_usage, attendance, inspections, payment_requests, work_orders, library_items, delete_logs: [],
  };
}
