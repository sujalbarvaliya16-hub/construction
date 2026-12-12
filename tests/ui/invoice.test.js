// Printable-document behaviour: escaping, company details, bill totals,
// Proforma settlement, RA previous quantity, two-party blocks and bank details.
import test from 'node:test';
import assert from 'node:assert/strict';
import { transactionHTML } from '../../src/utils/invoice.js';
import { fixtureData, withLookups } from '../helpers/fixtures.js';

const data = withLookups(fixtureData());

const findTxn = (d, id) => d.transactions.find((t) => t.id === id);

test('party names, descriptions and addresses are HTML-escaped', () => {
  const escData = withLookups({
    ...fixtureData(),
    company: [{ id: 'company-x', name: 'C & <Co>', address: 'A <B> & "C"', gstin: 'GST<1>' }],
    parties: [{ id: 'party-x', name: 'A & B <Co> "X"', type: 'Client', address: '1 <St> & "Ln"' }],
  });
  const txn = {
    id: 'txn-x',
    txn_no: 'INV-900',
    type: 'Sales Invoice',
    category: 'Sales',
    date: '2026-06-01',
    project_id: 'project-1',
    party_id: 'party-x',
    amount: 100,
    subtotal: 100,
    items: [{ name: 'Item <b> & "q"', qty: 1, unit: 'nos', rate: 100, amount: 100 }],
    description: 'Note <x> & "y"',
  };
  const html = transactionHTML(txn, escData, 'PDF');
  assert.ok(html.includes('A &amp; B &lt;Co&gt; &quot;X&quot;'), 'party name must be escaped');
  assert.ok(html.includes('Note &lt;x&gt; &amp; &quot;y&quot;'), 'description must be escaped');
  assert.ok(!html.includes('A & B <Co>'), 'raw unescaped party name must not leak into output');
  assert.ok(!html.includes('Item <b> & "q"'), 'raw unescaped item name must not leak into output');
});

test('document shows the company GSTIN and address', () => {
  const html = transactionHTML(findTxn(data, 'txn-inv-1'), data, 'PDF');
  assert.ok(html.includes('24ABCDE1234F1Z5'), 'company GSTIN missing');
  assert.ok(html.includes('Amja, Gandhinagar, Gujarat'), 'company address missing');
});

test('bill lines render subtotal, GST, deduction, retention and net amount', () => {
  const html = transactionHTML(findTxn(data, 'txn-sc-1'), data, 'PDF');
  assert.ok(html.includes('Item Subtotal'), 'subtotal line missing');
  assert.ok(html.includes('₹ 3,500.00'), 'subtotal value missing');
  assert.ok(html.includes('CGST'), 'CGST line missing');
  assert.ok(html.includes('SGST'), 'SGST line missing');
  assert.ok(html.includes('TDS 1%'), 'deduction line missing');
  assert.ok(html.includes('Retention 5%'), 'retention line missing');
  assert.ok(html.includes('Net Amount'), 'net amount line missing');
  assert.ok(html.includes('₹ 3,920.00'), 'net amount value missing');
});

test('Proforma shows zero settled and no balance-due lines', () => {
  const txn = findTxn(data, 'txn-inv-1'); // settled_amount 5000
  const pdf = transactionHTML(txn, data, 'PDF');
  assert.ok(pdf.includes('Settled Amount'), 'PDF should show settled amount');
  assert.ok(pdf.includes('Balance Due'), 'PDF should show balance due');

  const proforma = transactionHTML(txn, data, 'Proforma');
  assert.ok(!proforma.includes('Settled Amount'), 'Proforma must not show settled amount');
  assert.ok(!proforma.includes('Balance Due'), 'Proforma must not show balance due');
});

test('RA Bill reports previous quantity from earlier same-type transactions', () => {
  const raData = withLookups({
    ...fixtureData(),
    transactions: [
      {
        id: 'earlier', txn_no: 'INV-001', type: 'Sales Invoice', category: 'Sales', date: '2026-05-01',
        project_id: 'project-1', party_id: 'party-client',
        items: [{ name: 'Item A', qty: 12, unit: 'nos', rate: 100, amount: 1200, task_id: 'task-1' }],
        subtotal: 1200, amount: 1200,
      },
      {
        id: 'later', txn_no: 'INV-002', type: 'Sales Invoice', category: 'Sales', date: '2026-05-10',
        project_id: 'project-1', party_id: 'party-client',
        items: [{ name: 'Item A', qty: 8, unit: 'nos', rate: 100, amount: 800, task_id: 'task-1' }],
        subtotal: 800, amount: 800,
      },
    ],
  });
  const later = raData.transactions.find((t) => t.id === 'later');
  const html = transactionHTML(later, raData, 'RA Bill');
  assert.ok(html.includes('Previous Qty'), 'RA bill must show a Previous Qty column');
  // Previous = 12, this bill = 8, up-to-date = 20 — the three consecutive cells.
  assert.match(html, /<td class="r">12<\/td><td class="r">8<\/td><td class="r">20<\/td>/);
});

test('to_party_id renders a second party block', () => {
  const txn = findTxn(data, 'txn-je-1'); // Journal Entry: party-contractor -> party-vendor
  const html = transactionHTML(txn, data, 'PDF');
  assert.ok(html.includes('Credit Party'), 'second (credit) party heading missing');
  assert.ok(html.includes('Aarvindbhai Cement'), 'second party name missing');
  assert.ok(html.includes('Kalol, Gandhinagar'), 'second party address missing');
});

test('sales documents include a bank-details block (expense does not)', () => {
  const sales = transactionHTML(findTxn(data, 'txn-inv-1'), data, 'PDF');
  assert.ok(sales.includes('Bank Details'), 'sales invoice must show bank details');
  assert.ok(sales.includes('SBIN0001234'), 'bank details text missing');

  const expense = transactionHTML(findTxn(data, 'txn-exp-1'), data, 'PDF');
  assert.ok(!expense.includes('Bank Details'), 'expense bill must not show the sales bank-details block');
});
