// Deterministic clock helpers for node:test.
// Dates are built with `new Date(y, m - 1, d, 12)` (local noon) so the tests do
// not change meaning when the machine's timezone changes.

function toLocalDate(input) {
  if (input instanceof Date) return input;
  if (input && typeof input === 'object') {
    const y = Number(input.y ?? input.year);
    const m = Number(input.m ?? input.month ?? 1);
    const d = Number(input.d ?? input.day ?? 1);
    return new Date(y, m - 1, d, 12);
  }
  const text = String(input);
  // A date-only string (YYYY-MM-DD) is parsed by hand to stay timezone-independent.
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (dateOnly) return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 12);
  // Anything with an explicit time (ISO timestamp) is taken verbatim.
  return new Date(text);
}

// Freeze Date inside a test. Usage:
//   const t = test('...', (t) => { freezeDate(t, '2026-06-15'); ... });
export function freezeDate(t, isoOrDate) {
  const now = toLocalDate(isoOrDate);
  t.mock.timers.enable({ apis: ['Date'], now: now.getTime() });
  t.after(() => t.mock.timers.reset());
  return now;
}

export { toLocalDate };
