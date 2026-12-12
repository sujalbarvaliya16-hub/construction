// Loaded with `node --import ./tests/helpers/dataflow-register.js` before the
// data-flow test runner. Registers the LOAD hook that makes `import.meta.env`
// safe under Node. Unlike register.js it does NOT alias db.js to a stub: the
// tests exercise the real store stack.
import { register } from 'node:module';

register('./env-loader.js', import.meta.url);
