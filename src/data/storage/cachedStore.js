// Cache in front of the server store (api / supabase).
//
//  • Every add / edit / delete is written to this device first (IndexedDB, survives refresh and restart)
//    and shows on screen at once. Only that one change is then sent to the server in the background.
//  • Reads come from the cache. The first read of a table in a session, and a read after the
//    window gets focus again (at most once a minute), also fetches from the server in the background
//    and updates the screen if someone else changed something.
//  • Changes made while offline wait in an "outbox" on this device and are sent in order when the
//    connection is back. Nothing is lost if the tab is closed before they are sent.

const DB_NAME = 'shriji-cache';
const REFRESH_EVERY = 60e3;

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
const clone = (x) => (x == null ? x : structuredClone(x));

// ---------- tiny IndexedDB helper ----------
function openIdb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      d.createObjectStore('tables');
      d.createObjectStore('outbox', { keyPath: 'seq' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
const done = (tx) => new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
const getAll = (store) => new Promise((res, rej) => { const r = store.getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const getAllKeys = (store) => new Promise((res, rej) => { const r = store.getAllKeys(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

// Applies queued changes on top of a list of rows (used when fresh server data arrives).
function applyOps(rows, ops) {
  let out = rows;
  for (const op of ops) {
    if (op.op === 'replace') out = clone(op.rows);
    else if (op.op === 'insert') out = [...out.filter((r) => r.id !== op.row.id), clone(op.row)];
    else if (op.op === 'update') out = out.map((r) => (r.id === op.id ? { ...r, ...clone(op.patch), id: op.id } : r));
    else if (op.op === 'remove') out = out.filter((r) => r.id !== op.id);
  }
  return out;
}

export function cachedStore(remote) {
  const cache = new Map(); // table → rows
  let outbox = []; // queued changes, oldest first
  let seq = 0;
  let inflight = null; // seq of the change being sent right now
  let flushing = false;
  let retryTimer = null;
  let retryDelay = 2000;
  let lastError = null;
  const fresh = new Map(); // table → time of last server fetch
  const loading = new Map(); // table → pending server fetch

  let idb;
  const ready = (async () => {
    try {
      idb = await openIdb();
      const tx = idb.transaction(['tables', 'outbox'], 'readonly');
      const ts = tx.objectStore('tables');
      const [keys, vals, ops] = await Promise.all([getAllKeys(ts), getAll(ts), getAll(tx.objectStore('outbox'))]);
      keys.forEach((k, i) => cache.set(k, vals[i]));
      outbox = ops.sort((a, b) => a.seq - b.seq);
      seq = outbox.reduce((m, o) => Math.max(m, o.seq), 0);
    } catch (e) {
      console.warn('Cache not available on this device; using the server only.', e);
      idb = null;
    }
  })();

  // ---- status, shown in the sidebar ----
  function status() {
    const pending = outbox.length;
    let state = 'saved';
    if (pending) state = !navigator.onLine ? 'offline' : lastError ? 'error' : 'saving';
    return { state, pending, error: lastError };
  }
  const emit = () => window.dispatchEvent(new CustomEvent('bl:sync', { detail: status() }));
  const changed = (table) => window.dispatchEvent(new CustomEvent('bl:data', { detail: { table } }));

  // Saves a table and the outbox together, so the two never disagree.
  async function persist(table, { add = [], drop = [] } = {}) {
    if (!idb) return;
    const tx = idb.transaction(['tables', 'outbox'], 'readwrite');
    if (table) tx.objectStore('tables').put(cache.get(table) || [], table);
    const ob = tx.objectStore('outbox');
    drop.forEach((s) => ob.delete(s));
    add.forEach((o) => ob.put(o));
    await done(tx);
  }

  // Queues one change, merging it with a change to the same row that has not been sent yet.
  function queue(op) {
    const add = [];
    const drop = [];
    const waiting = (o) => o.seq !== inflight && o.table === op.table;
    if (op.op === 'replace') {
      outbox.filter(waiting).forEach((o) => drop.push(o.seq));
    } else if (op.op === 'update') {
      const prev = [...outbox].reverse().find((o) => waiting(o) && (o.op === 'insert' ? o.row.id : o.id) === op.id && (o.op === 'insert' || o.op === 'update'));
      if (prev) {
        if (prev.op === 'insert') prev.row = { ...prev.row, ...op.patch, id: op.id };
        else prev.patch = { ...prev.patch, ...op.patch };
        add.push(prev);
        return { add, drop };
      }
    } else if (op.op === 'remove') {
      const mine = outbox.filter((o) => waiting(o) && (o.op === 'insert' ? o.row.id : o.id) === op.id);
      mine.forEach((o) => drop.push(o.seq));
      // Added and deleted before it ever reached the server: nothing to send.
      if (mine.some((o) => o.op === 'insert')) {
        outbox = outbox.filter((o) => !drop.includes(o.seq));
        return { add, drop };
      }
    }
    outbox = outbox.filter((o) => !drop.includes(o.seq));
    const entry = { ...op, seq: ++seq, at: Date.now() };
    outbox.push(entry);
    add.push(entry);
    return { add, drop };
  }

  async function write(table, rows, op) {
    cache.set(table, rows);
    const changes = queue({ table, ...op });
    await persist(table, changes);
    emit();
    flush();
  }

  // ---- sending queued changes, one at a time, in order ----
  async function send(op) {
    if (op.op === 'insert') return remote.insert(op.table, op.row);
    if (op.op === 'remove') return remote.remove(op.table, op.id);
    if (op.op === 'replace') return remote.replaceAll(op.table, op.rows);
    try {
      return await remote.update(op.table, op.id, op.patch);
    } catch (e) {
      // The row is not on the server (yet): send the whole row instead.
      const row = (cache.get(op.table) || []).find((r) => r.id === op.id);
      if (e.status === 404 && row) return remote.insert(op.table, row);
      throw e;
    }
  }

  async function flush() {
    if (flushing) return;
    flushing = true;
    clearTimeout(retryTimer);
    try {
      while (outbox.length) {
        if (!navigator.onLine) break;
        const op = outbox[0];
        inflight = op.seq;
        try {
          await send(op);
          lastError = null;
          retryDelay = 2000;
        } catch (e) {
          const retry = !e.status || e.status >= 500 || e.status === 401 || e.status === 429;
          if (retry) {
            lastError = e.status === 401 ? 'Log in again to send your changes' : 'Server not reachable, will retry';
            if (e.status !== 401) {
              retryTimer = setTimeout(flush, retryDelay);
              retryDelay = Math.min(retryDelay * 2, 60e3);
            }
            break;
          }
          // The server refused this change for good (bad data): drop it so the rest can go.
          console.error('Change refused by the server and dropped:', op, e);
        }
        outbox = outbox.filter((o) => o.seq !== op.seq);
        inflight = null;
        await persist(null, { drop: [op.seq] });
        emit();
      }
    } finally {
      inflight = null;
      flushing = false;
      emit();
    }
  }

  // ---- reading ----
  function fetchTable(table) {
    if (loading.has(table)) return loading.get(table);
    const p = (async () => {
      try {
        const rows = await remote.list(table);
        const merged = applyOps(rows, outbox.filter((o) => o.table === table));
        fresh.set(table, Date.now());
        const before = cache.get(table);
        if (!before || JSON.stringify(before) !== JSON.stringify(merged)) {
          cache.set(table, merged);
          await persist(table);
          if (before) changed(table);
        }
        return merged;
      } finally {
        loading.delete(table);
      }
    })();
    loading.set(table, p);
    return p;
  }

  async function rows(table) {
    await ready;
    if (cache.has(table)) {
      const t = fresh.get(table);
      if (!t || Date.now() - t > REFRESH_EVERY) fetchTable(table).catch(() => {});
      return cache.get(table);
    }
    try {
      return await fetchTable(table);
    } catch (e) {
      if (e.status === 401) throw e;
      return [];
    }
  }

  // Refresh what is on screen when the user comes back to the tab or the internet comes back.
  const wake = () => {
    flush();
    for (const t of cache.keys()) if (Date.now() - (fresh.get(t) || 0) > REFRESH_EVERY) fresh.delete(t);
  };
  window.addEventListener('online', wake);
  window.addEventListener('offline', emit);
  window.addEventListener('focus', wake);
  ready.then(() => { emit(); flush(); });

  return {
    name: remote.name,
    cached: true,
    status,
    sync: flush,

    async list(table) {
      return clone(await rows(table));
    },
    async get(table, id) {
      return clone((await rows(table)).find((r) => r.id === id) || null);
    },
    async insert(table, row) {
      const list = await rows(table);
      const created = { ...clone(row), id: row.id ? String(row.id) : newId() };
      await write(table, [...list.filter((r) => r.id !== created.id), created], { op: 'insert', row: created });
      return clone(created);
    },
    async update(table, id, patch) {
      const list = await rows(table);
      const i = list.findIndex((r) => r.id === id);
      if (i === -1) return null;
      const { id: _ignore, ...p } = clone(patch);
      const next = [...list];
      next[i] = { ...list[i], ...p };
      await write(table, next, { op: 'update', id, patch: p });
      return clone(next[i]);
    },
    async remove(table, id) {
      await ready;
      await write(table, (cache.get(table) || []).filter((r) => r.id !== id), { op: 'remove', id });
    },
    async replaceAll(table, list) {
      await ready;
      const next = list.map((r) => ({ ...clone(r), id: r.id ? String(r.id) : newId() }));
      await write(table, next, { op: 'replace', rows: next });
    },
    async isEmpty() {
      await ready;
      try {
        return await remote.isEmpty();
      } catch (e) {
        if (e.status === 401) throw e;
        const has = (t) => (cache.get(t) || []).length > 0;
        if (has('projects') || has('company')) return false;
        throw e;
      }
    },
    // Forget everything kept on this device (used after a full restore).
    async clearCache() {
      await ready;
      cache.clear();
      fresh.clear();
      if (idb) {
        const tx = idb.transaction(['tables'], 'readwrite');
        tx.objectStore('tables').clear();
        await done(tx);
      }
    },
    async clear() {
      return remote.clear();
    },
  };
}
