// Unit tests for src/data/workOrders.js — per-item progress (measured vs billed)
// and the header summary numbers of a work order.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { woProgress, woSummary } from '../../src/data/workOrders.js';
import { fixtureData } from '../helpers/fixtures.js';

describe('woProgress', () => {
  const wo = {
    id: 'wo-x',
    items: [
      { id: 'i1', qty: 10, rate: 5 },
      { id: 'i2', qty: 20, rate: 3 },
    ],
  };
  const data = {
    measurements: [
      { id: 'm1', work_order_id: 'wo-x', wo_item_id: 'i1', qty: 3.333 },
      { id: 'm2', work_order_id: 'wo-x', wo_item_id: 'i1', qty: 1.111 },
      { id: 'm3', work_order_id: 'wo-x', wo_item_id: 'i2', qty: 2 },
      { id: 'm4', work_order_id: 'wo-other', wo_item_id: 'i1', qty: 99 },
      { id: 'm5', work_order_id: 'wo-x', wo_item_id: 'unknown', qty: 99 },
    ],
    transactions: [
      { id: 'b1', type: 'Sub Con Bill', work_order_id: 'wo-x', items: [{ wo_item_id: 'i1', qty: 1.111 }] },
      { id: 'b2', type: 'Sales Invoice', work_order_id: 'wo-x', items: [{ wo_item_id: 'i1', qty: 99 }] },
      { id: 'b3', type: 'Sub Con Bill', work_order_id: 'wo-other', items: [{ wo_item_id: 'i2', qty: 99 }] },
      { id: 'b4', type: 'Sub Con Bill', work_order_id: 'wo-x', items: [{ wo_item_id: 'i2', qty: 1 }] },
    ],
  };

  test('sums only this work order measurements and rounds to two decimals', () => {
    const prog = woProgress(wo, data);
    assert.equal(prog.i1.measured, 4.44); // 3.333 + 1.111
    assert.equal(prog.i1.measurements.length, 2);
    assert.equal(prog.i2.measured, 2);
    assert.equal(prog.i2.measurements.length, 1);
  });

  test('sums billed quantity only from Sub Con Bill lines of this work order', () => {
    const prog = woProgress(wo, data);
    assert.equal(prog.i1.billed, 1.11); // only b1 matches; b2 is a Sales Invoice
    assert.equal(prog.i2.billed, 1); // only b4 matches; b3 belongs to another work order
  });

  test('unbilled = measured - billed', () => {
    const prog = woProgress(wo, data);
    assert.equal(prog.i1.unbilled, 3.33);
    assert.equal(prog.i2.unbilled, 1);
  });

  test('excludeTxnId removes that bill from the billed total', () => {
    const prog = woProgress(wo, data, 'b1');
    assert.equal(prog.i1.billed, 0);
    assert.equal(prog.i1.unbilled, 4.44);
    // i2 still billed by b4.
    assert.equal(prog.i2.billed, 1);
  });

  test('unbilled is clamped at 0 when billed exceeds measured', () => {
    const over = {
      measurements: [{ work_order_id: 'w', wo_item_id: 'a', qty: 1 }],
      transactions: [{ id: 'b', type: 'Sub Con Bill', work_order_id: 'w', items: [{ wo_item_id: 'a', qty: 5 }] }],
    };
    const prog = woProgress({ id: 'w', items: [{ id: 'a', qty: 10, rate: 1 }] }, over);
    assert.equal(prog.a.measured, 1);
    assert.equal(prog.a.billed, 5);
    assert.equal(prog.a.unbilled, 0);
  });

  test('tolerates missing measurements / transactions arrays', () => {
    const prog = woProgress({ id: 'w', items: [{ id: 'a', qty: 1, rate: 1 }] }, {});
    assert.equal(prog.a.measured, 0);
    assert.equal(prog.a.billed, 0);
    assert.equal(prog.a.unbilled, 0);
  });

  test('matches the fixture work order', () => {
    const d = fixtureData();
    const prog = woProgress(d.work_orders[0], d);
    assert.equal(prog['woi-1'].measured, 50);
    assert.equal(prog['woi-1'].billed, 50);
    assert.equal(prog['woi-1'].unbilled, 0);
  });
});

describe('woSummary', () => {
  test('matches the fixture work order header numbers', () => {
    const d = fixtureData();
    const s = woSummary(d.work_orders[0], d);
    assert.equal(s.value, 3500); // 50 x 70
    assert.equal(s.done, 3500); // min(50, 50) x 70
    assert.equal(s.progress, 100);
    assert.equal(s.billed, 3920);
    assert.equal(s.paid, 0);
    assert.equal(s.due, 3920);
    assert.equal(s.retention, 175);
    assert.equal(s.deduction, 35);
    assert.equal(s.milestones, 3);
    assert.equal(s.milestonesDone, 2);
  });

  test('clamps done at ordered quantity and aggregates all bills', () => {
    const wo = {
      id: 'wo-s',
      items: [
        { id: 'a', qty: 10, rate: 100 },
        { id: 'b', qty: 5, rate: 50 },
      ],
      milestones: [{ done: true }, { done: false }],
    };
    const data = {
      measurements: [
        { work_order_id: 'wo-s', wo_item_id: 'a', qty: 20 },
        { work_order_id: 'wo-s', wo_item_id: 'b', qty: 2 },
      ],
      transactions: [
        { id: 'b1', type: 'Sub Con Bill', work_order_id: 'wo-s', amount: 1200, settled_amount: 500, retention: 60, deduction: 12 },
        { id: 'b2', type: 'Sub Con Bill', work_order_id: 'wo-s', amount: 800, settled_amount: 300, retention: 40, deduction: 8 },
        { id: 'b3', type: 'Sub Con Bill', work_order_id: 'wo-other', amount: 999, settled_amount: 999, retention: 1, deduction: 1 },
      ],
    };
    const s = woSummary(wo, data);
    assert.equal(s.value, 1250); // 10*100 + 5*50
    assert.equal(s.done, 1100); // min(20,10)*100 + min(2,5)*50
    assert.equal(s.progress, 88); // 1100 / 1250 * 100
    assert.equal(s.billed, 2000);
    assert.equal(s.paid, 800);
    assert.equal(s.due, 1200);
    assert.equal(s.retention, 100);
    assert.equal(s.deduction, 20);
    assert.equal(s.milestones, 2);
    assert.equal(s.milestonesDone, 1);
  });

  test('progress is 0 when the work order has no value', () => {
    const wo = { id: 'z', items: [{ id: 'a', qty: 0, rate: 100 }] };
    const s = woSummary(wo, { measurements: [], transactions: [] });
    assert.equal(s.value, 0);
    assert.equal(s.done, 0);
    assert.equal(s.progress, 0);
    assert.equal(s.milestones, 0);
    assert.equal(s.milestonesDone, 0);
  });
});
