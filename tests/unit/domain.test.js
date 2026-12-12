// Unit tests for src/data/domain.js — transaction type table, party / bill
// status rules, project money + progress, stock and measurement-book helpers.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  TXN_TYPES,
  TXN_GROUPS,
  TXN_CATEGORIES,
  txnType,
  PARTY_TYPES,
  partyStatus,
  billStatus,
  isOpenBill,
  moneySummary,
  projectProgress,
  stockByMaterial,
  mbQty,
  mbTotal,
  amountInWords,
  initials,
} from '../../src/data/domain.js';
import { fixtureData, withLookups } from '../helpers/fixtures.js';

const approx = (actual, expected, eps = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < eps, `expected ${actual} ≈ ${expected}`);

describe('TXN_TYPES table', () => {
  test('has exactly 16 entries', () => {
    assert.equal(TXN_TYPES.length, 16);
  });

  test('type and prefix combinations are all unique', () => {
    const combos = new Set(TXN_TYPES.map((x) => `${x.type}|${x.prefix}`));
    assert.equal(combos.size, 16);
    assert.equal(new Set(TXN_TYPES.map((x) => x.type)).size, 16);
    assert.equal(new Set(TXN_TYPES.map((x) => x.prefix)).size, 16);
  });

  test('the expected types appear, in order', () => {
    assert.deepEqual(
      TXN_TYPES.map((x) => x.type),
      [
        'Payment In',
        'Payment Out',
        'Debit Note',
        'Credit Note',
        'Party to Party Payment',
        'Sales Invoice',
        'Material Sales',
        'Material Purchase',
        'Material Return',
        'Material Transfer',
        'Sub Con Bill',
        'Other Expense',
        'Equipment Expense',
        'Journal Entry',
        'I Paid',
        'I Received',
      ]
    );
  });

  test('every group belongs to TXN_GROUPS', () => {
    for (const t of TXN_TYPES) assert.ok(TXN_GROUPS.includes(t.group), `${t.type} group ${t.group}`);
  });

  test('every category belongs to TXN_CATEGORIES', () => {
    for (const t of TXN_TYPES) assert.ok(TXN_CATEGORIES.includes(t.category), `${t.type} category ${t.category}`);
  });

  test('every kind is one of the known form kinds', () => {
    const kinds = new Set(['payment', 'simple', 'p2p', 'bill', 'transfer', 'expense', 'journal', 'mine']);
    for (const t of TXN_TYPES) assert.ok(kinds.has(t.kind), `${t.type} kind ${t.kind}`);
  });

  test('party is null or an array of valid party types', () => {
    for (const t of TXN_TYPES) {
      if (t.party === null) continue;
      assert.ok(Array.isArray(t.party), `${t.type} party should be an array`);
      for (const p of t.party) assert.ok(PARTY_TYPES.includes(p), `${t.type} party ${p}`);
    }
  });

  test('known party arrays are populated correctly', () => {
    assert.deepEqual(txnType('Sales Invoice').party, ['Client']);
    assert.deepEqual(txnType('Payment In').party, ['Client', 'Investor']);
    assert.deepEqual(txnType('Material Purchase').party, ['Material Supplier']);
    assert.deepEqual(txnType('Sub Con Bill').party, ['Contractor', 'Labour Contractor']);
    assert.equal(txnType('Payment Out').party, null);
    assert.equal(txnType('Material Transfer').party, null);
  });
});

describe('txnType', () => {
  test('returns the matching definition', () => {
    assert.equal(txnType('Sales Invoice').prefix, 'INV');
    assert.equal(txnType('Material Transfer').kind, 'transfer');
  });

  test('returns undefined for an unknown type', () => {
    assert.equal(txnType('Nope'), undefined);
  });
});

