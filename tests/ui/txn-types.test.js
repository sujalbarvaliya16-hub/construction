// Transaction-type coverage.
//
// 1) Every `kind` that domain.js assigns must be handled by a literal branch in
//    TransactionForm.jsx, and the picker must be driven by TXN_GROUPS.
// 2) transactionHTML() must render all 16 transaction types in every real format
//    string the printer accepts (PDF, Proforma, RA Bill, Excel) without throwing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { TXN_TYPES, TXN_GROUPS, amountInWords } from '../../src/data/domain.js';
import { transactionHTML } from '../../src/utils/invoice.js';
import { fixtureData, withLookups } from '../helpers/fixtures.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '../../src');
const formSrc = readFileSync(path.join(SRC, 'components/TransactionForm.jsx'), 'utf8');

test('every TXN_TYPES kind is handled as a literal in TransactionForm.jsx', () => {
  const kinds = [...new Set(TXN_TYPES.map((t) => t.kind))];
  // The full kind vocabulary from domain.js (the plan lists the same eight).
  assert.deepEqual(kinds.sort(), ['bill', 'expense', 'journal', 'mine', 'p2p', 'payment', 'simple', 'transfer']);
  for (const kind of kinds) {
    assert.ok(formSrc.includes(`'${kind}'`), `kind '${kind}' from domain.js is never handled in TransactionForm.jsx`);
  }
});

test('TransactionForm renders the picker from TXN_GROUPS and covers every group', () => {
  assert.match(formSrc, /TXN_GROUPS\.map/, 'the "+ Transaction" picker must render TXN_GROUPS');
  const usedGroups = new Set(TXN_TYPES.map((t) => t.group));
  for (const g of usedGroups) assert.ok(TXN_GROUPS.includes(g), `group "${g}" used by a type but missing from TXN_GROUPS`);
  for (const g of TXN_GROUPS) assert.ok(usedGroups.has(g), `TXN_GROUPS lists "${g}" but no type uses it`);
});

// Formats the printer understands (docTitle() special-cases Proforma / RA Bill,
// everything else falls through to the per-type title; 'Excel' is the sheet export path).
const FORMATS = ['PDF', 'Proforma', 'RA Bill', 'Excel'];

function txnFor(t) {
  const txn = {
    id: `test-${t.prefix}`,
    txn_no: `${t.prefix}-900`,
    type: t.type,
    category: t.category,
    date: '2026-06-01',
    project_id: 'project-1',
    party_id: 'party-client',
    amount: 1234.5,
    subtotal: 1234.5,
    settled_amount: 0,
    items: [],
    adjustments: [],
  };
  if (t.kind === 'bill' || t.kind === 'transfer') {
    txn.items = [{ name: 'Test item', qty: 5, unit: 'nos', rate: 200, amount: 1000, task_id: 'task-1' }];
    txn.subtotal = 1000;
    txn.tax = 180;
    txn.amount = 1180;
  }
  if (t.kind === 'p2p' || t.kind === 'journal') txn.to_party_id = 'party-vendor';
  return txn;
}

test('transactionHTML renders all 16 transaction types in every format', () => {
  assert.equal(TXN_TYPES.length, 16, 'expected 16 transaction types');
  const data = withLookups(fixtureData());
  for (const t of TXN_TYPES) {
    const txn = txnFor(t);
    const words = amountInWords(txn.amount);
    for (const fmt of FORMATS) {
      let html;
      assert.doesNotThrow(() => { html = transactionHTML(txn, data, fmt); }, `${t.type} / ${fmt} threw`);
      assert.equal(typeof html, 'string', `${t.type} / ${fmt} did not return a string`);
      assert.ok(html.includes(txn.txn_no), `${t.type} / ${fmt} output does not contain txn_no ${txn.txn_no}`);
      const title = (/<h1>([^<]*)<\/h1>/.exec(html) || [])[1] || '';
      assert.ok(title.trim().length > 0, `${t.type} / ${fmt} has an empty document title`);
      assert.ok(html.includes(words), `${t.type} / ${fmt} output does not contain the amount-in-words text`);
    }
  }
});
