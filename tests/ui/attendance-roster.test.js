// Static-source checks for the project-wise opt-in worker roster, absence notes,
// and remove-from-project flow in the attendance sheet.
//
// Attendance.jsx pulls in browser-only modules (db.js → storage/apiStore.js) and
// React components, so it cannot be imported under Node. These assertions parse
// the source text instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(here, '../../src');
const read = (rel) => readFileSync(path.join(SRC, rel), 'utf8');

const attendanceSrc = read('components/Attendance.jsx');

test('attendance uses a project-wise opt-in roster keyed on worker_ids', () => {
  assert.ok(attendanceSrc.includes('Array.isArray('), 'expected Array.isArray roster detection');
  assert.ok(attendanceSrc.includes('worker_ids'), 'expected worker_ids roster field');
});

test('attendance no longer uses the opt-out removed_project_ids model', () => {
  assert.ok(!attendanceSrc.includes('removed_project_ids'), 'removed_project_ids must be gone');
});

test('attendance has the staff picker drawer, absence modal, and note persistence', () => {
  assert.ok(attendanceSrc.includes('Select site staff payroll'), 'expected picker drawer title');
  assert.ok(attendanceSrc.includes('Drawer'), 'expected Drawer import/use');
  assert.ok(attendanceSrc.includes('Modal'), 'expected Modal import/use');
  assert.ok(attendanceSrc.includes("status: 'Absent'"), 'expected absent status write');
  assert.ok(attendanceSrc.includes('note'), 'expected note field handling');
});

test('attendance exposes a Select staff toolbar action', () => {
  assert.ok(attendanceSrc.includes('Select staff'), 'expected Select staff button label');
});