describe('partyStatus', () => {
  test('receive-side parties can be To Receive or Advance Received', () => {
    assert.equal(partyStatus('Client', 100), 'To Receive');
    assert.equal(partyStatus('Investor', 100), 'To Receive');
    assert.equal(partyStatus('Client', -100), 'Advance Received');
  });

  test('pay-side parties can be To Pay or Advance Paid', () => {
    assert.equal(partyStatus('Material Supplier', 100), 'Advance Paid');
    assert.equal(partyStatus('Material Supplier', -100), 'To Pay');
    assert.equal(partyStatus('Contractor', -1), 'To Pay');
  });

  test('balances within ±0.5 are Settled', () => {
    assert.equal(partyStatus('Client', 0.5), 'Settled');
    assert.equal(partyStatus('Client', -0.5), 'Settled');
    assert.equal(partyStatus('Material Supplier', 0.49), 'Settled');
    assert.equal(partyStatus('Client', 0), 'Settled');
  });

  test('just outside the tolerance resolves normally', () => {
    assert.equal(partyStatus('Client', 0.51), 'To Receive');
    assert.equal(partyStatus('Material Supplier', -0.51), 'To Pay');
  });
});

describe('billStatus', () => {
  test('fully settled (within 0.5) is Paid', () => {
    assert.equal(billStatus(100, 100), 'Paid');
    assert.equal(billStatus(100, 99.5), 'Paid');
  });

  test('partial settlement is Partly Paid', () => {
    assert.equal(billStatus(100, 99.4), 'Partly Paid');
    assert.equal(billStatus(100, 0.1), 'Partly Paid');
  });

  test('no settlement is Unpaid (even negative)', () => {
    assert.equal(billStatus(100, 0), 'Unpaid');
    assert.equal(billStatus(100, -5), 'Unpaid');
  });

  test('a zero-amount bill counts as Paid', () => {
    assert.equal(billStatus(0, 0), 'Paid');
  });
});

describe('isOpenBill', () => {
  const bill = (type, amount, settled) => ({ type, amount, settled_amount: settled });

  test('sales and expense bills with an outstanding amount are open', () => {
    assert.equal(isOpenBill(bill('Sales Invoice', 100, 0)), true);
    assert.equal(isOpenBill(bill('Material Sales', 100, 20)), true);
    assert.equal(isOpenBill(bill('Material Purchase', 100, 0)), true);
    assert.equal(isOpenBill(bill('Sub Con Bill', 100, 99.4)), true);
  });

  test('settled within 0.5 is closed', () => {
    assert.equal(isOpenBill(bill('Sales Invoice', 100, 99.5)), false);
    assert.equal(isOpenBill(bill('Sales Invoice', 100, 100)), false);
  });

  test('non sales / expense types are never open bills', () => {
    assert.equal(isOpenBill(bill('Material Return', 100, 0)), false);
    assert.equal(isOpenBill(bill('Payment In', 100, 0)), false);
    assert.equal(isOpenBill(bill('Debit Note', 100, 0)), false);
  });
});

describe('moneySummary', () => {
  test('totals the fixture project correctly', () => {
    const data = fixtureData();
    assert.deepEqual(moneySummary(data.transactions), {
      sales: 11800,
      expense: 6960, // Material Purchase 3800 + Sub Con Bill 3920 - Material Return 760
      received: 20000,
      paid: 15000,
      cash: 5000,
      margin: 4840,
      toReceive: 6800,
      toPay: 7720,
      count: 10,
    });
  });

  test('project filter keeps project-1 figures and zeroes the empty project-2', () => {
    const data = fixtureData();
    assert.deepEqual(moneySummary(data.transactions, 'project-1'), {
      sales: 11800,
      expense: 6960,
      received: 20000,
      paid: 15000,
      cash: 5000,
      margin: 4840,
      toReceive: 6800,
      toPay: 7720,
      count: 10,
    });
    assert.deepEqual(moneySummary(data.transactions, 'project-2'), {
      sales: 0,
      expense: 0,
      received: 0,
      paid: 0,
      cash: 0,
      margin: 0,
      toReceive: 0,
      toPay: 0,
      count: 0,
    });
  });

  test('expense is net of Material Return and project filter isolates rows', () => {
    const txns = [
      { type: 'Sales Invoice', amount: 1000, settled_amount: 0, project_id: 'a' },
      { type: 'Material Return', amount: 200, project_id: 'a' },
      { type: 'Material Purchase', amount: 500, settled_amount: 100, project_id: 'a' },
      { type: 'Payment In', amount: 700, project_id: 'a' },
      { type: 'Payment Out', amount: 300, project_id: 'b' },
    ];
    assert.deepEqual(moneySummary(txns), {
      sales: 1000,
      expense: 300,
      received: 700,
      paid: 300,
      cash: 400,
      margin: 700,
      toReceive: 1000,
      toPay: 400,
      count: 5,
    });
    assert.deepEqual(moneySummary(txns, 'a'), {
      sales: 1000,
      expense: 300,
      received: 700,
      paid: 0,
      cash: 700,
      margin: 700,
      toReceive: 1000,
      toPay: 400,
      count: 4,
    });
    assert.deepEqual(moneySummary(txns, 'b'), {
      sales: 0,
      expense: 0,
      received: 0,
      paid: 300,
      cash: -300,
      margin: 0,
      toReceive: 0,
      toPay: 0,
      count: 1,
    });
  });
});

