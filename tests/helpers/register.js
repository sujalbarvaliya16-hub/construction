// Loaded with `node --import ./tests/helpers/register.js` before the test runner.
// Registers the resolve hook that swaps src/data/db.js for an in-memory stub.
import { register } from 'node:module';

register('./loader.js', import.meta.url);
