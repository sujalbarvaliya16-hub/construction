// Module-customization resolve hook used only by the test runner.
// It aliases exactly one module, the real src/data/db.js, to the in-memory stub.
// Nothing else is redirected: every other specifier resolves normally.
import { pathToFileURL } from 'node:url';

// file:// URL of the stub that lives next to this hook.
const DB_STUB = new URL('./db-stub.js', import.meta.url).href;
// Canonical file:// URL of the real store the app uses at runtime.
const DB_REAL = new URL('../../src/data/db.js', import.meta.url).href;

// Strip any query/hash before comparing, but keep the path exact so we never
// alias an unrelated file that merely ends with the same name.
const canonical = (url) => String(url).split(/[?#]/)[0];

export async function resolve(specifier, context, nextResolve) {
  const resolved = await nextResolve(specifier, context);
  if (canonical(resolved.url) === canonical(DB_REAL)) {
    if (process.env.DEBUG_DB_STUB) {
      console.error('[db-stub] aliasing', resolved.url, '->', DB_STUB);
    }
    return { ...resolved, url: DB_STUB, shortCircuit: true };
  }
  return resolved;
}

// Exported for the builder's own sanity checks; harmless at runtime.
export { pathToFileURL };
