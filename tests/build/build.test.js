// Production build gate: this is the only test that compiles every .jsx page and
// component, which Node cannot import directly. It runs the real Vite build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '../..');
const DIST = path.join(ROOT, 'dist');
const VITE_BIN = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');

test('vite build succeeds and emits index.html + assets', { timeout: 180_000 }, () => {
  assert.ok(existsSync(VITE_BIN), `Vite CLI not found at ${VITE_BIN}`);

  const result = spawnSync(process.execPath, [VITE_BIN, 'build'], {
    cwd: ROOT,
    timeout: 180_000,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });

  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(
    result.status,
    0,
    `vite build failed\n--- STDOUT ---\n${result.stdout}\n--- STDERR ---\n${result.stderr}`
  );

  const indexHtml = path.join(DIST, 'index.html');
  assert.ok(existsSync(indexHtml), 'dist/index.html should exist after build');

  const html = readFileSync(indexHtml, 'utf8');
  assert.ok(html.includes('id="root"'), 'dist/index.html must keep the #root mount');
  assert.ok(/assets\//.test(html), 'dist/index.html must reference a built bundle under assets/');

  const assets = path.join(DIST, 'assets');
  assert.ok(existsSync(assets), 'dist/assets should exist after build');
  assert.ok(readdirSync(assets).length > 0, 'dist/assets must contain the compiled bundle');
});

test('dist/ is git-ignored', () => {
  const gitignore = readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  const lines = gitignore.split(/\r?\n/).map((l) => l.trim());
  assert.ok(lines.includes('dist') || lines.includes('dist/'), '.gitignore must ignore dist/');
});
