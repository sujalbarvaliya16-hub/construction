// Scenario 3 of the end-to-end data-flow suite.
//
// Proves data travels through the REAL stack, not the in-memory stub:
//   src/data/db.js -> cachedStore(apiStore) -> real express server (memory store).
//
// Node has no IndexedDB, so cachedStore falls back to its in-memory cache/outbox
// (an expected, benign console.warn). Everything else is the real implementation:
// online writes flush in the background, offline writes queue, sync drains the
// outbox, and a 5xx puts the outbox into the recoverable `error` state.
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
import { installBrowserShim, setOnline, resetShim } from '../helpers/browser-shim.js';
import { loadApiDb, loadApiStore, waitFor } from '../helpers/real-stores.js';

const expressDir = path.join(repoRoot, 'server', 'node_modules', 'express');
const skipReason = fs.existsSync(expressDir)
  ? false
  : 'server/node_modules missing — run npm --prefix server install';

// Keep the real server/.env (production secrets + live DATABASE_URL) out of tests.
const NO_DOTENV = path.join(serverDir, '.env.__absent_dataflow_cache__');

describe('data flow: real cachedStore -> apiStore -> express server', { skip: skipReason }, () => {
  let base;
  let child;
  let dbModule;
  let db;
  let apiModule;

  const serverTransactions = async () => {
    const raw = await request(base, 'GET', '/api/t/transactions', { token: apiModule.getToken() });
    assert.equal(raw.status, 200, 'raw server GET should succeed');
    return raw.json;
  };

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

    // VITE_DATA_SOURCE='api' makes the real db.js wrap the real apiStore in cachedStore.
    dbModule = await loadApiDb(base);
    db = dbModule.db;
    // Same apiStore module instance that cachedStore uses as its `remote`.
    apiModule = await loadApiStore(base);
    await apiModule.login('admin-test-secret');
  });

  after(async () => {
    // Drain the outbox first so no retry timer/server work keeps the process alive.
    try {
      if (db) {
        setOnline(true);
        await waitFor(
          async () => {
            await db.sync();
            return db.status().pending === 0;
          },
          { timeout: 10000, label: 'outbox drain at teardown' },
        );
      }
    } catch {
      // Best effort: still stop the server.
    }
    await stop(child);
    resetShim();
  });

  test('db is the real cached api store', () => {
    assert.equal(db.name, 'api');
    assert.equal(db.cached, true);
    assert.equal(typeof db.sync, 'function');
    assert.equal(typeof db.status, 'function');
    assert.equal(typeof db.insert, 'function');
  });

  test('warm read comes from the server and starts saved', async () => {
    const rows = await db.list('transactions');
    assert.ok(Array.isArray(rows));

    const st = db.status();
    assert.equal(st.pending, 0);
    assert.equal(st.state, 'saved');
    assert.equal(st.error, null);
    console.log(`[dataflow] cache warm list=${rows.length} status=${JSON.stringify(st)}`);
  });

  test('online insert shows locally then reaches the server', async () => {
    setOnline(true);
    const online = await db.insert('transactions', { note: 'online-1', amount: 11 });
    assert.ok(online.id, 'insert returns a generated id');

    const local = await db.list('transactions');
    assert.ok(local.some((r) => r.id === online.id && r.note === 'online-1'));

    await waitFor(() => db.status().pending === 0, { label: 'online insert flushed' });
    assert.equal(db.status().state, 'saved');

    const raw = await serverTransactions();
    const row = raw.find((r) => r.note === 'online-1');
    assert.ok(row, 'server received online-1');
    assert.equal(row.amount, 11);
    console.log(`[dataflow] cache online insert -> server rows=${raw.length} note=online-1 amount=11`);
  });

  test('offline insert stays pending locally and not on the server', async () => {
    setOnline(false);
    const off = await db.insert('transactions', { note: 'offline-1', amount: 22 });
    assert.ok(off.id);

    const st = db.status();
    assert.equal(st.pending, 1);
    assert.equal(st.state, 'offline');

    const local = await db.list('transactions');
    assert.ok(local.some((r) => r.id === off.id && r.note === 'offline-1'));

    const raw = await serverTransactions();
    assert.equal(raw.some((r) => r.note === 'offline-1'), false, 'offline row not on server yet');
    console.log(`[dataflow] cache offline insert -> status=${JSON.stringify(st)}; server has no offline-1`);
  });

  test('sync flushes the outbox: saving -> saved, server sees both rows', async () => {
    setOnline(true);

    // sync() = flush(); the synchronous part sets state 'saving' before the
    // first await inside the flush loop, so this check is deterministic.
    const p = db.sync();
    const during = db.status();
    assert.ok(during.pending >= 1, 'outbox still has the offline change while flushing');
    assert.equal(during.state, 'saving');

    await p;
    await waitFor(() => db.status().pending === 0, { label: 'outbox flushed after sync' });
    assert.equal(db.status().state, 'saved');

    const raw = await serverTransactions();
    assert.ok(raw.some((r) => r.note === 'online-1'), 'server has online-1');
    assert.ok(raw.some((r) => r.note === 'offline-1' && r.amount === 22), 'server has offline-1');
    console.log(`[dataflow] cache sync -> saving->saved; server rows=${raw.length} has online-1 + offline-1`);
  });

  test('a 5xx puts the outbox in error, then a later sync recovers and clears the retry timer', async () => {
    // cachedStore's `remote` is the very same apiStore object, so patching its
    // insert once is enough to force the flush into the retryable error path.
    const apiStoreObj = apiModule.apiStore;
    const originalInsert = apiStoreObj.insert;
    assert.equal(typeof originalInsert, 'function');

    let patchedCalls = 0;
    apiStoreObj.insert = async () => {
      patchedCalls += 1;
      throw Object.assign(new Error('boom'), { status: 500 });
    };

    try {
      setOnline(true);
      const row = await db.insert('transactions', { note: 'retry-1', amount: 33 });
      assert.ok(row.id);

      await waitFor(() => db.status().state === 'error', { label: 'outbox enters error state' });
      const errored = db.status();
      assert.equal(errored.state, 'error');
      assert.ok(errored.pending >= 1);
      assert.ok(errored.error, 'an error message is surfaced');
      console.log(`[dataflow] cache 5xx -> status=${JSON.stringify(errored)} patchedCalls=${patchedCalls}`);
    } finally {
      apiStoreObj.insert = originalInsert;
    }

    assert.ok(patchedCalls >= 1, 'the patched insert was actually used');

    // Successful sync drains the outbox AND clearTimeout()s the internal retry
    // timer, so the test process can exit cleanly.
    setOnline(true);
    await waitFor(
      async () => {
        await db.sync();
        return db.status().pending === 0;
      },
      { timeout: 10000, label: 'outbox recovers after error' },
    );

    const final = db.status();
    assert.equal(final.pending, 0);
    assert.equal(final.error, null);
    assert.equal(final.state, 'saved');

    const raw = await serverTransactions();
    const row = raw.find((r) => r.note === 'retry-1');
    assert.ok(row, 'server received retry-1 after recovery');
    assert.equal(row.amount, 33);
    console.log(`[dataflow] cache recovered -> status=${JSON.stringify(final)}; server has retry-1 amount=33`);
  });
});
