// Shared helpers for the server API tests.
// Spawns the real express server on a free port and talks to it over HTTP.
// Read-only with respect to the app source: this file only starts/stops processes.
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(import.meta.url);
// <repo>/tests/server/helpers.js -> <repo>
export const repoRoot = path.resolve(path.dirname(here), '..', '..');
export const serverDir = path.join(repoRoot, 'server');

// Ask the OS for an unused TCP port, then release it so the server can bind it.
export function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

// Start `node index.js` inside <repo>/server with a merged environment.
// `env` values are stringified; `omit` removes inherited vars; `clean` starts
// from an empty environment (still gets the OS essentials node needs).
export function spawnServer({ env = {}, cwd = serverDir, args = ['index.js'], omit = [] } = {}) {
  const merged = { ...process.env, ...env };
  for (const key of omit) delete merged[key];
  // On Windows spawn rejects non-string values; normalise everything.
  const childEnv = {};
  for (const [key, value] of Object.entries(merged)) {
    if (value !== undefined && value !== null) childEnv[key] = String(value);
  }

  const child = spawn(process.execPath, args, {
    cwd,
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const output = { stdout: '', stderr: '' };
  child.stdout?.on('data', (d) => { output.stdout += d.toString(); });
  child.stderr?.on('data', (d) => { output.stderr += d.toString(); });
  // Expose captured output on the child for diagnostics in failing tests.
  child.output = output;
  return child;
}

// Poll GET /api/health until the server answers `{ ok: true }` or we time out.
export async function waitForHealth(base, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${base}/api/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json && json.ok === true) return json;
      }
      lastError = new Error(`health responded ${res.status}`);
    } catch (e) {
      lastError = e;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server did not become healthy in ${timeoutMs}ms: ${lastError?.message}`);
}

// Thin fetch wrapper. Returns { status, json, text, headers }.
// Adds a Bearer token and/or X-Forwarded-For (used to isolate the login rate limiter).
export async function request(base, method, routePath, { token, body, ip } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (ip) headers['X-Forwarded-For'] = ip;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${base}${routePath}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await res.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
  }
  return { status: res.status, json, text, headers: res.headers };
}

// Terminate a child process and wait for it to actually exit.
export function stop(child) {
  if (!child) return Promise.resolve();
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(hardKill);
      resolve();
    };
    child.once('exit', finish);
    try {
      child.kill();
    } catch {
      finish();
      return;
    }
    // Fall back to a hard kill if graceful termination stalls.
    const hardKill = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { /* already gone */ }
      finish();
    }, 5000);
    if (typeof hardKill.unref === 'function') hardKill.unref();
  });
}