describe('projectProgress', () => {
  test('weights done quantity by boq x rate for the fixture project', () => {
    const data = fixtureData();
    approx(projectProgress(data.tasks, 'project-1'), (400000 / 410000) * 100);
    assert.equal(projectProgress(data.tasks, 'project-2'), 100);
  });

  test('weights by value rather than raw quantity', () => {
    const tasks = [
      { project_id: 'a', boq_qty: 100, rate: 10, done_qty: 50 },
      { project_id: 'a', boq_qty: 100, rate: 30, done_qty: 100 },
    ];
    // (50*10 + 100*30) / (100*10 + 100*30) = 3500 / 4000
    approx(projectProgress(tasks, 'a'), 87.5);
  });

  test('clamps done quantity at the boq quantity', () => {
    const tasks = [{ project_id: 'a', boq_qty: 100, rate: 10, done_qty: 150 }];
    assert.equal(projectProgress(tasks, 'a'), 100);
  });

  test('returns 0 when the project has no boq value', () => {
    assert.equal(projectProgress([{ project_id: 'a', boq_qty: 0, rate: 10, done_qty: 5 }], 'a'), 0);
    assert.equal(projectProgress([], 'a'), 0);
  });
});

describe('stockByMaterial', () => {
  const m = (id, name) => ({ id, name, unit: 'bag', category: 'Cat' });

  test('computes received / used / stock / rate / value / level and ignores other projects when filtered', () => {
    const d = {
      materials: [m('m1', 'Cement'), m('m2', 'Steel')],
      material_receipts: [{ project_id: 'a', items: [{ material_id: 'm1', qty: 10, rate: 100 }] }],
      material_usage: [
        { project_id: 'a', material_id: 'm1', qty: 4 },
        { project_id: 'b', material_id: 'm1', qty: 3 },
      ],
    };

    const all = stockByMaterial(withLookups(d));
    assert.deepEqual(all[0], {
      id: 'm1',
      material: 'Cement',
      unit: 'bag',
      category: 'Cat',
      received: 10,
      used: 7,
      stock: 3,
      rate: 100,
      value: 300,
      in_value: 1000,
      sources: 'Direct',
      level: 'OK',
    });
    assert.deepEqual(all[1], {
      id: 'm2',
      material: 'Steel',
      unit: 'bag',
      category: 'Cat',
      received: 0,
      used: 0,
      stock: 0,
      rate: 0,
      value: 0,
      in_value: 0,
      sources: '',
      level: 'No stock',
    });

    const onlyA = stockByMaterial(withLookups(d), 'a');
    assert.equal(onlyA[0].used, 4);
    assert.equal(onlyA[0].stock, 6);
    assert.equal(onlyA[0].value, 600);

    const onlyB = stockByMaterial(withLookups(d), 'b');
    assert.equal(onlyB[0].received, 0);
    assert.equal(onlyB[0].used, 3);
    assert.equal(onlyB[0].stock, -3); // stock itself is not clamped
    assert.equal(onlyB[0].value, 0); // but value is clamped at 0
    assert.equal(onlyB[0].level, 'No stock');
  });

  test('flags low stock at or below 10% of received', () => {
    const d = {
      materials: [m('m1', 'Cement')],
      material_receipts: [{ project_id: 'a', items: [{ material_id: 'm1', qty: 10, rate: 10 }] }],
      material_usage: [{ project_id: 'a', material_id: 'm1', qty: 9.5 }],
    };
    const [row] = stockByMaterial(withLookups(d));
    assert.equal(row.stock, 0.5);
    assert.equal(row.value, 5);
    assert.equal(row.level, 'Low');
  });

  test('uses the fixture receipt and usage', () => {
    const data = fixtureData();
    const rows = stockByMaterial(withLookups(data));
    const cement = rows.find((r) => r.id === 'mat-cement');
    assert.equal(cement.received, 60);
    assert.equal(cement.used, 22);
    assert.equal(cement.stock, 38);
    assert.equal(cement.rate, 380);
    assert.equal(cement.value, 14440);
    assert.equal(cement.level, 'OK');
  });
});

