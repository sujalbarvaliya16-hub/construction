// Module-customisation LOAD hook used only by the data-flow test runner.
//
// The real store modules read `import.meta.env` while they load. Vite provides
// that object in the browser, but Node does not (it throws). We rewrite the tiny
// expression to read from a mutable global instead, so a test can point the real
// stack at a chosen data source before its first dynamic import.
//
// This hook NEVER aliases a module: nothing is redirected to a stub. It only
// rewrites a small expression inside the three real source files below. Files
// such as localStore.js / cachedStore.js are left completely untouched.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Matched by URL path suffix, so the real files are the only ones affected.
const TARGETS = [
  '/src/data/db.js',
  '/src/data/storage/apiStore.js',
  '/src/data/storage/supabaseStore.js',
];

// Strip query/hash and normalise Windows backslashes before comparing.
function normalise(url) {
  return String(url).split(/[?#]/)[0].replace(/\\/g, '/');
}

function isTarget(url) {
  const clean = normalise(url);
  return TARGETS.some((suffix) => clean.endsWith(suffix));
}

// The `?reload=...` query that a caller put on a module URL, if any.
function searchOf(url) {
  const text = String(url);
  const start = text.indexOf('?');
  if (start === -1) return '';
  const hash = text.indexOf('#', start);
  return hash === -1 ? text.slice(start) : text.slice(start, hash);
}

async function sourceOf(result, url) {
  if (typeof result.source === 'string') return result.source;
  if (result.source == null) {
    // Fall back to reading the file. Remove query/hash because fileURLToPath
    // does not accept them.
    const clean = new URL(url);
    clean.search = '';
    clean.hash = '';
    return readFile(fileURLToPath(clean), 'utf8');
  }
  return Buffer.from(result.source).toString('utf8');
}

// A `?reload=...` load must be a genuinely fresh module graph. Node caches
// relative imports by URL, so without this a reloaded db.js would still reuse
// the already-loaded localStore instance. Append the same query to relative
// imports so the entry's whole subtree is re-evaluated.
function bustChildren(source, search) {
  if (!search) return source;
  return source.replace(/(\bfrom\s*['"])(\.{1,2}\/[^'"]+)(['"])/g, (match, pre, spec, post) => {
    if (spec.includes('?')) return match;
    return pre + spec + search + post;
  });
}

export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  if (result.format !== 'module' || !isTarget(url)) return result;

  let source = await sourceOf(result, url);
  source = source.replaceAll('import.meta.env', '(globalThis.__APP_ENV__ || {})');
  source = bustChildren(source, searchOf(url));

  if (process.env.DEBUG_DATAFLOW) {
    const fresh = searchOf(url) ? ' (fresh graph)' : '';
    console.error('[dataflow] rewrote import.meta.env in', normalise(url) + fresh);
  }

  return { ...result, source };
}
