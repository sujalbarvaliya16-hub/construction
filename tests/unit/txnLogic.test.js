// Unit tests for src/data/txnLogic.js — bill totals, payment/bill linking,
// numbering, and the create / edit / delete side effects of a transaction.
// The real src/data/db.js is aliased to the in-memory stub by the test loader,
// so txnLogic reads and writes the same module instance these tests seed.
import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  adjAmount,
  billTotals,
  billOfPayment,
  paymentsOfBill,
  saveTransaction,
  payNow,
  settleFromAdvance,
  unlinkPayment,
  deleteTransaction,
  autoSettle,
} from '../../src/data/txnLogic.js';
import { nextNumber } from '../../src/data/hooks.js';
import { fixtureData } from '../helpers/fixtures.js';
import { reset, seed, db } from '../helpers/db-stub.js';

// Re-seed the store with fixture data, optionally mutated first. Returns the
// same data object that was used, so the caller can pass matching tables in.
function seedCustom(mutator) {
  const data = fixtureData();
  if (mutator) mutator(data);
  reset();
  seed(data);
  return data;
}

const byId = (rows, id) => rows.find((r) => r.id === id);

describe('txnLogic', () => {
  beforeEach(() => {
    reset();
    seed(fixtureData());
  });

  // -------------------------------------------------------------------------
  describe('adjAmount', () => {
    test('Fixed mode returns the value', () => {
      assert.equal(adjAmount({ mode: 'Fixed', value: 1500 }, 10000), 1500);
    });

    test('Percent mode is a percentage of the subtotal', () => {
      assert.equal(adjAmount({ mode: 'Percent', value: 5 }, 2000), 100);
    });

    test('rounds to two decimals', () => {
      assert.equal(adjAmount({ mode: 'Percent', value: 1 }, 1234.567), 12.35);
    });

    test('missing or negative values behave sensibly', () => {
      assert.equal(adjAmount({ mode: 'Fixed' }, 1000), 0);
      assert.equal(adjAmount({ mode: 'Percent', value: -5 }, 2000), -100);
    });
  });

  // -------------------------------------------------------------------------
  describe('billTotals', () => {
    const lines = [{ qty: 10, rate: 100 }];

    test('basic subtotal / zero tax', () => {
      assert.deepEqual(billTotals(lines), {
        subtotal: 1000,
        discount: 0,
        charges: 0,
        taxable: 1000,
        tax: 0,
        total: 1000,
        deduction: 0,
        retention: 0,
        round_off: 0,
        net: 1000,
      });
    });

    test('discount reduces the taxable amount', () => {
      assert.deepEqual(billTotals(lines, { discount: 100 }), {
        subtotal: 1000,
        discount: 100,
        charges: 0,
        taxable: 900,
        tax: 0,
        total: 900,
        deduction: 0,
        retention: 0,
        round_off: 0,
        net: 900,
      });
    });

    test('percent charges are added before GST', () => {
      const t = billTotals(lines, { gst: 18 }, [{ kind: 'charge', mode: 'Percent', value: 10 }]);
      assert.equal(t.charges, 100);
      assert.equal(t.taxable, 1100);
      assert.equal(t.tax, 198);
      assert.equal(t.total, 1298);
      assert.equal(t.net, 1298);
    });

    test('gst: 0 leaves tax at zero', () => {
      const t = billTotals(lines, { gst: 0 });
      assert.equal(t.tax, 0);
      assert.equal(t.total, 1000);
    });

    test('deductions and retention come off the total', () => {
      const t = billTotals(
        lines,
        {},
        [
          { kind: 'deduction', mode: 'Fixed', value: 50 },
          { kind: 'retention', mode: 'Percent', value: 5 },
        ]
      );
      assert.equal(t.deduction, 50);
      assert.equal(t.retention, 50);
      assert.equal(t.net, 900);
    });

    test('rounding produces a round_off and a whole-rupee net', () => {
      const t = billTotals(lines, { round: true }, [{ kind: 'deduction', mode: 'Fixed', value: 100.4 }]);
      assert.equal(t.net, 900);
      assert.equal(t.round_off, 0.4);
    });

    test('no rounding leaves round_off at zero', () => {
      const t = billTotals(lines, { round: false }, [{ kind: 'deduction', mode: 'Fixed', value: 100.4 }]);
      assert.equal(t.round_off, 0);
      assert.equal(t.net, 899.6);
    });

    test('subtotal is rounded from qty * rate', () => {
      const t = billTotals([{ qty: 3, rate: 33.333 }]);
      assert.equal(t.subtotal, 100);
    });
  });

  // -------------------------------------------------------------------------
  describe('billOfPayment / paymentsOfBill', () => {
    const txns = [
      { id: 'x1', txn_no: 'INV-1', category: 'Sales', amount: 100 },
      { id: 'x2', txn_no: 'INV-2', category: 'Payment', amount: 50 },
    ];

    test('resolves a bill by bill_id', () => {
      assert.equal(billOfPayment({ bill_id: 'x1' }, txns), txns[0]);
    });

    test('unknown bill_id returns null', () => {
      assert.equal(billOfPayment({ bill_id: 'nope' }, txns), null);
    });

    test('resolves the legacy "Against INV-1" description', () => {
      assert.equal(billOfPayment({ description: 'Against INV-1' }, txns), txns[0]);
    });

    test('legacy lookup ignores payment rows and trailing text', () => {
      assert.equal(billOfPayment({ description: 'Against INV-2' }, txns), null); // x2 is a Payment
      assert.equal(billOfPayment({ description: 'Against INV-1 extra' }, txns), null);
      assert.equal(billOfPayment({ description: 'Advance' }, txns), null);
      assert.equal(billOfPayment({}, txns), null);
    });

    test('paymentsOfBill finds every payment linked to the bill', () => {
      const bill = { id: 'b1', txn_no: 'INV-1' };
      const payments = [
        { id: 'p1', category: 'Payment', bill_id: 'b1' },
        { id: 'p2', category: 'Payment', description: 'Against INV-1' },
        { id: 'p3', category: 'Payment', bill_id: 'other' },
        { id: 'p4', category: 'Sales', bill_id: 'b1' },
      ];
      assert.deepEqual(
        paymentsOfBill(bill, payments).map((p) => p.id),
        ['p1', 'p2']
      );
    });
  });

  // -------------------------------------------------------------------------
  describe('nextNumber', () => {
    test('starts from a floor of 100', () => {
      assert.equal(nextNumber([], 'txn_no', 'INV'), 'INV-101');
    });

    test('increments past the highest existing number', () => {
      assert.equal(nextNumber([{ txn_no: 'INV-105' }], 'txn_no', 'INV'), 'INV-106');
    });

    test('ignores other prefixes and non-string values', () => {
      const rows = [{ txn_no: 'INV-110' }, { txn_no: 'CB-200' }, { txn_no: 123 }, { txn_no: null }];
      assert.equal(nextNumber(rows, 'txn_no', 'INV'), 'INV-111');
    });

    test('jumps gaps using max + 1', () => {
      const rows = [{ txn_no: 'INV-101' }, { txn_no: 'INV-110' }, { txn_no: 'INV-105' }];
      assert.equal(nextNumber(rows, 'txn_no', 'INV'), 'INV-111');
    });

    test('numbers below the floor are ignored', () => {
      assert.equal(nextNumber([{ txn_no: 'INV-50' }], 'txn_no', 'INV'), 'INV-101');
    });

    test('unparseable suffixes are ignored', () => {
      assert.equal(nextNumber([{ txn_no: 'INV-abc' }], 'txn_no', 'INV'), 'INV-101');
    });
  });

  // -------------------------------------------------------------------------
  describe('saveTransaction — create', () => {
    test('assigns txn_no, created_by, created_at and a zero settled_amount', async () => {
      const data = fixtureData();
      const saved = await saveTransaction(
        {
          type: 'Sales Invoice',
          category: 'Sales',
          date: '2026-06-01',
          project_id: 'project-1',
          party_id: 'party-client',
          amount: 5000,
          items: [{ task_id: 'task-1', qty: 5 }],
        },
        data
      );

      assert.equal(saved.txn_no, 'INV-102'); // fixture already has INV-101
      assert.equal(saved.created_by, 'user-1');
      assert.equal(saved.settled_amount, 0);
      assert.match(saved.created_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    test('a task-linked Sales Invoice line advances task billed_qty', async () => {
      const data = fixtureData();
      assert.equal((await db.get('tasks', 'task-1')).billed_qty, 40);

      await saveTransaction(
        {
          type: 'Sales Invoice',
          category: 'Sales',
          date: '2026-06-01',
          project_id: 'project-1',
          party_id: 'party-client',
          amount: 5000,
          items: [{ task_id: 'task-1', qty: 5 }],
        },
        data
      );

      assert.equal((await db.get('tasks', 'task-1')).billed_qty, 45);
    });

    test('created_by is null when there are no users', async () => {
      const data = { ...fixtureData(), users: [] };
      const saved = await saveTransaction(
        { type: 'Other Expense', category: 'Expense', date: '2026-06-01', project_id: 'project-1', amount: 100 },
        data
      );
      assert.equal(saved.created_by, null);
    });

    test('a Material Transfer creates usage + receipt rows and stores its refs', async () => {
      const data = fixtureData();
      const saved = await saveTransaction(
        {
          type: 'Material Transfer',
          category: 'Transfer',
          date: '2026-06-02',
          project_id: 'project-1',
          to_project_id: 'project-2',
          amount: 2660,
          items: [{ material_id: 'mat-cement', qty: 7, rate: 380 }],
        },
        data
      );

      assert.equal(saved.txn_no, 'MT-101');
      // The returned object is stale for transfers — the refs land in the store.
      assert.equal(saved.transfer_refs, undefined);

      const stored = await db.get('transactions', saved.id);
      assert.ok(stored.transfer_refs);
      assert.equal(stored.transfer_refs.usage.length, 1);

      const usage = await db.get('material_usage', stored.transfer_refs.usage[0]);
      assert.equal(usage.project_id, 'project-1');
      assert.equal(usage.material_id, 'mat-cement');
      assert.equal(usage.qty, 7);
      assert.equal(usage.task_id, null);
      assert.equal(usage.note, 'Transfer MT-101');

      const receipt = await db.get('material_receipts', stored.transfer_refs.receipt);
      assert.equal(receipt.grn_no, 'TR-101'); // fixture GRN does not start with TR-
      assert.equal(receipt.project_id, 'project-2');
      assert.equal(receipt.billed, true);
      assert.deepEqual(receipt.items, [{ material_id: 'mat-cement', qty: 7, rate: 380 }]);
      assert.equal(receipt.note, 'Transfer MT-101');
    });
  });

  // -------------------------------------------------------------------------
  describe('saveTransaction — edit', () => {
    test('reverses the old task effect before applying the new one', async () => {
      const data = fixtureData();
      const editing = byId(data.transactions, 'txn-inv-1'); // task-1 line qty 50

      const saved = await saveTransaction(
        { amount: 6000, items: [{ task_id: 'task-1', qty: 30 }] },
        data,
        editing
      );

      // 40 - 50 (reversed) + 30 (new) = 20 would be wrong if not clamped; it is 30.
      assert.equal((await db.get('tasks', 'task-1')).billed_qty, 30);
      assert.equal(saved.amount, 6000);
      assert.equal(saved.txn_no, 'INV-101'); // unchanged by an edit
    });

    test('reverses and re-applies a payment settlement', async () => {
      const data = fixtureData();
      const pay = await saveTransaction(
        {
          type: 'Payment In',
          category: 'Payment',
          date: '2026-05-11',
          project_id: 'project-1',
          party_id: 'party-client',
          amount: 1000,
          subtotal: 1000,
          bill_id: 'txn-inv-1',
          description: 'Against INV-101',
        },
        data
      );
      assert.equal((await db.get('transactions', 'txn-inv-1')).settled_amount, 6000);

      const saved = await saveTransaction({ amount: 2000, subtotal: 2000 }, data, pay);

      // 6000 - 1000 (reversed) + 2000 (new) = 7000
      assert.equal((await db.get('transactions', 'txn-inv-1')).settled_amount, 7000);
      assert.equal(saved.amount, 2000);
    });
  });

  // -------------------------------------------------------------------------
  describe('payNow', () => {
    test('clamps the payment to the bill amount and settles it', async () => {
      const data = fixtureData();
      const bill = byId(data.transactions, 'txn-inv-1');
      const pay = await payNow(bill, data, { payment_method: 'Cash', bank_account_id: 'bank-cash', pay_amount: 20000 });

      assert.equal(pay.amount, 11800); // clamped from 20000
      assert.equal(pay.type, 'Payment In');
      assert.equal(pay.category, 'Payment');
      assert.equal(pay.txn_no, 'PI-102');
      assert.equal(pay.bill_id, 'txn-inv-1');
      assert.equal(pay.description, 'Against INV-101');

      const updated = await db.get('transactions', 'txn-inv-1');
      assert.equal(updated.settled_amount, 11800);
      assert.equal(updated.status, 'Paid');
    });

    test('a partial pay_amount leaves the bill Partly Paid', async () => {
      const data = fixtureData();
      const bill = byId(data.transactions, 'txn-inv-1');
      const pay = await payNow(bill, data, { pay_amount: 3000 });

      assert.equal(pay.amount, 3000);
      const updated = await db.get('transactions', 'txn-inv-1');
      assert.equal(updated.settled_amount, 8000);
      assert.equal(updated.status, 'Partly Paid');
    });

    test('defaults to the whole bill when pay_amount is missing or <= 0', async () => {
      const data = fixtureData();
      const bill = byId(data.transactions, 'txn-inv-1');
      assert.equal((await payNow(bill, data, {})).amount, 11800);
      assert.equal((await payNow(bill, data, { pay_amount: 0 })).amount, 11800);
    });

    test('an expense bill produces a Payment Out', async () => {
      const data = fixtureData();
      const bill = byId(data.transactions, 'txn-exp-1');
      const pay = await payNow(bill, data, { pay_amount: 1000 });

      assert.equal(pay.type, 'Payment Out');
      assert.equal(pay.amount, 1000);
      const updated = await db.get('transactions', 'txn-exp-1');
      assert.equal(updated.settled_amount, 1000);
      assert.equal(updated.status, 'Partly Paid');
    });

    test('returns null when the bill amount is zero', async () => {
      const data = fixtureData();
      const bill = { ...byId(data.transactions, 'txn-inv-1'), amount: 0 };
      assert.equal(await payNow(bill, data, {}), null);
    });
  });

  // -------------------------------------------------------------------------
  describe('settleFromAdvance', () => {
    test('links the advance to the bill when it fully covers the due amount', async () => {
      const adv = {
        id: 'adv-1',
        txn_no: 'PI-201',
        type: 'Payment In',
        category: 'Payment',
        date: '2026-05-01',
        project_id: 'project-1',
        party_id: 'party-client',
        amount: 3000,
        subtotal: 3000,
        description: 'Advance',
      };
      const data = seedCustom((d) => d.transactions.push(adv));
      const bill = byId(data.transactions, 'txn-inv-1'); // due 6800

      const linked = await settleFromAdvance(bill, adv, data);

      assert.equal(linked.bill_id, 'txn-inv-1');
      assert.equal(linked.amount, 3000);
      assert.match(linked.description, /Adjusted against INV-101/);
      assert.equal((await db.get('transactions', 'txn-inv-1')).settled_amount, 8000);
    });

    test('splits a larger advance, linking only the used part via split_from', async () => {
      const data = fixtureData();
      const bill = byId(data.transactions, 'txn-inv-1'); // due 6800
      const adv = byId(data.transactions, 'txn-pin-adv'); // 20000

      const part = await settleFromAdvance(bill, adv, data);

      assert.equal(part.amount, 6800);
      assert.equal(part.bill_id, 'txn-inv-1');
      assert.equal(part.split_from, 'txn-pin-adv');
      assert.equal(part.txn_no, 'PI-102');
      assert.equal(part.description, 'Adjusted from advance PI-101 against INV-101');

      assert.equal((await db.get('transactions', 'txn-pin-adv')).amount, 13200);
      const updated = await db.get('transactions', 'txn-inv-1');
      assert.equal(updated.settled_amount, 11800);
      assert.equal(updated.status, 'Paid');
    });

    test('an explicit amount is used (and split) rather than the whole advance', async () => {
      const adv = {
        id: 'adv-2',
        txn_no: 'PI-202',
        type: 'Payment In',
        category: 'Payment',
        date: '2026-05-01',
        project_id: 'project-1',
        party_id: 'party-client',
        amount: 5000,
        subtotal: 5000,
        description: 'Advance',
      };
      const data = seedCustom((d) => d.transactions.push(adv));
      const bill = byId(data.transactions, 'txn-inv-1');

      const part = await settleFromAdvance(bill, adv, data, 2000);

      assert.equal(part.amount, 2000);
      assert.equal(part.split_from, 'adv-2');
      assert.equal((await db.get('transactions', 'adv-2')).amount, 3000);
    });

    test('returns null when there is nothing due', async () => {
      const data = fixtureData();
      const bill = { ...byId(data.transactions, 'txn-inv-1'), amount: 11800, settled_amount: 11800 };
      const adv = byId(data.transactions, 'txn-pin-adv');

      assert.equal(await settleFromAdvance(bill, adv, data), null);
      assert.equal((await db.get('transactions', 'txn-pin-adv')).amount, 20000);
    });

    test('returns null when the requested amount is zero', async () => {
      const data = fixtureData();
      const bill = byId(data.transactions, 'txn-inv-1');
      const adv = byId(data.transactions, 'txn-pin-adv');
      assert.equal(await settleFromAdvance(bill, adv, data, 0), null);
    });
  });

  // -------------------------------------------------------------------------
  describe('unlinkPayment', () => {
    const makeLinked = (withId) =>
      seedCustom((d) => {
        d.transactions = d.transactions.map((t) =>
          t.id === 'txn-inv-1' ? { ...t, settled_amount: 8000, status: 'Partly Paid' } : t
        );
        d.transactions.push({
          id: 'pay-1',
          txn_no: 'PI-201',
          type: 'Payment In',
          category: 'Payment',
          date: '2026-05-11',
          project_id: 'project-1',
          party_id: 'party-client',
          amount: 3000,
          subtotal: 3000,
          ...(withId ? { bill_id: 'txn-inv-1' } : {}),
          description: 'Against INV-101',
        });
      });

    test('reverses the settlement and clears bill_id / description', async () => {
      const data = makeLinked(true);
      const p = byId(data.transactions, 'pay-1');

      await unlinkPayment(p, data);

      assert.equal((await db.get('transactions', 'txn-inv-1')).settled_amount, 5000);
      const updated = await db.get('transactions', 'pay-1');
      assert.equal(updated.bill_id, null);
      assert.equal(updated.description, null);
    });

    test('works for a legacy "Against ..." description with no bill_id', async () => {
      const data = makeLinked(false);
      const p = byId(data.transactions, 'pay-1');

      await unlinkPayment(p, data);

      assert.equal((await db.get('transactions', 'txn-inv-1')).settled_amount, 5000);
      const updated = await db.get('transactions', 'pay-1');
      assert.equal(updated.bill_id, null);
      assert.equal(updated.description, null);
    });

    test('does nothing when no bill can be resolved', async () => {
      const data = seedCustom((d) => {
        d.transactions = d.transactions.map((t) =>
          t.id === 'txn-inv-1' ? { ...t, settled_amount: 8000 } : t
        );
        d.transactions.push({
          id: 'pay-1',
          txn_no: 'PI-201',
          type: 'Payment In',
          category: 'Payment',
          date: '2026-05-11',
          project_id: 'project-1',
          party_id: 'party-client',
          amount: 3000,
          description: 'Advance',
        });
      });
      const p = byId(data.transactions, 'pay-1');

      await unlinkPayment(p, data);

      assert.equal((await db.get('transactions', 'txn-inv-1')).settled_amount, 8000);
      assert.equal((await db.get('transactions', 'pay-1')).description, 'Advance');
    });
  });

  // -------------------------------------------------------------------------
  describe('deleteTransaction', () => {
    test('reverses a bill settlement and removes the payment', async () => {
      const data = seedCustom((d) => {
        d.transactions = d.transactions.map((t) =>
          t.id === 'txn-inv-1' ? { ...t, settled_amount: 8000, status: 'Partly Paid' } : t
        );
        d.transactions.push({
          id: 'pay-2',
          txn_no: 'PI-202',
          type: 'Payment In',
          category: 'Payment',
          date: '2026-05-11',
          project_id: 'project-1',
          party_id: 'party-client',
          amount: 3000,
          subtotal: 3000,
          bill_id: 'txn-inv-1',
          description: 'Against INV-101',
        });
      });
      const p = byId(data.transactions, 'pay-2');

      await deleteTransaction(p, data);

      assert.equal(await db.get('transactions', 'pay-2'), null);
      assert.equal((await db.get('transactions', 'txn-inv-1')).settled_amount, 5000);
      const logs = await db.list('delete_logs');
      assert.ok(logs.some((l) => l.table_name === 'transactions' && l.row_id === 'pay-2'));
    });

    test('reverses a legacy "Against ..." link', async () => {
      const data = seedCustom((d) => {
        d.transactions = d.transactions.map((t) =>
          t.id === 'txn-inv-1' ? { ...t, settled_amount: 8000 } : t
        );
        d.transactions.push({
          id: 'pay-3',
          txn_no: 'PI-203',
          type: 'Payment In',
          category: 'Payment',
          date: '2026-05-11',
          project_id: 'project-1',
          party_id: 'party-client',
          amount: 3000,
          description: 'Against INV-101',
        });
      });
      const p = byId(data.transactions, 'pay-3');

      await deleteTransaction(p, data);

      assert.equal(await db.get('transactions', 'pay-3'), null);
      assert.equal((await db.get('transactions', 'txn-inv-1')).settled_amount, 5000);
    });

    test('removes the usage and receipt rows created by a transfer', async () => {
      const data = seedCustom((d) => {
        d.transactions.push({
          id: 'mt-1',
          txn_no: 'MT-101',
          type: 'Material Transfer',
          category: 'Transfer',
          date: '2026-06-02',
          project_id: 'project-1',
          to_project_id: 'project-2',
          amount: 0,
          items: [],
          transfer_refs: { usage: ['u-1'], receipt: 'g-1' },
        });
        d.material_usage.push({ id: 'u-1', project_id: 'project-1', material_id: 'mat-cement', qty: 7 });
        d.material_receipts.push({ id: 'g-1', grn_no: 'TR-101', project_id: 'project-2', items: [] });
      });
      const mt = byId(data.transactions, 'mt-1');

      await deleteTransaction(mt, data);

      assert.equal(await db.get('transactions', 'mt-1'), null);
      assert.equal(await db.get('material_usage', 'u-1'), null);
      assert.equal(await db.get('material_receipts', 'g-1'), null);
    });

    test('a plain transaction is simply removed', async () => {
      const data = fixtureData();
      const dn = byId(data.transactions, 'txn-dn-1');
      await deleteTransaction(dn, data);
      assert.equal(await db.get('transactions', 'txn-dn-1'), null);
    });
  });

  // -------------------------------------------------------------------------
  describe('autoSettle', () => {
    test('settles oldest advance against oldest bill and reports the count', async () => {
      const data = seedCustom((d) => {
        d.transactions = [
          { id: 'bill-a', txn_no: 'INV-1', type: 'Sales Invoice', category: 'Sales', date: '2026-05-02', project_id: 'project-1', party_id: 'party-client', amount: 1000, settled_amount: 0 },
          { id: 'bill-b', txn_no: 'INV-2', type: 'Sales Invoice', category: 'Sales', date: '2026-05-03', project_id: 'project-1', party_id: 'party-client', amount: 1000, settled_amount: 0 },
          { id: 'adv-a', txn_no: 'PI-1', type: 'Payment In', category: 'Payment', date: '2026-05-01', project_id: 'project-1', party_id: 'party-client', amount: 500, subtotal: 500 },
          { id: 'adv-b', txn_no: 'PI-2', type: 'Payment In', category: 'Payment', date: '2026-05-04', project_id: 'project-1', party_id: 'party-client', amount: 2000, subtotal: 2000 },
        ];
      });

      const count = await autoSettle('party-client', data);

      assert.equal(count, 3);
      assert.equal((await db.get('transactions', 'bill-a')).settled_amount, 1000);
      assert.equal((await db.get('transactions', 'bill-b')).settled_amount, 1000);
      const advA = await db.get('transactions', 'adv-a');
      assert.equal(advA.bill_id, 'bill-a');
      assert.equal(advA.amount, 500);
      assert.equal((await db.get('transactions', 'adv-b')).amount, 500);
    });

    test('settles expense bills from Payment Out advances', async () => {
      const data = seedCustom((d) => {
        d.transactions = [
          { id: 'bill-e', txn_no: 'MP-1', type: 'Material Purchase', category: 'Expense', date: '2026-05-02', project_id: 'project-1', party_id: 'party-vendor', amount: 1000, settled_amount: 0 },
          { id: 'adv-e', txn_no: 'CB-1', type: 'Payment Out', category: 'Payment', date: '2026-05-01', project_id: 'project-1', party_id: 'party-vendor', amount: 1000, subtotal: 1000 },
        ];
      });

      const count = await autoSettle('party-vendor', data);

      assert.equal(count, 1);
      assert.equal((await db.get('transactions', 'bill-e')).settled_amount, 1000);
    });

    test('returns 0 when the party has no advances', async () => {
      const data = fixtureData();
      assert.equal(await autoSettle('nobody', data), 0);
    });
  });
});
