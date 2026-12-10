import { nameOf, materialEvents } from '../common.js';
import { sum, groupSum, groupPair } from '../engine.js';

const col = (key, label, type = 'text', o = {}) => ({ key, label, type, ...o });
const projectF = { key: 'project', label: 'Project', type: 'select' };
const materialF = { key: 'material', label: 'Material', type: 'select' };
const vendorF = { key: 'vendor', label: 'Vendor', type: 'select' };
const PROC = ['projects', 'parties', 'materials', 'users'];

function receiptItems(d, filter) {
  return d.material_receipts.filter(filter).flatMap((g) =>
    g.items.map((i) => ({
      date: g.date, grn_no: g.grn_no, project: nameOf(d.projectsById, g.project_id), vendor: nameOf(d.partiesById, g.vendor_id),
      po_no: g.po_id ? nameOf(d.purchase_ordersById, g.po_id, 'po_no') : null,
      material: nameOf(d.materialsById, i.material_id), unit: nameOf(d.materialsById, i.material_id, 'unit'), qty: i.qty, rate: i.rate, value: i.qty * i.rate,
      billed: g.billed ? 'Billed' : 'Not billed',
    }))
  );
}

function poItems(d) {
  return d.purchase_orders.flatMap((p) =>
    p.items.map((i) => ({
      date: p.date, po_no: p.po_no, project: nameOf(d.projectsById, p.project_id), vendor: nameOf(d.partiesById, p.vendor_id), status: p.status,
      material: nameOf(d.materialsById, i.material_id), unit: nameOf(d.materialsById, i.material_id, 'unit'), qty: i.qty, received_qty: i.received_qty,
      pending_qty: Math.max(0, i.qty - i.received_qty), rate: i.rate, value: i.qty * i.rate, received_value: i.received_qty * i.rate,
      pending_value: Math.max(0, i.qty - i.received_qty) * i.rate,
    }))
  );
}

