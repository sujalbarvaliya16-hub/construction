// Scenario B-1 of the end-to-end data-flow suite.
//
// Proves data travels through the REAL modules (no in-memory stub):
//   real db.js -> real localStore (localStorage shim)
//   -> derived domain helpers (moneySummary / stockByMaterial / projectProgress)
//   -> report.build() with real lookups
//   -> persisted + reloaded (fresh db.get / db.list reads).
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { moneySummary, projectProgress, stockByMaterial } from '../../src/data/domain.js';
import { getReport } from '../../src/reports/registry.js';
import { installBrowserShim, resetShim } from '../helpers/browser-shim.js';
import { loadLocalDb } from '../helpers/real-stores.js';
import { fixtureData } from '../helpers/fixtures.js';

const SALES_TYPES = ['Sales Invoice', 'Material Sales'];

describe('data flow: transactions -> domain/report -> persisted real localStore', () => {
  let dbmod;
  let db;
  let fx;
  let report;
  let beforeSummary;
  let created;
  let beforeProgress;

  // stockByMaterial takes the raw data object (receipts / usage / materials).
  const stockData = async () => {
    const [material_receipts, material_usage, materials] = await Promise.all([
      db.list('material_receipts'),
      db.list('material_usage'),
      db.list('materials'),
    ]);
    return { material_receipts, material_usage, materials };
  };

  before(async () => {
    installBrowserShim();
    dbmod = await loadLocalDb();
    db = dbmod.db;
    fx = fixtureData();
    await dbmod.importAll(fx);
    report = getReport('company-sales');
    assert.ok(report, 'company-sales report definition exists');
  });

  after(() => {
    resetShim();
  });

  test('1. baseline transactions and money summary come from the real store', async () => {
    const beforeTx = await db.list('transactions');
    beforeSummary = moneySummary(beforeTx);

    assert.equal(beforeTx.length, fx.transactions.length);
    assert.equal(beforeSummary.count, beforeTx.length);

    const expectedSales = fx.transactions
      .filter((t) => SALES_TYPES.includes(t.type))
      .reduce((a, t) => a + (Number(t.amount) || 0), 0);
    assert.ok(expectedSales > 0, 'fixture has sales to begin with');
    assert.equal(beforeSummary.sales, expectedSales);
  });

  test('2. createRow writes a Sales Invoice through the real localStore', async () => {
    created = await dbmod.createRow('transactions', {
      txn_no: 'INV-T1',
      type: 'Sales Invoice',
      category: 'Sales',
      date: '2026-06-01',
      project_id: 'project-1',
      party_id: 'party-client',
      amount: 2000,
      subtotal: 2000,
    });

    assert.ok(created.id, 'the real store assigned an id');
    assert.equal(created.project_id, 'project-1');
    assert.equal(created.txn_no, 'INV-T1');
  });

  test('3. loadTables rebuilds id lookups from the persisted rows', async () => {
    const names = [...new Set([...report.tables, 'projects'])];
    const data = await dbmod.loadTables(names);

    assert.ok(data.transactionsById[created.id], 'created invoice is present in the transactions lookup');
    const projectName = fx.projects.find((p) => p.id === 'project-1').name;
    assert.equal(data.projectsById['project-1'].name, projectName);
  });

  test('4. moneySummary reflects the new invoice (count +1, sales +2000)', async () => {
    const after = moneySummary(await db.list('transactions'));

    assert.equal(after.count, beforeSummary.count + 1);
    assert.equal(after.sales, beforeSummary.sales + 2000);
  });

  test('5. a fresh db.list read still contains the created row (persisted, not in-memory)', async () => {
    const rows = await db.list('transactions');
    const row = rows.find((t) => t.id === created.id);

    assert.ok(row, 'row survives a fresh read of the store');
    assert.equal(row.amount, 2000);
    assert.notStrictEqual(row, created, 'list returns a freshly deserialised copy');
  });

  test('6. stockByMaterial moves by a new material_usage row (+used, -stock)', async () => {
    const cementBefore = stockByMaterial(await stockData()).find((m) => m.id === 'mat-cement');
    assert.ok(cementBefore, 'cement material is present');

    await dbmod.createRow('material_usage', {
      project_id: 'project-1',
      material_id: 'mat-cement',
      date: '2026-06-02',
      qty: 5,
    });

    const cementAfter = stockByMaterial(await stockData()).find((m) => m.id === 'mat-cement');
    assert.equal(cementAfter.used, cementBefore.used + 5);
    assert.equal(cementAfter.stock, cementBefore.stock - 5);
  });

  test('7. projectProgress is recomputed from persisted tasks including the new one', async () => {
    beforeProgress = projectProgress(await db.list('tasks'), 'project-1');

    const newTask = await dbmod.createRow('tasks', {
      project_id: 'project-1',
      name: 'Check',
      unit: 'cum',
      boq_qty: 10,
      rate: 100,
      done_qty: 5,
      status: 'In Progress',
      budget_labour: 0,
      budget_material: 0,
      actual_labour: 0,
      actual_material: 0,
      start_date: '2026-06-01',
      end_date: null,
      actual_end_date: null,
    });

    const tasksAfter = await db.list('tasks');
    const progressAfter = projectProgress(tasksAfter, 'project-1');

    assert.ok(Number.isFinite(progressAfter));
    // Weighted by value: project-1 is already ~97.6% complete (task-2 is 100%),
    // so the plan's 5/10 task actually pulls the average DOWN slightly. Assert
    // the real behaviour (a change) plus an exact recomputation from storage.
    assert.notEqual(progressAfter, beforeProgress);
    const list = tasksAfter.filter((t) => t.project_id === 'project-1');
    const total = list.reduce((a, t) => a + t.boq_qty * t.rate, 0);
    const done = list.reduce((a, t) => a + Math.min(t.done_qty, t.boq_qty) * t.rate, 0);
    assert.ok(Math.abs(progressAfter - (done / total) * 100) < 1e-9);

    // Completing that same task (done_qty 5 -> 10) raises the weighted progress
    // above the baseline, proving the new task is genuinely part of the calc.
    await dbmod.updateRow('tasks', newTask.id, { done_qty: 10 });
    const progressFull = projectProgress(await db.list('tasks'), 'project-1');
    assert.ok(progressFull > beforeProgress, 'a fully done task lifts the weighted progress');
    assert.ok(Number.isFinite(progressFull));
  });

  test('8. company-sales report build resolves the real project and party names', async () => {
    const rows = report.build(await dbmod.loadTables(report.tables));
    const row = rows.find((r) => r.txn_no === 'INV-T1');

    assert.ok(row, 'new invoice appears in the company-sales rows');
    assert.equal(row.amount, 2000);

    const projectName = fx.projects.find((p) => p.id === 'project-1').name;
    const partyName = fx.parties.find((p) => p.id === 'party-client').name;
    assert.equal(row.project, projectName);
    assert.equal(row.party, partyName);
  });

  test('9. updateRow persists an amount change into db.get and the rebuilt report', async () => {
    await dbmod.updateRow('transactions', created.id, { amount: 2500 });

    const fresh = await db.get('transactions', created.id);
    assert.ok(fresh);
    assert.equal(fresh.amount, 2500);

    const row = report.build(await dbmod.loadTables(report.tables)).find((r) => r.txn_no === 'INV-T1');
    assert.ok(row);
    assert.equal(row.amount, 2500);

    assert.equal(moneySummary(await db.list('transactions')).sales, beforeSummary.sales + 2500);
  });

  test('10. deleteRow logs to delete_logs and restoreDeleted puts the same row back', async () => {
    await dbmod.deleteRow('transactions', created.id);
    assert.equal(await db.get('transactions', created.id), null);

    const log = (await db.list('delete_logs')).find(
      (l) => l.table_name === 'transactions' && l.row_id === created.id,
    );
    assert.ok(log, 'delete_logs captured the removed transaction');
    assert.equal(log.data.id, created.id);

    await dbmod.restoreDeleted(log);
    const restored = await db.get('transactions', created.id);
    assert.ok(restored, 'restoreDeleted re-inserted the row with the same id');
    assert.equal(restored.amount, 2500);

    const logsAfter = await db.list('delete_logs');
    assert.ok(!logsAfter.some((l) => l.id === log.id), 'the consumed log row was removed');
  });

  test('11. exportAll/importAll round-trips the whole database exactly', async () => {
    const snap = await dbmod.exportAll();

    await dbmod.importAll({});
    assert.equal((await db.list('transactions')).length, 0, 'importAll({}) empties every table');

    await dbmod.importAll(snap);
    assert.deepEqual(await dbmod.exportAll(), snap);
  });
});
