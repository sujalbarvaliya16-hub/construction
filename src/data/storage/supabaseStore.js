// Supabase implementation of the data store. Turned on with VITE_DATA_SOURCE=supabase.
// Tables come from supabase/schema.sql.
import { createClient } from '@supabase/supabase-js';

let client = null;
function sb() {
  if (!client) {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env');
    client = createClient(url, key);
  }
  return client;
}

function check({ data, error }) {
  if (error) throw Object.assign(new Error(error.message), { status: error.code ? 400 : undefined });
  return data;
}

// Supabase returns at most 1000 rows per request, so page through big tables.
async function listAll(table) {
  const pageSize = 1000;
  let from = 0;
  let all = [];
  for (;;) {
    const page = check(await sb().from(table).select('*').range(from, from + pageSize - 1));
    all = all.concat(page);
    if (page.length < pageSize) return all;
    from += pageSize;
  }
}

export const supabaseStore = {
  name: 'supabase',

  list: listAll,

  async get(table, id) {
    return check(await sb().from(table).select('*').eq('id', id).maybeSingle());
  },

  async insert(table, row) {
    return check(await sb().from(table).insert(row).select().single());
  },

  async update(table, id, patch) {
    return check(await sb().from(table).update(patch).eq('id', id).select().single());
  },

  async remove(table, id) {
    check(await sb().from(table).delete().eq('id', id));
  },

  async replaceAll(table, rows) {
    check(await sb().from(table).delete().not('id', 'is', null));
    for (let i = 0; i < rows.length; i += 500) {
      check(await sb().from(table).insert(rows.slice(i, i + 500)));
    }
  },

  async isEmpty() {
    const { count, error } = await sb().from('projects').select('id', { count: 'exact', head: true });
    if (error) throw Object.assign(new Error(error.message), { status: error.code ? 400 : undefined });
    return !count;
  },

  async clear() {
    throw new Error('Clearing all data is disabled for Supabase.');
  },
};