export const materialReports = [
  {
    id: 'material-request-item',
    group: 'materials',
    title: 'Material Request Item Report',
    description: 'Materials asked for from site, and how much was approved.',
    tables: ['material_requests', ...PROC],
    build: (d) =>
      d.material_requests.flatMap((r) =>
        r.items.map((i) => ({
          date: r.date, mr_no: r.mr_no, project: nameOf(d.projectsById, r.project_id), material: nameOf(d.materialsById, i.material_id),
          unit: nameOf(d.materialsById, i.material_id, 'unit'), qty: i.qty, approved_qty: r.status === 'Rejected' || r.status === 'Pending' ? 0 : i.approved_qty,
          status: r.status, requested_by: nameOf(d.usersById, r.requested_by),
        }))
      ),
    columns: [
      col('date', 'Date', 'date'), col('mr_no', 'Request no.'), col('project', 'Project'), col('material', 'Material'), col('qty', 'Requested', 'number'),
      col('approved_qty', 'Approved', 'number'), col('unit', 'Unit'), col('status', 'Status', 'status'), col('requested_by', 'Requested by'),
    ],
    filters: [{ key: 'date', label: 'Date', type: 'date' }, projectF, { key: 'status', label: 'Status', type: 'select' }, materialF, { key: 'requested_by', label: 'Requested by', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Requests', value: new Set(rows.map((r) => r.mr_no)).size, format: 'number', note: `${rows.length} items` },
      { label: 'Pending approval', value: new Set(rows.filter((r) => r.status === 'Pending').map((r) => r.mr_no)).size, format: 'number', tone: 'negative' },
      { label: 'Ordered', value: new Set(rows.filter((r) => r.status === 'Ordered').map((r) => r.mr_no)).size, format: 'number', tone: 'positive' },
    ],
    charts: (rows) => [
      { title: 'Requests by status', kind: 'bars', format: 'number', items: groupSum(rows, 'status') },
      { title: 'Most requested materials', kind: 'bars', format: 'number', items: groupSum(rows, 'material') },
    ],
  },
  {
    id: 'material-received-used',
    group: 'materials',
    title: 'Project Material Report (Received & Used)',
    description: 'For each project: how much of each material came (bricks, cement, sand…), from which vendor, how much was used and what is left.',
    tables: ['material_receipts', 'material_usage', 'transactions', 'tasks', ...PROC],
    build: materialEvents,
    columns: [
      col('date', 'Date', 'date'), col('project', 'Project'), col('material', 'Material'), col('movement', 'Movement', 'status'), col('party', 'From / to'), col('ref', 'Bill / GRN no.'),
      col('received', 'In', 'number'), col('used', 'Out', 'number'), col('unit', 'Unit'), col('rate', 'Rate', 'money'), col('value', 'Value', 'money', { total: true }),
    ],
    filters: [{ key: 'date', label: 'Date', type: 'date' }, projectF, materialF, { key: 'party', label: 'From / to', type: 'select' }, { key: 'movement', label: 'Movement', type: 'select' }, { key: 'category', label: 'Category', type: 'select' }],
    summary: {
      label: 'Project × material',
      group: (r) => r.project + '|' + r.material,
      fields: (g) => ({
        project: g[0].project, material: g[0].material, unit: g[0].unit, received: sum(g, 'received'), used: sum(g, 'used'), balance: sum(g, 'received') - sum(g, 'used'),
        from: [...new Set(g.filter((r) => r.received).map((r) => r.party).filter(Boolean))].join(', '), in_value: sum(g, (r) => r.received * r.rate),
      }),
      columns: [
        col('project', 'Project'), col('material', 'Material'), col('from', 'From (vendor)'), col('received', 'Came', 'number'),
        col('used', 'Used / out', 'number'), col('balance', 'On site', 'number', { signed: true }), col('unit', 'Unit'), col('in_value', 'Value of material', 'money', { total: true }),
      ],
      defaultSort: { key: 'project', dir: 'asc' },
    },
    cards: (rows) => [
      { label: 'Receipts', value: rows.filter((r) => r.movement === 'Received').length, format: 'number' },
      { label: 'Usage entries', value: rows.filter((r) => r.movement === 'Used').length, format: 'number' },
      { label: 'Value received', value: sum(rows, (r) => r.received * r.rate), format: 'money' },
      { label: 'Value used', value: sum(rows, (r) => r.used * r.rate), format: 'money' },
    ],
    charts: (rows) => [
      { title: 'Value received vs used by project', kind: 'pair', format: 'money', legend: ['Received', 'Used'], items: groupPair(rows, 'project', (r) => r.received * r.rate, (r) => r.used * r.rate) },
    ],
  },
  {
    id: 'material-stock',
    group: 'materials',
    title: 'Material Stock Report',
    description: 'Stock of each material across all sites, with value.',
    tables: ['material_receipts', 'material_usage', 'transactions', 'tasks', ...PROC],
    build: materialEvents,
    columns: [col('date', 'Date', 'date'), col('project', 'Project'), col('material', 'Material'), col('movement', 'Movement', 'status'), col('received', 'In', 'number'), col('used', 'Out', 'number')],
    filters: [projectF, { key: 'category', label: 'Category', type: 'select' }, materialF],
    summary: {
      label: 'Stock by material',
      group: (r) => r.material,
      fields: (g) => {
        const rec = sum(g, 'received'), used = sum(g, 'used');
        const recVal = sum(g, (r) => r.received * r.rate);
        const avgRate = rec ? recVal / rec : 0;
        const stock = rec - used;
        return {
          material: g[0].material, category: g[0].category, unit: g[0].unit, received: rec, used, stock, rate: avgRate, value: Math.max(0, stock) * avgRate,
          level: rec === 0 ? 'No stock' : stock <= rec * 0.1 ? 'Low' : 'OK',
        };
      },
      columns: [
        col('material', 'Material'), col('category', 'Category'), col('unit', 'Unit'), col('received', 'Total in', 'number'), col('used', 'Total out', 'number'),
        col('stock', 'In stock', 'number'), col('rate', 'Avg rate', 'money'), col('value', 'Stock value', 'money', { total: true }), col('level', 'Level', 'status'),
      ],
      defaultSort: { key: 'value', dir: 'desc' },
    },
    cards: (rows) => {
      const byMat = {};
      rows.forEach((r) => {
        byMat[r.material] = byMat[r.material] || { rec: 0, used: 0, val: 0 };
        byMat[r.material].rec += r.received;
        byMat[r.material].used += r.used;
        byMat[r.material].val += r.received * r.rate;
      });
      const list = Object.values(byMat);
      const value = list.reduce((s, m) => s + (m.rec ? Math.max(0, m.rec - m.used) * (m.val / m.rec) : 0), 0);
      return [
        { label: 'Stock value', value, format: 'money' },
        { label: 'Materials in stock', value: list.filter((m) => m.rec - m.used > 0).length, format: 'number' },
        { label: 'Low stock', value: list.filter((m) => m.rec && m.rec - m.used <= m.rec * 0.1).length, format: 'number', tone: 'negative' },
      ];
    },
    charts: (rows) => [{ title: 'Value received by category', kind: 'bars', format: 'money', items: groupSum(rows, 'category', (r) => r.received * r.rate) }],
  },
  {
    id: 'unbilled-item',
    group: 'materials',
    title: 'Unbilled Item Report',
    description: 'Material received on site but the vendor bill is not entered yet.',
    tables: ['material_receipts', 'purchase_orders', ...PROC],
    build: (d) => receiptItems(d, (g) => !g.billed),
    columns: [
      col('date', 'Received on', 'date'), col('grn_no', 'GRN no.'), col('po_no', 'PO no.'), col('project', 'Project'), col('vendor', 'Vendor'),
      col('material', 'Material'), col('qty', 'Qty', 'number'), col('unit', 'Unit'), col('rate', 'Rate', 'money'), col('value', 'Value', 'money', { total: true }),
    ],
    filters: [{ key: 'date', label: 'Received on', type: 'date' }, projectF, vendorF, materialF],
    defaultSort: { key: 'date', dir: 'asc' },
    cards: (rows) => [
      { label: 'Unbilled value', value: sum(rows, 'value'), format: 'money', tone: 'negative' },
      { label: 'GRNs waiting for bill', value: new Set(rows.map((r) => r.grn_no)).size, format: 'number' },
      { label: 'Vendors', value: new Set(rows.map((r) => r.vendor)).size, format: 'number' },
    ],
    charts: (rows) => [{ title: 'Unbilled value by vendor', kind: 'bars', format: 'money', items: groupSum(rows, 'vendor', 'value') }],
  },
  {
    id: 'po-summary',
    group: 'materials',
    title: 'PO Summary Report',
    description: 'Each purchase order with ordered, received and pending value.',
    tables: ['purchase_orders', ...PROC],
    build: poItems,
    columns: [col('date', 'Date', 'date'), col('po_no', 'PO no.'), col('material', 'Material'), col('value', 'Value', 'money')],
    filters: [{ key: 'date', label: 'PO date', type: 'date' }, projectF, vendorF, { key: 'status', label: 'Status', type: 'select' }],
    summary: {
      label: 'Purchase orders',
      group: (r) => r.po_no,
      fields: (g) => ({
        date: g[0].date, po_no: g[0].po_no, project: g[0].project, vendor: g[0].vendor, items: g.length, value: sum(g, 'value'),
        received_value: sum(g, 'received_value'), pending_value: sum(g, 'pending_value'), status: g[0].status,
      }),
      columns: [
        col('date', 'Date', 'date'), col('po_no', 'PO no.'), col('project', 'Project'), col('vendor', 'Vendor'), col('items', 'Items', 'number'),
        col('value', 'Order value', 'money', { total: true }), col('received_value', 'Received', 'money', { total: true }),
        col('pending_value', 'Pending', 'money', { total: true }), col('status', 'Status', 'status'),
      ],
      defaultSort: { key: 'date', dir: 'desc' },
    },
    cards: (rows) => [
      { label: 'Purchase orders', value: new Set(rows.map((r) => r.po_no)).size, format: 'number' },
      { label: 'Order value', value: sum(rows, 'value'), format: 'money' },
      { label: 'Received', value: sum(rows, 'received_value'), format: 'money', tone: 'positive' },
      { label: 'Pending delivery', value: sum(rows, 'pending_value'), format: 'money', tone: 'negative' },
    ],
    charts: (rows) => [{ title: 'Received vs pending by vendor', kind: 'pair', format: 'money', legend: ['Received', 'Pending'], items: groupPair(rows, 'vendor', 'received_value', 'pending_value') }],
  },
  {
    id: 'purchase-order-item',
    group: 'materials',
    title: 'Purchase Order Item Report',
    description: 'Every item on purchase orders, with quantity still to come.',
    tables: ['purchase_orders', ...PROC],
    build: poItems,
    columns: [
      col('date', 'PO date', 'date'), col('po_no', 'PO no.'), col('project', 'Project'), col('vendor', 'Vendor'), col('material', 'Material'),
      col('qty', 'Ordered', 'number'), col('received_qty', 'Received', 'number'), col('pending_qty', 'Pending', 'number'), col('unit', 'Unit'),
      col('rate', 'Rate', 'money'), col('value', 'Value', 'money', { total: true }), col('status', 'PO status', 'status'),
    ],
    filters: [{ key: 'date', label: 'PO date', type: 'date' }, projectF, vendorF, materialF, { key: 'status', label: 'PO status', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Items ordered', value: rows.length, format: 'number' },
      { label: 'Fully received', value: rows.filter((r) => r.pending_qty === 0).length, format: 'number', tone: 'positive' },
      { label: 'Waiting for delivery', value: rows.filter((r) => r.pending_qty > 0).length, format: 'number', tone: 'negative' },
    ],
    charts: (rows) => [{ title: 'Pending value by material', kind: 'bars', format: 'money', items: groupSum(rows, 'material', 'pending_value') }],
  },
  {
    id: 'material-received-without-po',
    group: 'materials',
    title: 'Material Received without PO',
    description: 'Deliveries that came in without a purchase order.',
    tables: ['material_receipts', 'purchase_orders', ...PROC],
    build: (d) => receiptItems(d, (g) => !g.po_id),
    columns: [
      col('date', 'Received on', 'date'), col('grn_no', 'GRN no.'), col('project', 'Project'), col('vendor', 'Vendor'), col('material', 'Material'),
      col('qty', 'Qty', 'number'), col('unit', 'Unit'), col('rate', 'Rate', 'money'), col('value', 'Value', 'money', { total: true }), col('billed', 'Bill', 'status'),
    ],
    filters: [{ key: 'date', label: 'Received on', type: 'date' }, projectF, vendorF, materialF, { key: 'billed', label: 'Bill', type: 'select' }],
    defaultSort: { key: 'date', dir: 'desc' },
    cards: (rows) => [
      { label: 'Deliveries without PO', value: new Set(rows.map((r) => r.grn_no)).size, format: 'number' },
      { label: 'Value', value: sum(rows, 'value'), format: 'money' },
      { label: 'Not billed yet', value: sum(rows.filter((r) => r.billed === 'Not billed'), 'value'), format: 'money', tone: 'negative' },
    ],
    charts: (rows) => [{ title: 'Value by vendor', kind: 'bars', format: 'money', items: groupSum(rows, 'vendor', 'value') }],
  },
];
