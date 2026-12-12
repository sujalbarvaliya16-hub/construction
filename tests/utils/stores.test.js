// Storage layer: exercise localStore against a Map-backed localStorage, then
// statically confirm every store implementation exposes the same async contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '../../src');

function makeLocalStorage() {
  const map = new Map();
  return {
    _map: map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => map.clear(),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
}

test('localStore read/write contract uses the bl.db.* localStorage keys', async () => {
  const hadLocalStorage = Object.prototype.hasOwnProperty.call(globalThis, 'localStorage');
  const origLocalStorage = globalThis.localStorage;
  const ls = makeLocalStorage();
  globalThis.localStorage = ls;

  try {
    const { localStore } = await import('../../src/data/storage/localStore.js');

    // insert
    const created = await localStore.insert('parties', { name: 'Acme', type: 'Client' });
    assert.ok(created.id, 'insert must mint an id');
    assert.equal(created.name, 'Acme');
    assert.ok(ls.getItem('bl.db.parties'), 'rows must be stored under bl.db.parties');

    // list / get
    let list = await localStore.list('parties');
    assert.equal(list.length, 1);
    assert.equal((await localStore.get('parties', created.id)).name, 'Acme');
    assert.equal(await localStore.get('parties', 'does-not-exist'), null);

    // update
    const updated = await localStore.update('parties', created.id, { name: 'Acme 2' });
    assert.equal(updated.name, 'Acme 2');
    assert.equal(await localStore.update('parties', 'does-not-exist', { name: 'x' }), null);

    // remove
    const second = await localStore.insert('parties', { name: 'Beta' });
    await localStore.remove('parties', second.id);
    list = await localStore.list('parties');
    assert.equal(list.length, 1);
    assert.equal(list[0].id, created.id);

    // replaceAll
    await localStore.replaceAll('parties', [{ id: 'p1', name: 'Gamma' }]);
    assert.deepEqual(await localStore.list('parties'), [{ id: 'p1', name: 'Gamma' }]);

    // isEmpty is driven by the projects table
    assert.equal(await localStore.isEmpty(), true);
    await localStore.insert('projects', { name: 'Project A' });
    assert.equal(await localStore.isEmpty(), false);

    // clear removes every bl.db.* table key
    await localStore.clear();
    assert.equal(ls.getItem('bl.db.projects'), null, 'clear must drop the projects key');
    assert.equal(ls.getItem('bl.db.parties'), null, 'clear must drop the parties key');
    assert.equal(await localStore.isEmpty(), true);
  } finally {
    if (hadLocalStorage) globalThis.localStorage = origLocalStorage; else delete globalThis.localStorage;
  }
});

test('localStore source uses the bl.db.* prefix constant', () => {
  const src = readFileSync(path.join(SRC, 'data/storage/localStore.js'), 'utf8');
  assert.match(src, /PREFIX\s*=\s*'bl\.db\.'/, "localStore must prefix keys with 'bl.db.'");
});

test('every storage implementation exposes the full async store contract', () => {
  const METHODS = ['list', 'get', 'insert', 'update', 'remove', 'replaceAll', 'isEmpty', 'clear'];
  const files = [
    'data/storage/localStore.js',
    'data/storage/cachedStore.js',
    'data/storage/apiStore.js',
    'data/storage/supabaseStore.js',
  ];
  for (const file of files) {
    const src = readFileSync(path.join(SRC, file), 'utf8');
    for (const method of METHODS) {
      // Matches either a method definition (`async list(`) or an object property (`list: (`).
      const re = new RegExp(`\\b${method}\\s*[:(]`);
      assert.ok(re.test(src), `${file} must expose ${method}()`);
    }
  }
});
