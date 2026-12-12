// Scenario 2 of the end-to-end data-flow suite.
//
// Proves data actually travels through the REAL src/data/storage/apiStore.js and
// the REAL express server in <repo>/server (memory store, no external network):
//   login -> token -> insert -> update -> replaceAll -> remove -> 401 logout.
//
// The server child runs on a free localhost port with DATABASE_URL empty and
// dotenv pointed at a file that does not exist, so server/.env is never loaded.
import fs from 'node:fs';
import path from 'node:path';
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';

import {
  repoRoot,
  serverDir,
  freePort,
  spawnServer,
  waitForHealth,
  request,
  stop,
} from '../server/helpers.js';
import { installBrowserShim, resetShim } from '../helpers/browser-shim.js';
import { loadApiStore } from '../helpers/real-stores.js';

const expressDir = path.join(repoRoot, 'server', 'node_modules', 'express');
const skipReason = fs.existsSync(expressDir)
  ? false
  : 'server/node_modules missing — run npm --prefix server install';

// Keep the real server/.env (production secrets + live DATABASE_URL) out of tests.
const NO_DOTENV = path.join(serverDir, '.env.__absent_dataflow_api__');

describe('data flow: real apiStore <-> real express server', { skip: skipReason }, () => {
  let base;
  let child;
  let apiModule;
  let api;
  let token;

  before(async () => {
    installBrowserShim({ onLine: true });
    const port = await freePort();
    base = `http://127.0.0.1:${port}`;
    child = spawnServer({
      env: {
        PORT: String(port),
        APP_PASSWORD: 'admin-test-secret',
        AUTH_SECRET: 'auth-test-secret',
        DATABASE_URL: '',
        CORS_ORIGIN: '*',
        TOKEN_DAYS: '30',
        DOTENV_CONFIG_PATH: NO_DOTENV,
      },
    });
    await waitForHealth(base, 20000);

    // Env is set inside loadApiStore before the module is imported, so the
    // real apiStore reads the test server's URL as its BASE.
    apiModule = await loadApiStore(base);
    api = apiModule.apiStore;
  });

  after(async () => {
    await stop(child);
    resetShim();
  });

  test('apiStore is the real backend store, not the in-memory stub', () => {
    assert.equal(api.name, 'api');
    assert.equal(typeof api.list, 'function');
    assert.equal(typeof api.insert, 'function');
    assert.equal(typeof api.replaceAll, 'function');
  });

  test('login stores a real server token and admin role', async () => {
    const ok = await apiModule.login('admin-test-secret');
    assert.equal(ok, true);

    token = apiModule.getToken();
    assert.ok(token, 'bl.token should be set');
    assert.equal(globalThis.localStorage.getItem('bl.token'), token);
    assert.equal(globalThis.localStorage.getItem('bl.role'), 'admin');
    assert.equal(apiModule.getRole(), 'admin');
  });

  test('a fresh server is empty and insert reaches it', async () => {
    assert.equal(await api.isEmpty(), true, 'fresh memory server should be empty');

    const created = await api.insert('transactions', { id: 'api-row-1', note: 'a', amount: 10 });
    assert.equal(created.id, 'api-row-1');

    const list = await api.list('transactions');
    assert.ok(list.some((r) => r.id === 'api-row-1'), 'apiStore list includes the row');

    const raw = await request(base, 'GET', '/api/t/transactions', { token });
    assert.equal(raw.status, 200);
    const row = raw.json.find((r) => r.id === 'api-row-1');
    assert.ok(row, 'raw server GET includes the row');
    assert.equal(row.amount, 10);
    console.log(`[dataflow] api insert -> server rows=${raw.json.length} amount=${row.amount}`);
  });

  test('update merges fields on the server', async () => {
    const updated = await api.update('transactions', 'api-row-1', { amount: 99 });
    assert.equal(updated.id, 'api-row-1');
    assert.equal(updated.amount, 99);

    const list = await api.list('transactions');
    assert.equal(list.find((r) => r.id === 'api-row-1')?.amount, 99);

    const raw = await request(base, 'GET', '/api/t/transactions', { token });
    assert.equal(raw.json.find((r) => r.id === 'api-row-1')?.amount, 99);
    console.log('[dataflow] api update -> amount 99 seen by list and raw GET');
  });

  test('replaceAll writes the whole table; isEmpty tracks projects/company only', async () => {
    const result = await api.replaceAll('transactions', [
      { id: 'api-r1', v: 1 },
      { id: 'api-r2', v: 2 },
    ]);
    assert.deepEqual(result, { count: 2 });

    const list = await api.list('transactions');
    assert.equal(list.length, 2);
    assert.deepEqual(new Set(list.map((r) => r.id)), new Set(['api-r1', 'api-r2']));

    const raw = await request(base, 'GET', '/api/t/transactions', { token });
    assert.equal(raw.status, 200);
    assert.equal(raw.json.length, 2);

    // REAL server behaviour: GET /api/t/empty counts only `projects` + `company`,
    // so replacing just the transactions table still reports the DB as empty.
    assert.equal(await api.isEmpty(), true, 'server /empty only inspects projects + company');
    await api.insert('projects', { id: 'api-proj-1', name: 'Probe project' });
    assert.equal(await api.isEmpty(), false, 'a project makes the real /empty report non-empty');
    console.log(`[dataflow] api replaceAll -> raw rows=${raw.json.length}; isEmpty flips only after a project`);
  });

  test('remove deletes the row on the server', async () => {
    await api.remove('transactions', 'api-r1');

    const list = await api.list('transactions');
    assert.equal(list.length, 1);
    assert.ok(!list.some((r) => r.id === 'api-r1'));

    const raw = await request(base, 'GET', '/api/t/transactions', { token });
    assert.equal(raw.json.length, 1);
    assert.ok(!raw.json.some((r) => r.id === 'api-r1'));
    console.log(`[dataflow] api remove -> raw rows=${raw.json.length}`);
  });

  test('a 401 clears the token + role and fires bl:logout', async () => {
    assert.ok(token, 'a real token must exist to corrupt');

    let fired = false;
    const onLogout = () => { fired = true; };
    globalThis.window.addEventListener('bl:logout', onLogout, { once: true });

    // Corrupt the stored token instead of making repeated bad logins (rate limiter).
    globalThis.localStorage.setItem('bl.token', 'corrupted-token');

    await assert.rejects(
      () => api.list('transactions'),
      (e) => e && e.status === 401,
      'list with a corrupted token rejects with status 401',
    );

    assert.equal(globalThis.localStorage.getItem('bl.token'), null, 'token cleared');
    assert.equal(globalThis.localStorage.getItem('bl.role'), null, 'role cleared');
    assert.equal(fired, true, 'bl:logout event fired');
    console.log('[dataflow] api 401 -> token/role cleared, bl:logout fired');

    globalThis.window.removeEventListener('bl:logout', onLogout);
  });
});
