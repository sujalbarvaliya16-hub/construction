// Scenario 1 of the end-to-end data-flow suite.
//
// This loads the REAL src/data/db.js over the REAL localStore, backed by a
// Map-based localStorage shim. It proves data actually travels:
//   seed -> real store -> db facade -> reload
// and that relationships in the generated demo data resolve.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import { TABLES } from '../../src/data/tables.js';
import { installBrowserShim, resetShim, readLocalStorageKeys } from '../helpers/browser-shim.js';
import { loadLocalDb } from '../helpers/real-stores.js';

describe('data flow: real db.js over the real localStore', () => {
  let dbModule;
  let db;

  before(async () => {
    installBrowserShim();
    dbModule = await loadLocalDb();
    db = dbModule.db;
  });

  after(() => {
    resetShim();
  });

  test('db is the real local store, not the in-memory stub', () => {
    assert.equal(db.name, 'local');
    assert.equal(typeof db.list, 'function');
    assert.equal(typeof db.replaceAll, 'function');
  });

  test('ensureData loads the clean starter set once and is idempotent', async () => {
    await dbModule.ensureData();

    assert.equal((await db.list('company')).length, 1);
    assert.equal((await db.list('users')).length, 1);
    assert.equal((await db.list('cost_codes')).length, 15);
    const banks = await db.list('bank_accounts');
    assert.equal(banks.length, 1);
    assert.equal(banks[0].type, 'Cash');
    assert.equal((await db.list('projects')).length, 0);

    // Running it again on a non-empty database must change nothing.
    await dbModule.ensureData();
    assert.equal((await db.list('company')).length, 1);
    assert.equal((await db.list('users')).length, 1);
    assert.equal((await db.list('cost_codes')).length, 15);
    assert.equal((await db.list('bank_accounts')).length, 1);
    assert.equal((await db.list('projects')).length, 0);
  });

  test('resetDemoData writes the full demo seed with the expected counts', async () => {
    await dbModule.resetDemoData();

    const projects = await db.list('projects');
    const parties = await db.list('parties');
    const users = await db.list('users');
    const materials = await db.list('materials');
    const tasks = await db.list('tasks');
    const costCodes = await db.list('cost_codes');
    const transactions = await db.list('transactions');

    assert.equal(projects.length, 6, 'projects');
    assert.equal(parties.length, 29, 'parties');
    assert.equal(users.length, 4, 'users');
    assert.equal(materials.length, 14, 'materials');
    assert.equal(tasks.length, 72, 'tasks');
    assert.equal(costCodes.length, 15, 'cost_codes');
    assert.ok(transactions.length > 0, 'transactions should be generated');

    // Surfaced so a normal test run prints the real observed counts.
    console.log(
      `[dataflow] projects=${projects.length} parties=${parties.length} users=${users.length} ` +
      `materials=${materials.length} tasks=${tasks.length} cost_codes=${costCodes.length} ` +
      `transactions=${transactions.length}`,
    );
  });

  test('demo-data relationships resolve (client -> party, task -> project)', async () => {
    const parties = await db.list('parties');
    const projects = await db.list('projects');
    const tasks = await db.list('tasks');

    const partyById = new Map(parties.map((p) => [p.id, p]));
    const projectIds = new Set(projects.map((p) => p.id));

    for (const project of projects) {
      const client = partyById.get(project.client_id);
      assert.ok(client, `project ${project.id} has a resolvable client_id`);
      assert.equal(client.type, 'Client', `project ${project.id} client is a Client`);
    }

    for (const task of tasks) {
      assert.ok(projectIds.has(task.project_id), `task ${task.id} points at a real project`);
    }
  });

  test('localStorage carries one bl.db.* key per table', async () => {
    const keys = readLocalStorageKeys('bl.db.');
    assert.equal(keys.length, TABLES.length, 'one localStorage key per table');

    const storedProjects = JSON.parse(globalThis.localStorage.getItem('bl.db.projects'));
    assert.equal(storedProjects.length, 6);
  });

  test('a fresh module load sees the persisted data via a genuinely new store object', async () => {
    const fresh = await loadLocalDb({ reload: true });

    assert.notStrictEqual(fresh.db, db, 'reload must produce a fresh store instance');
    assert.equal((await fresh.db.list('projects')).length, 6);
    assert.equal((await fresh.db.list('tasks')).length, 72);
  });
});
