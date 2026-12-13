// Scenario: per-project roster (opt-in worker_ids) ships with the demo seed.
//
// Loads the REAL src/data/db.js over the REAL localStore, resets the demo data
// and proves every seeded project carries a worker_ids array that matches the
// attendance rows generated for it. Also guards the schema + project-create
// call against a regression back to the old opt-out model.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { installBrowserShim, resetShim } from '../helpers/browser-shim.js';
import { loadLocalDb } from '../helpers/real-stores.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

describe('data flow: seeded per-project rosters (worker_ids)', () => {
  let dbModule;

  before(async () => {
    installBrowserShim();
    dbModule = await loadLocalDb();
    await dbModule.resetDemoData();
  });

  after(() => {
    resetShim();
  });

  test('every seeded project has a worker_ids array', async () => {
    const projects = await dbModule.db.list('projects');
    assert.equal(projects.length, 6);
    for (const p of projects) {
      assert.ok(
        Array.isArray(p.worker_ids),
        `project ${p.code} has a worker_ids array`,
      );
    }
  });

  test('rosters match the seeded attendance', async () => {
    const projects = await dbModule.db.list('projects');
    const attendance = await dbModule.db.list('attendance');

    for (const p of projects) {
      const att = attendance.filter((a) => a.project_id === p.id);
      if (att.length > 0) {
        const roster = [...new Set(p.worker_ids)].sort();
        const crew = [...new Set(att.map((a) => a.worker_id))].sort();
        assert.deepEqual(
          roster,
          crew,
          `project ${p.code} roster equals its attendance crew`,
        );
      } else {
        assert.deepEqual(
          p.worker_ids,
          [],
          `project ${p.code} with no attendance has an empty roster`,
        );
      }
    }
  });

  test('parties no longer carry removed_project_ids', async () => {
    const parties = await dbModule.db.list('parties');
    for (const p of parties) {
      assert.ok(
        !('removed_project_ids' in p),
        `party ${p.name} has no removed_project_ids field`,
      );
    }
  });

  test('schema + project creation declare the new model', () => {
    const schema = readFileSync(path.join(repoRoot, 'supabase/schema.sql'), 'utf8');
    const projectsPage = readFileSync(path.join(repoRoot, 'src/pages/Projects.jsx'), 'utf8');

    assert.match(
      schema,
      /alter table projects add column if not exists worker_ids jsonb/,
      'schema adds projects.worker_ids',
    );
    assert.match(
      schema,
      /alter table attendance add column if not exists note text/,
      'schema adds attendance.note',
    );
    assert.ok(
      !schema.includes('removed_project_ids'),
      'schema no longer declares removed_project_ids',
    );
    assert.match(
      projectsPage,
      /worker_ids:\s*\[\s*\]/,
      'new projects are created with worker_ids: []',
    );
  });
});
