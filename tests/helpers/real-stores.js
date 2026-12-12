// Loads the REAL data layer (no in-memory stub) for the end-to-end data-flow
// tests. Every `src` import is dynamic and happens only after the app env has
// been set, because db.js / apiStore.js / supabaseStore.js read it at module
// load time (rewritten to globalThis.__APP_ENV__ by env-loader.js).
const DB = '../../src/data/db.js';
const API_STORE = '../../src/data/storage/apiStore.js';
const TXN_LOGIC = '../../src/data/txnLogic.js';

export function setAppEnv(env) {
  globalThis.__APP_ENV__ = env || {};
}

export async function loadLocalDb({ reload = false } = {}) {
  setAppEnv({});
  const url = reload ? `${DB}?reload=${Date.now()}` : DB;
  return import(url);
}

export async function loadApiDb(base) {
  setAppEnv({ VITE_DATA_SOURCE: 'api', VITE_API_URL: base });
  return import(DB);
}

export async function loadApiStore(base) {
  setAppEnv({ VITE_DATA_SOURCE: 'api', VITE_API_URL: base });
  return import(API_STORE);
}

export async function loadTxnLogic() {
  return import(TXN_LOGIC);
}

// Poll `predicate` until it returns truthy, then resolve with that value.
// Throws with a helpful label if it never becomes truthy in time.
export function waitFor(predicate, { timeout = 5000, interval = 50, label = 'condition' } = {}) {
  return new Promise((resolve, reject) => {
    const started = Date.now();

    const tick = async () => {
      let value;
      try {
        value = await predicate();
      } catch (error) {
        reject(error);
        return;
      }
      if (value) {
        resolve(value);
        return;
      }
      if (Date.now() - started >= timeout) {
        reject(new Error(`Timed out after ${timeout}ms waiting for ${label}`));
        return;
      }
      const timer = setTimeout(tick, interval);
      if (typeof timer.unref === 'function') timer.unref();
    };

    tick();
  });
}
