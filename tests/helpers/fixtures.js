// Deterministic fixtures for the whole app. Every id and date is fixed so tests
// can assert on exact values. Field names follow src/data/tables.js and seed.js.
import { TABLES } from '../../src/data/tables.js';

// A fixed "today" for tests; use with clock.freezeDate(t, TODAY).
export const TODAY = '2026-06-15';

// Build a local-noon Date (month is 1-based) so timezone changes do not shift the day.
export function atLocal(y, m, d) {
  return new Date(y, m - 1, d, 12);
}

// Every table as an empty array (the 21 keys from TABLES).
export function emptyData() {
  const out = {};
  for (const table of TABLES) out[table] = [];
  return out;
}

// Add `${table}ById` lookup maps for every table, mimicking db.loadTables().
export function withLookups(data) {
  const out = { ...data };
  for (const table of TABLES) {
    if (!Array.isArray(out[table])) out[table] = [];
    out[table + 'ById'] = Object.fromEntries(out[table].map((row) => [row.id, row]));
  }
  return out;
}

// Defaults shared by every transaction row (the spread in seed.js addTxn).
const txnDefaults = {
  created_at: '2026-05-01T09:00:00.000Z',
  created_by: 'user-1',
  document_no: null,
  reference_no: null,
  sub_cost_code_id: null,
  bank_account_id: null,
  payment_method: null,
  items: [],
  subtotal: 0,
  tax: 0,
  discount: 0,
  deduction: 0,
  retention: 0,
  settled_amount: 0,
  status: null,
  description: null,
  project_id: null,
  party_id: null,
};
const txn = (overrides) => ({ ...txnDefaults, ...overrides });

