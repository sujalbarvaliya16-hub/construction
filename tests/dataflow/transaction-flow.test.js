// Scenario B-2 of the end-to-end data-flow suite.
//
// Proves transaction side effects travel through the REAL modules:
//   real db.js -> real localStore -> real txnLogic.saveTransaction/deleteTransaction
//   -> task.billed_qty, moneySummary, company-sales report, delete_logs
//   -> every assertion is re-read from a fresh db.get/db.list (persisted, not cached).
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { moneySummary } from '../../src/data/domain.js';
import { getReport } from '../../src/reports/registry.js';
import { installBrowserShim, resetShim } from '../helpers/browser-shim.js';
import { loadLocalDb, loadTxnLogic } from '../helpers/real-stores.js';
import { fixtureData } from '../helpers/fixtures.js';

const SALES_TYPES = ['Sales Invoice', 'Material Sales'];

describe('data flow: saveTransaction/deleteTransaction through the real db', () => {
  let dbmod;
  let db;
  let txn;
  let fx;
  let report;
  let baselineBilled;
  let projectSalesBefore;
  let savedRow;
  let savedFinal;

  // A Sales Invoice whose single line is linked to task-1 (moves billed_qty).
  const bill = (qty, amount) => ({
    type: 'Sales Invoice',
    category: 'Sales',
    date: '2026-06-01',
    project_id: 'project-1',
    party_id: 'party-client',
    items: [{ name: 'Excavation', qty, unit: 'cum', rate: 200, amount, task_id: 'task-1' }],
    subtotal: amount,
    tax: 0,
    amount,
  });

  const currentData = async () => ({
    transactions: await db.list('transactions'),
    users: await db.list('users'),
  });

  const findReportRow = async (txnNo) =>
    report.build(await dbmod.loadTables(report.tables)).find((r) => r.txn_no === txnNo);

  before(async () => {
    installBrowserShim();
    dbmod = await loadLocalDb();
    db = dbmod.db;
    fx = fixtureData();
    await dbmod.importAll(fx);
    txn = await loadTxnLogic();
    report = getReport('company-sales');
    assert.ok(report, 'company-sales report definition exists');
  });

  after(() => {
    resetShim();
  });

  test('1. baseline: fixture task-1 billed_qty and project-1 sales', async () => {
    const task = await db.get('tasks', 'task-1');
    assert.ok(task);
    assert.equal(task.billed_qty, 40, 'fixture task-1 starts at 40 billed');
    baselineBilled = task.billed_qty;

    projectSalesBefore = moneySummary(await db.list('transactions'), 'project-1').sales;
    const expectedSales = fx.transactions
      .filter((t) => t.project_id === 'project-1' && SALES_TYPES.includes(t.type))
      .reduce((a, t) => a + (Number(t.amount) || 0), 0);
    assert.equal(projectSalesBefore, expectedSales);
  });

  test('2. CREATE applies billed_qty, moneySummary and the sales report', async () => {
    savedRow = await txn.saveTransaction(bill(10, 2000), await currentData());

    assert.match(savedRow.txn_no, /^INV-/);
    assert.equal(savedRow.txn_no, 'INV-102', 'nextNumber continues past fixture INV-101');
    assert.equal(savedRow.items[0].task_id, 'task-1');
    assert.equal(savedRow.created_by, 'user-1');

    assert.equal((await db.get('tasks', 'task-1')).billed_qty, baselineBilled + 10);

    const salesAfter = moneySummary(await db.list('transactions'), 'project-1').sales;
    assert.equal(salesAfter, projectSalesBefore + 2000);

    const row = await findReportRow(savedRow.txn_no);
    assert.ok(row, 'new invoice is in the company-sales report');
    assert.equal(row.amount, 2000);
  });

  test('3. EDIT reverses the old billed effect and applies the new one', async () => {
    savedFinal = await txn.saveTransaction(bill(15, 3000), await currentData(), savedRow);

    assert.equal(savedFinal.id, savedRow.id, 'editing keeps the same row id');
    assert.equal(savedFinal.txn_no, 'INV-102', 'editing keeps the txn_no');
    assert.equal((await db.get('tasks', 'task-1')).billed_qty, baselineBilled + 15);

    const row = await findReportRow('INV-102');
    assert.ok(row);
    assert.equal(row.amount, 3000);
  });

  test('4. DELETE returns billed_qty to baseline and logs the removal', async () => {
    await txn.deleteTransaction(savedFinal, await currentData());

    assert.equal((await db.get('tasks', 'task-1')).billed_qty, baselineBilled);
    assert.equal(await db.get('transactions', savedRow.id), null);

    const logs = await db.list('delete_logs');
    assert.ok(
      logs.some((l) => l.table_name === 'transactions' && l.row_id === savedRow.id),
      'delete_logs contains the removed transaction id',
    );
  });
});