describe('mbQty / mbTotal', () => {
  test('multiplies all filled boxes', () => {
    assert.equal(mbQty({ nos: 2, length: 10, width: 5, height: 1 }, 'cum'), 100);
  });

  test('skips empty boxes', () => {
    assert.equal(mbQty({ nos: 1, length: 10, width: 5, height: '' }, 'cum'), 50);
    assert.equal(mbQty({ nos: 1, length: 10, width: 5, height: null }, 'cum'), 50);
    assert.equal(mbQty({ nos: 1, length: 10, width: 5 }, 'cum'), 50);
  });

  test('returns 0 when every box is empty', () => {
    assert.equal(mbQty({ nos: '', length: '', width: '', height: '' }, 'cum'), 0);
  });

  test('deduct lines are negative', () => {
    assert.equal(mbQty({ nos: 1, length: 10, width: 5, height: 1, deduct: true }, 'cum'), -50);
  });

  test('brass divides by 100', () => {
    assert.equal(mbQty({ nos: 1, length: 10, width: 10 }, 'brass'), 1);
  });

  test('rounds to three decimals', () => {
    assert.equal(mbQty({ nos: 1, length: 1, width: 1, height: 0.1234 }, 'cum'), 0.123);
  });

  test('mbTotal sums rows, supports deduct rows, and defaults to 0', () => {
    const rows = [
      { nos: 1, length: 10, width: 5 },
      { nos: 1, length: 2, width: 3 },
    ];
    assert.equal(mbTotal(rows, 'cum'), 56);
    assert.equal(mbTotal([...rows, { nos: 1, length: 2, width: 3, deduct: true }], 'cum'), 50);
    assert.equal(mbTotal([], 'cum'), 0);
    assert.equal(mbTotal(undefined, 'cum'), 0);
  });
});

describe('amountInWords', () => {
  test('whole rupee amounts', () => {
    assert.equal(amountInWords(0), 'Rupees Zero Only');
    assert.equal(amountInWords(1), 'Rupees One Only');
    assert.equal(amountInWords(19), 'Rupees Nineteen Only');
    assert.equal(amountInWords(20), 'Rupees Twenty Only');
    assert.equal(amountInWords(100), 'Rupees One Hundred Only');
    assert.equal(amountInWords(999), 'Rupees Nine Hundred Ninety Nine Only');
    assert.equal(amountInWords(1000), 'Rupees One Thousand Only');
    assert.equal(amountInWords(1e5), 'Rupees One Lakh Only');
    assert.equal(amountInWords(1e7), 'Rupees One Crore Only');
  });

  test('large Indian-system numbers', () => {
    assert.equal(
      amountInWords(12345678),
      'Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Only'
    );
    assert.equal(amountInWords(10000001), 'Rupees One Crore One Only');
  });

  test('paise are appended', () => {
    assert.equal(amountInWords(1.5), 'Rupees One and Fifty Paise Only');
    assert.equal(amountInWords(0.75), 'Rupees Zero and Seventy Five Paise Only');
  });

  test('negative amounts are prefixed with Minus', () => {
    assert.equal(amountInWords(-5), 'Minus Rupees Five Only');
  });

  test('rounds paise away from the value', () => {
    assert.equal(amountInWords(1.999), 'Rupees Two Only');
  });

  test('accepts numeric strings', () => {
    assert.equal(amountInWords('123'), 'Rupees One Hundred Twenty Three Only');
  });
});

describe('initials', () => {
  test('takes the first letter of up to two words', () => {
    assert.equal(initials('Rakesh Sathvara'), 'RS');
    assert.equal(initials('Vinod Aluminium Works'), 'VA');
    assert.equal(initials('Rajubhai'), 'R');
    assert.equal(initials('a b c'), 'AB');
  });

  test('handles extra whitespace and empty input', () => {
    assert.equal(initials('  rakesh   sathvara '), 'RS');
    assert.equal(initials(''), '');
    assert.equal(initials(), '');
  });
});
