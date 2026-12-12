// Minimal browser globals for the real store stack under Node.
//
// Node 24 already provides crypto, structuredClone, Event, CustomEvent and
// EventTarget, so those are deliberately NOT overridden. The stores only need
// localStorage (Map-backed), window (an EventTarget for bl:data events) and a
// navigator with an onLine flag.
const NAVIGATOR_DESCRIPTOR = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

function makeLocalStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(String(key)) ? map.get(String(key)) : null),
    setItem: (key, value) => { map.set(String(key), String(value)); },
    removeItem: (key) => { map.delete(String(key)); },
    clear: () => { map.clear(); },
    key: (index) => {
      const keys = [...map.keys()];
      return index >= 0 && index < keys.length ? keys[index] : null;
    },
    get length() { return map.size; },
  };
}

export function installBrowserShim({ onLine = true } = {}) {
  const localStorage = makeLocalStorage();
  const window = new EventTarget();

  Object.defineProperty(globalThis, 'localStorage', { value: localStorage, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'window', { value: window, configurable: true, writable: true });
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: Boolean(onLine), userAgent: 'node-dataflow-test' },
    configurable: true,
    writable: true,
  });

  return { localStorage, window };
}

export function setOnline(online) {
  if (globalThis.navigator) globalThis.navigator.onLine = Boolean(online);
}

export function resetShim() {
  delete globalThis.localStorage;
  delete globalThis.window;
  if (NAVIGATOR_DESCRIPTOR) Object.defineProperty(globalThis, 'navigator', NAVIGATOR_DESCRIPTOR);
  else delete globalThis.navigator;
  delete globalThis.__APP_ENV__;
}

// Keys currently held by the shimmed localStorage that start with `prefix`.
export function readLocalStorageKeys(prefix = '') {
  const store = globalThis.localStorage;
  if (!store) return [];
  const keys = [];
  for (let i = 0; i < store.length; i += 1) {
    const key = store.key(i);
    if (key != null && key.startsWith(prefix)) keys.push(key);
  }
  return keys;
}
