// Static-source checks for routing + access control.
//
// src/data/access.js imports ./storage/apiStore.js, which reads import.meta.env and
// localStorage, so it cannot be imported under Node. Every assertion here parses the
// source text instead, which is exactly what this gate is meant to protect.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '../../src');
const read = (rel) => readFileSync(path.join(SRC, rel), 'utf8');

const appSrc = read('App.jsx');
const accessSrc = read('data/access.js');

// All <Route path="..."> declarations in App.jsx.
const routePaths = [...appSrc.matchAll(/<Route\s+[^>]*\bpath="([^"]+)"/g)].map((m) => m[1]);

// All MODULES[].path values in access.js (the only `path: '...'` entries in the file).
const modulePaths = [...accessSrc.matchAll(/\bpath:\s*'([^']+)'/g)].map((m) => m[1]);

test('App.jsx declares exactly the expected route path set', () => {
  const expected = [
    '/',
    '/dashboard',
    '/projects',
    '/projects/:id',
    '/finance',
    '/materials',
    '/team',
    '/library',
    '/settings',
    '/delete-logs',
    '/reports',
    '/reports/:id',
    '*',
  ];
  // Same set (order-independent) and no duplicates / no unexpected routes.
  assert.deepEqual([...new Set(routePaths)].sort(), [...expected].sort());
  assert.equal(routePaths.length, expected.length, 'unexpected duplicate Route declaration');
});

test('every page/component imported by App.jsx resolves to a real file', () => {
  const specs = [...appSrc.matchAll(/from\s+['"](\.\/(?:pages|components)\/[^'"]+\.jsx)['"]/g)].map((m) => m[1]);
  assert.ok(specs.length > 0, 'expected App.jsx to import at least one page/component');
  for (const spec of specs) {
    const abs = path.join(SRC, spec.replace(/^\.\//, ''));
    assert.ok(existsSync(abs), `App.jsx imports a missing file: ${spec}`);
  }
});

test('every access.js MODULE path has a matching route in App.jsx', () => {
  assert.ok(modulePaths.length >= 8, `expected MODULES paths, found ${modulePaths.length}`);
  const routes = new Set(routePaths);
  for (const p of modulePaths) assert.ok(routes.has(p), `no route declared for module path ${p}`);
});

test('/settings route exists and Settings is not a staff module', () => {
  assert.ok(new Set(routePaths).has('/settings'), 'App.jsx must declare the /settings route');
  assert.ok(!modulePaths.includes('/settings'), '/settings must not be in MODULES');

  const defaultStaffLine = accessSrc.split(/\r?\n/).find((l) => l.includes('DEFAULT_STAFF'));
  assert.ok(defaultStaffLine, 'DEFAULT_STAFF declaration not found');
  assert.ok(!defaultStaffLine.includes("'settings'"), 'staff default modules must not include settings');
});