// A fixed-ID mini dataset that exercises every feature area.
export function fixtureData() {
  return {
    company: [
      {
        id: 'company-1',
        name: 'Shriji Construction',
        address: 'Amja, Gandhinagar, Gujarat',
        phone: '98253 84030',
        gstin: '24ABCDE1234F1Z5',
        terms: 'All disputes are subject to Gandhinagar jurisdiction only.',
        bank_details: 'SBI Current A/c 32562308870 · IFSC SBIN0001234 · Amja branch',
      },
    ],

    users: [
      { id: 'user-1', name: 'Rakesh Sathvara', role: 'Admin' },
      { id: 'user-2', name: 'Mahesh Patel', role: 'Site Engineer' },
    ],

    parties: [
      { id: 'party-client', pid: 'PID-1', name: 'Sajaybhai Chaudhari', type: 'Client', phone: '9100000001', opening_balance: 0, address: 'Amja, Gandhinagar' },
      { id: 'party-vendor', pid: 'PID-2', name: 'Aarvindbhai Cement', type: 'Material Supplier', phone: '9100000002', opening_balance: 0, address: 'Kalol, Gandhinagar', bank_name: 'SBI', account_no: '10001234', ifsc: 'SBIN0001234' },
      { id: 'party-contractor', pid: 'PID-3', name: 'Vinod Aluminium Works', type: 'Contractor', phone: '9100000003', opening_balance: 0, address: 'Sector 21, Gandhinagar', bank_name: 'HDFC Bank', account_no: '20005678', ifsc: 'HDFC0004321' },
      { id: 'party-worker', pid: 'PID-4', name: 'Rajubhai Raval', type: 'Worker', phone: '9100000004', opening_balance: 0, address: 'Rampura, Dehgam' },
    ],

    projects: [
      { id: 'project-1', code: 'PRJ-101', name: 'Sajaybhai Bungalow', client_id: 'party-client', location: 'Amja', status: 'Ongoing', start_date: '2026-01-05', end_date: '2026-09-30', budget: 950000 },
      { id: 'project-2', code: 'PRJ-102', name: 'Balva House', client_id: 'party-client', location: 'Balva', status: 'Completed', start_date: '2025-09-01', end_date: '2026-04-30', budget: 1200000 },
    ],

    cost_codes: [
      { id: 'cc-1', name: 'Excavation', parent_id: null },
      { id: 'cc-2', name: 'RCC Work', parent_id: null },
      { id: 'cc-2-sub', name: 'Sub Contractor', parent_id: 'cc-2' },
    ],

    bank_accounts: [
      { id: 'bank-cash', name: 'Cash in Hand', type: 'Cash' },
      { id: 'bank-sbi', name: 'SBI Current A/c ••4021', type: 'Bank' },
    ],

    transactions: [
      // One sales invoice with a task-linked line (moves task.billed_qty).
      txn({
        id: 'txn-inv-1', txn_no: 'INV-101', type: 'Sales Invoice', category: 'Sales', date: '2026-05-10',
        project_id: 'project-1', party_id: 'party-client', description: 'Running bill', document_no: '1',
        items: [{ name: 'Excavation', qty: 50, unit: 'cum', rate: 200, amount: 10000, task_id: 'task-1' }],
        subtotal: 10000, tax: 1800, amount: 11800, settled_amount: 5000, status: 'Partly Paid',
      }),
      // One expense bill (material purchase).
      txn({
        id: 'txn-exp-1', txn_no: 'MP-101', type: 'Material Purchase', category: 'Expense', date: '2026-05-12',
        project_id: 'project-1', party_id: 'party-vendor', cost_code_id: 'cc-2', description: 'Cement (OPC 53)',
        items: [{ name: 'Cement (OPC 53)', material_id: 'mat-cement', qty: 10, unit: 'bag', rate: 380, amount: 3800 }],
        subtotal: 3800, tax: 0, amount: 3800, settled_amount: 0, status: 'Unpaid',
      }),
      // One Payment In advance (not linked to a bill).
      txn({
        id: 'txn-pin-adv', txn_no: 'PI-101', type: 'Payment In', category: 'Payment', date: '2026-05-01',
        project_id: 'project-1', party_id: 'party-client', amount: 20000, subtotal: 20000,
        payment_method: 'Bank Transfer', bank_account_id: 'bank-sbi', description: 'Advance received',
      }),
      // One Payment Out advance (not linked to a bill).
      txn({
        id: 'txn-pout-adv', txn_no: 'CB-101', type: 'Payment Out', category: 'Payment', date: '2026-05-02',
        project_id: 'project-1', party_id: 'party-contractor', amount: 15000, subtotal: 15000,
        payment_method: 'Cash', bank_account_id: 'bank-cash', description: 'Advance to contractor',
      }),
      // Debit note.
      txn({ id: 'txn-dn-1', txn_no: 'DN-101', type: 'Debit Note', category: 'Adjustment', date: '2026-05-15', project_id: 'project-1', party_id: 'party-vendor', amount: 1000, description: 'Rate difference' }),
      // Credit note.
      txn({ id: 'txn-cn-1', txn_no: 'CN-101', type: 'Credit Note', category: 'Adjustment', date: '2026-05-16', project_id: 'project-1', party_id: 'party-client', amount: 2000, description: 'Discount allowed' }),
      // Material return.
      txn({
        id: 'txn-mr-1', txn_no: 'MR-101', type: 'Material Return', category: 'Adjustment', date: '2026-05-17',
        project_id: 'project-1', party_id: 'party-vendor', description: 'Excess material returned',
        items: [{ name: 'Cement (OPC 53)', material_id: 'mat-cement', qty: 2, unit: 'bag', rate: 380, amount: 760 }],
        subtotal: 760, amount: 760,
      }),
      // Party-to-party payment.
      txn({
        id: 'txn-p2p-1', txn_no: 'PP-101', type: 'Party to Party Payment', category: 'Payment', date: '2026-05-18',
        project_id: 'project-1', party_id: 'party-client', to_party_id: 'party-vendor', amount: 5000,
        payment_method: 'Bank Transfer', bank_account_id: 'bank-sbi', description: 'Client paid supplier directly',
      }),
      // Journal entry.
      txn({
        id: 'txn-je-1', txn_no: 'JE-101', type: 'Journal Entry', category: 'Adjustment', date: '2026-05-19',
        project_id: 'project-1', party_id: 'party-contractor', to_party_id: 'party-vendor', amount: 3000,
        description: 'Material given to contractor, adjusted against supplier',
      }),
      // Sub-contractor bill raised against the work order.
      txn({
        id: 'txn-sc-1', txn_no: 'SC-101', type: 'Sub Con Bill', category: 'Expense', date: '2026-05-20',
        project_id: 'project-1', party_id: 'party-contractor', work_order_id: 'wo-1', cost_code_id: 'cc-2',
        description: 'WO-18 running bill 1', document_no: '7',
        items: [{ name: 'RCC Work (labour)', qty: 50, unit: 'cum', rate: 70, amount: 3500, task_id: 'task-2', wo_item_id: 'woi-1' }],
        subtotal: 3500, tax: 630, deduction: 35, retention: 175, amount: 3920, settled_amount: 0, status: 'Unpaid',
        adjustments: [
          { kind: 'deduction', name: 'TDS 1%', amount: 35 },
          { kind: 'retention', name: 'Retention 5%', amount: 175 },
        ],
      }),
    ],

    tasks: [
      {
        id: 'task-1', project_id: 'project-1', name: 'Excavation', unit: 'cum', boq_qty: 100, rate: 200,
        done_qty: 50, billed_qty: 40, start_date: '2026-01-05', end_date: '2026-01-25', actual_end_date: null,
        status: 'In Progress', budget_labour: 7000, budget_material: 3000, actual_labour: 3500, actual_material: 1500,
      },
      {
        id: 'task-2', project_id: 'project-1', name: 'RCC Work', unit: 'cum', boq_qty: 60, rate: 6500,
        done_qty: 60, billed_qty: 60, start_date: '2026-01-26', end_date: '2026-03-15', actual_end_date: '2026-03-18',
        status: 'Completed', budget_labour: 150000, budget_material: 240000, actual_labour: 148000, actual_material: 238000,
      },
      {
        id: 'task-3', project_id: 'project-2', name: 'Excavation', unit: 'cum', boq_qty: 80, rate: 180,
        done_qty: 80, billed_qty: 80, start_date: '2025-09-01', end_date: '2025-09-20', actual_end_date: '2025-09-19',
        status: 'Completed', budget_labour: 6000, budget_material: 3000, actual_labour: 6000, actual_material: 2900,
      },
    ],

    progress_entries: [
      { id: 'progress-1', project_id: 'project-1', task_id: 'task-1', date: '2026-01-15', qty: 50, workers: 6, remarks: 'Work going as planned', created_by: 'user-1' },
    ],

    measurements: [
      {
        id: 'meas-1', project_id: 'project-1', task_id: 'task-2', work_order_id: 'wo-1', wo_item_id: 'woi-1',
        date: '2026-03-10', description: 'RCC Work', location: 'Ground Floor', nos: 1, length: 10, width: 5,
        height: 1, qty: 50, unit: 'cum', deduct: false,
      },
    ],

    materials: [
      { id: 'mat-cement', name: 'Cement (OPC 53)', unit: 'bag', category: 'Cement' },
      { id: 'mat-steel', name: 'TMT Steel 12mm', unit: 'kg', category: 'Steel' },
    ],

    material_requests: [
      {
        id: 'mreq-1', mr_no: 'MR-301', project_id: 'project-1', date: '2026-05-20', requested_by: 'user-1',
        status: 'Pending', items: [{ material_id: 'mat-cement', qty: 50, approved_qty: 50 }],
      },
    ],

    purchase_orders: [
      {
        id: 'po-1', po_no: 'PO-501', project_id: 'project-1', vendor_id: 'party-vendor', date: '2026-05-21',
        status: 'Open', items: [{ material_id: 'mat-cement', qty: 50, rate: 380, received_qty: 0 }],
      },
    ],

    material_receipts: [
      {
        id: 'grn-1', grn_no: 'GRN-701', project_id: 'project-1', vendor_id: 'party-vendor', po_id: 'po-1',
        date: '2026-05-25', billed: true, items: [{ material_id: 'mat-cement', qty: 50, rate: 380 }],
      },
    ],

    material_usage: [
      { id: 'usage-1', project_id: 'project-1', task_id: 'task-1', material_id: 'mat-cement', date: '2026-05-26', qty: 20 },
    ],

    attendance: [
      { id: 'att-1', project_id: 'project-1', task_id: 'task-1', worker_id: 'party-worker', date: '2026-05-27', status: 'Present', hours: 8, wage: 650 },
    ],

    inspections: [
      {
        id: 'insp-1', project_id: 'project-1', date: '2026-05-28', inspector_id: 'user-2', area: 'Slab shuttering',
        checks_total: 10, checks_passed: 10, result: 'Passed', remarks: 'All good',
      },
    ],

    payment_requests: [
      {
        id: 'preq-1', req_no: 'PR-801', project_id: 'project-1', party_id: 'party-contractor', requested_by: 'user-1',
        date: '2026-05-29', amount: 25000, purpose: 'Labour advance', status: 'Pending',
      },
    ],

    work_orders: [
      {
        id: 'wo-1', wo_no: 'WO-18', project_id: 'project-1', vendor_id: 'party-contractor', title: 'RCC Work',
        date: '2026-02-01', status: 'Approved', gst: 18, retention_pct: 5,
        note: 'Rates include labour and tools. Material by company.', created_at: '2026-02-01T00:00:00.000Z',
        milestones: [
          { id: 'wom-1', name: 'Start of work', percent: 10, due_date: '2026-02-08', done: true },
          { id: 'wom-2', name: 'Half of work done', percent: 40, due_date: '2026-03-13', done: true },
          { id: 'wom-3', name: 'Work complete & checked', percent: 50, due_date: '2026-04-22', done: false },
        ],
        items: [{ id: 'woi-1', name: 'RCC Work (labour)', unit: 'cum', qty: 50, rate: 70, task_id: 'task-2' }],
      },
    ],

    library_items: [
      { id: 'lib-1', kind: 'deduction', name: 'TDS 1%', mode: 'Percent', value: 1 },
      { id: 'lib-2', kind: 'additional_charge', name: 'Transport', mode: 'Fixed', value: 1500 },
      { id: 'lib-3', kind: 'material_category', name: 'Cement' },
      { id: 'lib-4', kind: 'progress', name: 'Slab casting', value: 55 },
      { id: 'lib-5', kind: 'rate', name: 'Excavation', unit: 'cum', rate: 180, hsn: '995454' },
      { id: 'lib-6', kind: 'subcon_rate', name: 'Brick work labour', unit: 'sqft', rate: 18 },
      { id: 'lib-7', kind: 'retention', name: 'Retention 5%', mode: 'Percent', value: 5 },
      { id: 'lib-8', kind: 'workforce', name: 'Mason (kadiya)', rate: 900 },
    ],

    delete_logs: [
      {
        id: 'del-1', table_name: 'transactions', row_id: 'txn-old', label: 'INV-OLD',
        data: { id: 'txn-old', txn_no: 'INV-OLD', type: 'Sales Invoice', category: 'Sales', amount: 500 },
        deleted_at: '2026-05-30T10:00:00.000Z', deleted_by: 'Rakesh Sathvara',
      },
    ],
  };
}
