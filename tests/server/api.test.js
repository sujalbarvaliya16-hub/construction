// End-to-end API tests for the real express server in <repo>/server.
// Each server child runs with its own in-memory store (DATABASE_URL empty) and
// with dotenv redirected away from the real server/.env, so nothing external is touched.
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
} from './helpers.js';

const expressDir = path.join(repoRoot, 'server', 'node_modules', 'express');
const skipReason = fs.existsSync(expressDir)
  ? false
  : 'server/node_modules missing — run npm --prefix server install';

// Point dotenv at a file that does not exist so the real server/.env (which holds
// production secrets and a live DATABASE_URL) is never loaded during tests.
const NO_DOTENV = path.join(serverDir, '.env.__absent_for_tests__');

describe('server API', { skip: skipReason }, () => {
  let base;
  let child;
  let adminToken;
  let staffToken;
  let generatedId;
  const clientId = 'client-abc';

  // Every login uses a distinct X-Forwarded-For so the 10-try rate limiter never
  // bleeds state between tests.
  let ipSeq = 0;
  const freshIp = () => `10.20.0.${++ipSeq}`;

  const login = (password, ip) =>
    request(base, 'POST', '/api/login', { body: { password }, ip });

  before(async () => {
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

    const res = await login('admin-test-secret', freshIp());
    assert.equal(res.status, 200, `initial admin login failed: ${child.output.stderr}`);
    adminToken = res.json.token;
  });

  after(async () => {
    await stop(child);
  });

  // ---------------- health & shape ----------------
  test('GET / returns the app identity', async () => {
    const res = await request(base, 'GET', '/');
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.match(String(res.json.app), /Shriji Construction/i);
  });

  test('GET /api/health reports the memory store', async () => {
    const res = await request(base, 'GET', '/api/health');
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { ok: true, store: 'memory' });
  });

  test('GET /api/t/empty requires auth and reports empty', async () => {
    const anon = await request(base, 'GET', '/api/t/empty');
    assert.equal(anon.status, 401);

    const res = await request(base, 'GET', '/api/t/empty', { token: adminToken });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { empty: true });
  });

  // ---------------- auth ----------------
  test('wrong password returns 401', async () => {
    const res = await login('not-the-password', freshIp());
    assert.equal(res.status, 401);
    assert.match(String(res.json.error), /wrong password/i);
  });

  test('correct admin password returns an admin token', async () => {
    const res = await login('admin-test-secret', freshIp());
    assert.equal(res.status, 200);
    assert.equal(res.json.role, 'admin');
    assert.equal(typeof res.json.token, 'string');
    assert.ok(res.json.token.length > 0);
  });

  test('tampered token is rejected with 401', async () => {
    const last = adminToken.slice(-1);
    const tampered = adminToken.slice(0, -1) + (last === 'A' ? 'B' : 'A');
    const res = await request(base, 'GET', '/api/t/transactions', { token: tampered });
    assert.equal(res.status, 401);
  });

  test('missing token is rejected with 401', async () => {
    const res = await request(base, 'GET', '/api/t/transactions');
    assert.equal(res.status, 401);
  });

  // ---------------- CRUD ----------------
  test('POST without an id generates a server id', async () => {
    const res = await request(base, 'POST', '/api/t/transactions', {
      token: adminToken,
      body: { amount: 10, note: 'auto' },
    });
    assert.equal(res.status, 201);
    assert.equal(typeof res.json.id, 'string');
    assert.ok(res.json.id.length > 0);
    assert.equal(res.json.amount, 10);
    generatedId = res.json.id;
  });

  test('POST keeps a client-supplied id, stringified', async () => {
    const str = await request(base, 'POST', '/api/t/transactions', {
      token: adminToken,
      body: { id: clientId, amount: 1 },
    });
    assert.equal(str.status, 201);
    assert.equal(str.json.id, clientId);

    const num = await request(base, 'POST', '/api/t/transactions', {
      token: adminToken,
      body: { id: 12345, amount: 2 },
    });
    assert.equal(num.status, 201);
    assert.equal(num.json.id, '12345');
  });

  test('GET list returns the posted rows', async () => {
    const res = await request(base, 'GET', '/api/t/transactions', { token: adminToken });
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.json));
    const ids = res.json.map((r) => r.id);
    assert.ok(ids.includes(generatedId));
    assert.ok(ids.includes(clientId));
    assert.ok(ids.includes('12345'));
  });

  test('GET by id returns the row', async () => {
    const res = await request(base, 'GET', `/api/t/transactions/${clientId}`, { token: adminToken });
    assert.equal(res.status, 200);
    assert.equal(res.json.id, clientId);
    assert.equal(res.json.amount, 1);
  });

  test('GET a missing id returns null with 200', async () => {
    const res = await request(base, 'GET', '/api/t/transactions/does-not-exist', { token: adminToken });
    assert.equal(res.status, 200);
    assert.equal(res.json, null);
  });

  test('PATCH merges fields and keeps the id stable', async () => {
    const res = await request(base, 'PATCH', `/api/t/transactions/${clientId}`, {
      token: adminToken,
      body: { id: 'should-be-ignored', amount: 99, note: 'patched' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.id, clientId);
    assert.equal(res.json.amount, 99);
    assert.equal(res.json.note, 'patched');
  });

  test('PATCH a missing id returns 404', async () => {
    const res = await request(base, 'PATCH', '/api/t/transactions/nope', {
      token: adminToken,
      body: { amount: 1 },
    });
    assert.equal(res.status, 404);
    assert.match(String(res.json.error), /not found/i);
  });

  test('DELETE removes the row (204) and a follow-up GET is null', async () => {
    const del = await request(base, 'DELETE', `/api/t/transactions/${clientId}`, { token: adminToken });
    assert.equal(del.status, 204);
    assert.equal(del.json, null);

    const get = await request(base, 'GET', `/api/t/transactions/${clientId}`, { token: adminToken });
    assert.equal(get.status, 200);
    assert.equal(get.json, null);
  });

  // ---------------- full-table replace ----------------
  test('PUT replaces a table from an array and reports the count', async () => {
    const res = await request(base, 'PUT', '/api/t/transactions', {
      token: adminToken,
      body: [{ id: 'r1', v: 1 }, { v: 2 }],
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { count: 2 });

    const list = await request(base, 'GET', '/api/t/transactions', { token: adminToken });
    assert.equal(list.status, 200);
    assert.equal(list.json.length, 2);
    assert.equal(list.json[0].id, 'r1');
    assert.equal(list.json[0].v, 1);
    assert.equal(typeof list.json[1].id, 'string');
    assert.equal(list.json[1].v, 2);
  });

  test('PUT rejects a non-array body with 400', async () => {
    const res = await request(base, 'PUT', '/api/t/transactions', {
      token: adminToken,
      body: { not: 'an array' },
    });
    assert.equal(res.status, 400);
    assert.match(String(res.json.error), /array/i);
  });

  test('PUT to an unknown table returns 404', async () => {
    const res = await request(base, 'PUT', '/api/t/not_a_table', {
      token: adminToken,
      body: [],
    });
    assert.equal(res.status, 404);
    assert.match(String(res.json.error), /unknown table/i);
  });

  // ---------------- passwords & staff role ----------------
  test('GET /_passwords flags no stored passwords initially', async () => {
    const res = await request(base, 'GET', '/api/t/_passwords', { token: adminToken });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { admin: false, staff: false });
  });

  test('staff password shorter than 6 chars is rejected with 400', async () => {
    const res = await request(base, 'PUT', '/api/t/_password/staff', {
      token: adminToken,
      body: { password: 'abc' },
    });
    assert.equal(res.status, 400);
  });

  test('staff password equal to the admin password is rejected with 400', async () => {
    const res = await request(base, 'PUT', '/api/t/_password/staff', {
      token: adminToken,
      body: { password: 'admin-test-secret' },
    });
    assert.equal(res.status, 400);
  });

  test('valid staff password is accepted with { set: true }', async () => {
    const res = await request(base, 'PUT', '/api/t/_password/staff', {
      token: adminToken,
      body: { password: 'staff-test-secret' },
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { set: true });
  });

  test('staff login returns the staff role', async () => {
    const res = await login('staff-test-secret', freshIp());
    assert.equal(res.status, 200);
    assert.equal(res.json.role, 'staff');
    assert.equal(typeof res.json.token, 'string');
    staffToken = res.json.token;
  });

  test('staff may GET table data', async () => {
    const res = await request(base, 'GET', '/api/t/transactions', { token: staffToken });
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.json));
  });

  test('staff PUT (replace table) is forbidden with 403', async () => {
    const res = await request(base, 'PUT', '/api/t/transactions', {
      token: staffToken,
      body: [],
    });
    assert.equal(res.status, 403);
  });

  test('staff PATCH to the company table is forbidden with 403', async () => {
    const res = await request(base, 'PATCH', '/api/t/company/whatever', {
      token: staffToken,
      body: { name: 'x' },
    });
    assert.equal(res.status, 403);
  });

  test('staff POST to a non-company table is allowed with 201', async () => {
    const res = await request(base, 'POST', '/api/t/tasks', {
      token: staffToken,
      body: { name: 'staff task' },
    });
    assert.equal(res.status, 201);
    assert.equal(typeof res.json.id, 'string');
    assert.equal(res.json.name, 'staff task');
  });

  test('clearing the staff password switches it off with { set: false }', async () => {
    const res = await request(base, 'PUT', '/api/t/_password/staff', {
      token: adminToken,
      body: { password: '' },
    });
    assert.equal(res.status, 200);
    assert.deepEqual(res.json, { set: false });
  });

  test('an unknown role returns 404', async () => {
    const res = await request(base, 'PUT', '/api/t/_password/manager', {
      token: adminToken,
      body: { password: 'whatever-123' },
    });
    assert.equal(res.status, 404);
    assert.match(String(res.json.error), /unknown role/i);
  });

  // ---------------- rate limiting ----------------
  test('rate limiter blocks the 11th wrong try per IP, other IPs stay open', async () => {
    const blockedIp = '10.99.0.1';
    for (let i = 1; i <= 10; i++) {
      const res = await login('definitely-wrong', blockedIp);
      assert.equal(res.status, 401, `attempt ${i} should be 401`);
    }
    const eleventh = await login('definitely-wrong', blockedIp);
    assert.equal(eleventh.status, 429);
    assert.match(String(eleventh.json.error), /too many/i);

    // A different IP is unaffected and can still log in correctly.
    const other = await login('admin-test-secret', '10.99.0.2');
    assert.equal(other.status, 200);
    assert.equal(other.json.role, 'admin');
  });

  // ---------------- env guard ----------------
  test('server exits non-zero when APP_PASSWORD and AUTH_SECRET are missing', async () => {
    const port = await freePort();
    const bad = spawnServer({
      env: {
        PORT: String(port),
        DATABASE_URL: '',
        DOTENV_CONFIG_PATH: NO_DOTENV,
      },
      omit: ['APP_PASSWORD', 'AUTH_SECRET'],
    });

    const result = await new Promise((resolve) => {
      const timer = setTimeout(() => resolve({ timedOut: true }), 10000);
      bad.once('exit', (code, signal) => {
        clearTimeout(timer);
        resolve({ code, signal });
      });
    });

    if (result.timedOut) {
      await stop(bad);
      assert.fail(`server did not exit without credentials\nstderr: ${bad.output.stderr}`);
    }
    assert.notEqual(result.code, 0, `expected a non-zero exit code, got ${result.code}`);
  });
});
