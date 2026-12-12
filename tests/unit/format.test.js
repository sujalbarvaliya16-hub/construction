// Unit tests for src/utils/format.js — every exported formatter, its supported
// input types and the null / empty / edge behaviour.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  money,
  moneyShort,
  number,
  percent,
  date,
  monthLabel,
  formatValue,
  formatCard,
  todayISO,
} from '../../src/utils/format.js';
import { TODAY } from '../helpers/fixtures.js';
import { freezeDate } from '../helpers/clock.js';

describe('format.money', () => {
  test('integer amounts use Indian grouping without decimals', () => {
    assert.equal(money(1234), '₹1,234');
    assert.equal(money(100000), '₹1,00,000');
    assert.equal(money(0), '₹0');
  });

  test('fractional amounts are shown with two decimals', () => {
    assert.equal(money(1234.5), '₹1,234.50');
    assert.equal(money(194041.75), '₹1,94,041.75');
    assert.equal(money(0.5), '₹0.50');
  });

  test('negative amounts use the unicode minus sign', () => {
    assert.equal(money(-1234.5), '−₹1,234.50');
    assert.equal(money(-1), '−₹1');
  });

  test('null / undefined / empty string render a dash', () => {
    assert.equal(money(null), '—');
    assert.equal(money(undefined), '—');
    assert.equal(money(''), '—');
  });
});

describe('format.moneyShort', () => {
  test('shows the full amount (never abbreviated)', () => {
    assert.equal(moneyShort(27800), '₹27,800');
    assert.equal(moneyShort(194041.75), '₹1,94,041.75');
  });

  test('coerces falsy / missing values to zero', () => {
    assert.equal(moneyShort(null), '₹0');
    assert.equal(moneyShort(undefined), '₹0');
    assert.equal(moneyShort(''), '₹0');
    assert.equal(moneyShort(0), '₹0');
  });

  test('keeps negative sign', () => {
    assert.equal(moneyShort(-5), '−₹5');
  });
});

describe('format.number', () => {
  test('groups integers and trims trailing zeros', () => {
    assert.equal(number(100000), '1,00,000');
    assert.equal(number(1000), '1,000');
    assert.equal(number(0), '0');
    assert.equal(number(1234.5), '1,234.5');
  });

  test('null / undefined / empty string render a dash', () => {
    assert.equal(number(null), '—');
    assert.equal(number(undefined), '—');
    assert.equal(number(''), '—');
  });
});

describe('format.percent', () => {
  test('rounds to one decimal place and appends %', () => {
    assert.equal(percent(12.345), '12.3%');
    assert.equal(percent(12.36), '12.4%');
    assert.equal(percent(50), '50%');
    assert.equal(percent(0), '0%');
  });

  test('null / undefined / NaN render a dash', () => {
    assert.equal(percent(null), '—');
    assert.equal(percent(undefined), '—');
    assert.equal(percent(NaN), '—');
  });
});

describe('format.date', () => {
  test('formats a date-only string the same as a full ISO string', () => {
    assert.equal(date('2026-12-04'), '04 Dec 2026');
    assert.equal(date('2026-12-04T10:30:00.000Z'), '04 Dec 2026');
  });

  test('missing values render a dash', () => {
    assert.equal(date(''), '—');
    assert.equal(date(null), '—');
    assert.equal(date(undefined), '—');
  });

  test('a two-part string is not guarded for the day (actual behaviour)', () => {
    // The function only checks for year and month, so a missing day leaks "undefined".
    assert.equal(date('2026-12'), 'undefined Dec 2026');
    assert.equal(date('2026'), '2026');
  });
});

describe('format.monthLabel', () => {
  test('formats YYYY-MM as short month + 2-digit year', () => {
    assert.equal(monthLabel('2026-06'), 'Jun 26');
    assert.equal(monthLabel('2026-01'), 'Jan 26');
    assert.equal(monthLabel('2026-12'), 'Dec 26');
  });
});

describe('format.formatValue', () => {
  test('dispatches on type', () => {
    assert.equal(formatValue(100, 'money'), '₹100');
    assert.equal(formatValue(1000, 'number'), '1,000');
    assert.equal(formatValue(50, 'percent'), '50%');
    assert.equal(formatValue('2026-12-04', 'date'), '04 Dec 2026');
  });

  test('default branch stringifies non-empty values', () => {
    assert.equal(formatValue('hello', 'text'), 'hello');
    assert.equal(formatValue('hello'), 'hello');
    assert.equal(formatValue(0, 'text'), '0');
    assert.equal(formatValue(0), '0');
  });

  test('default branch renders empty values as a dash', () => {
    assert.equal(formatValue(null, 'text'), '—');
    assert.equal(formatValue(undefined), '—');
    assert.equal(formatValue('', 'text'), '—');
  });
});

describe('format.formatCard', () => {
  test('money and percent keep their formatter', () => {
    assert.equal(formatCard(1000, 'money'), '₹1,000');
    assert.equal(formatCard(50, 'percent'), '50%');
  });

  test('every other type (including date) falls back to number', () => {
    assert.equal(formatCard(1000, 'number'), '1,000');
    assert.equal(formatCard(1000, 'date'), '1,000');
    assert.equal(formatCard(1000, 'text'), '1,000');
  });
});

describe('format.todayISO', () => {
  test('always looks like YYYY-MM-DD', () => {
    assert.match(todayISO(), /^\d{4}-\d{2}-\d{2}$/);
  });

  test('equals the local date when the clock is frozen', (t) => {
    freezeDate(t, TODAY);
    assert.equal(todayISO(), TODAY);
  });
});
