// Shriji Construction API (deploy on Render).
// Stores every app table in Supabase Postgres as JSON rows, so the frontend can keep
// the same data shape it uses in the browser. Without DATABASE_URL it keeps data in memory
// (handy for a quick local test; nothing is saved).
import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import pg from 'pg';

const {
  PORT = 4100,
  DATABASE_URL,
  APP_PASSWORD,
  AUTH_SECRET,
  CORS_ORIGIN = '*',
  TOKEN_DAYS = '30',
} = process.env;

if (!APP_PASSWORD || !AUTH_SECRET) {
  console.error('Set APP_PASSWORD and AUTH_SECRET in the environment (see .env.example).');
  process.exit(1);
}

// Same table list as src/data/tables.js. Anything else is refused.
const TABLES = new Set([
  'company', 'users', 'parties', 'projects', 'cost_codes', 'bank_accounts', 'transactions', 'tasks', 'progress_entries',
  'measurements', 'materials', 'material_requests', 'purchase_orders', 'material_receipts', 'material_usage', 'attendance',
  'inspections', 'payment_requests', 'work_orders', 'library_items', 'delete_logs',
]);

// ---------------- storage ----------------
function memoryStore() {
  const t = new Map();
  const rows = (name) => (t.has(name) ? t.get(name) : t.set(name, []).get(name));
  return {
    kind: 'memory',
    async init() {},
    async list(name) { return rows(name); },
    async get(name, id) { return rows(name).find((r) => r.id === id) || null; },
    async insert(name, row) { t.set(name, [...rows(name).filter((r) => r.id !== row.id), row]); return row; },
    async update(name, id, patch) {
      const r = rows(name).find((x) => x.id === id);
      if (!r) return null;
      Object.assign(r, patch, { id });
      return r;
    },
    async remove(name, id) { t.set(name, rows(name).filter((r) => r.id !== id)); },
    async replaceAll(name, list) { t.set(name, list); },
    async count(name) { return rows(name).length; },
  };
}

function postgresStore(url) {
  const pool = new pg.Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false }, // Supabase needs SSL
    max: 5,
  });
  const q = (sql, params) => pool.query(sql, params);
  return {
    kind: 'postgres',
    async init() {
      // One table holds every app table: (tbl, id) → data. seq keeps the insert order.
      await q(`create table if not exists app_rows (
        tbl text not null,
        id text not null,
        seq bigserial,
        data jsonb not null,
        updated_at timestamptz not null default now(),
        primary key (tbl, id)
      )`);
      await q('create index if not exists app_rows_tbl_seq on app_rows (tbl, seq)');
      // Only this server reads the table; block the public API roles.
      await q('alter table app_rows enable row level security');
    },
    async list(name) {
      const r = await q('select data from app_rows where tbl = $1 order by seq', [name]);
      return r.rows.map((x) => x.data);
    },
    async get(name, id) {
      const r = await q('select data from app_rows where tbl = $1 and id = $2', [name, id]);
      return r.rows[0]?.data || null;
    },
    async insert(name, row) {
      await q('insert into app_rows (tbl, id, data) values ($1, $2, $3) on conflict (tbl, id) do update set data = excluded.data, updated_at = now()', [name, row.id, row]);
      return row;
    },
    async update(name, id, patch) {
      const r = await q(
        "update app_rows set data = data || $3::jsonb || jsonb_build_object('id', $2::text), updated_at = now() where tbl = $1 and id = $2 returning data",
        [name, id, JSON.stringify(patch)]
      );
      return r.rows[0]?.data || null;
    },
    async remove(name, id) {
      await q('delete from app_rows where tbl = $1 and id = $2', [name, id]);
    },
    async replaceAll(name, list) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        await c.query('delete from app_rows where tbl = $1', [name]);
        for (let i = 0; i < list.length; i += 500) {
          const chunk = list.slice(i, i + 500);
          const vals = [];
          const params = [];
          chunk.forEach((row, k) => {
            params.push(name, String(row.id), JSON.stringify(row));
            vals.push(`($${k * 3 + 1}, $${k * 3 + 2}, $${k * 3 + 3}::jsonb)`);
          });
          await c.query(`insert into app_rows (tbl, id, data) values ${vals.join(',')}`, params);
        }
        await c.query('commit');
      } catch (e) {
        await c.query('rollback');
        throw e;
      } finally {
        c.release();
      }
    },
    async count(name) {
      const r = await q('select count(*)::int as n from app_rows where tbl = $1', [name]);
      return r.rows[0].n;
    },
  };
}

const store = DATABASE_URL ? postgresStore(DATABASE_URL) : memoryStore();

// ---------------- login token ----------------
// A signed "expires-at" stamp. No user table yet: one shared app password.
const sign = (s) => crypto.createHmac('sha256', AUTH_SECRET).update(s).digest('base64url');
function makeToken() {
  const exp = String(Date.now() + Number(TOKEN_DAYS) * 864e5);
  return `${exp}.${sign(exp)}`;
}
function validToken(token) {
  const [exp, sig] = String(token || '').split('.');
  if (!exp || !sig) return false;
  const good = sign(exp);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return false;
  return Number(exp) > Date.now();
}
function samePassword(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

// ---------------- app ----------------
const app = express();
app.disable('x-powered-by');
const origins = CORS_ORIGIN.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
app.use(cors({ origin: origins.includes('*') ? true : origins }));
app.use(express.json({ limit: '25mb' }));

app.get('/', (_req, res) => res.json({ app: 'Shriji Construction API', ok: true }));
app.get('/api/health', async (_req, res) => {
  try {
    await store.count('projects');
    res.json({ ok: true, store: store.kind });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

// Slow down password guessing: 10 tries per 15 minutes per IP.
const tries = new Map();
app.post('/api/login', (req, res) => {
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress;
  const now = Date.now();
  const t = (tries.get(ip) || []).filter((x) => now - x < 15 * 60e3);
  if (t.length >= 10) return res.status(429).json({ error: 'Too many tries. Wait 15 minutes.' });
  if (!samePassword(req.body?.password || '', APP_PASSWORD)) {
    tries.set(ip, [...t, now]);
    return res.status(401).json({ error: 'Wrong password' });
  }
  tries.delete(ip);
  res.json({ token: makeToken() });
});

const api = express.Router();
api.use((req, res, next) => {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!validToken(token)) return res.status(401).json({ error: 'Please log in' });
  next();
});
api.param('table', (req, res, next, table) => (TABLES.has(table) ? next() : res.status(404).json({ error: `Unknown table ${table}` })));
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e); res.status(500).json({ error: e.message }); });

api.get('/empty', wrap(async (_req, res) => res.json({ empty: (await store.count('projects')) === 0 && (await store.count('company')) === 0 })));
api.get('/:table', wrap(async (req, res) => res.json(await store.list(req.params.table))));
api.get('/:table/:id', wrap(async (req, res) => res.json(await store.get(req.params.table, req.params.id))));
api.post('/:table', wrap(async (req, res) => {
  const row = { id: crypto.randomUUID(), ...req.body };
  row.id = String(row.id);
  res.status(201).json(await store.insert(req.params.table, row));
}));
api.patch('/:table/:id', wrap(async (req, res) => {
  const { id: _ignore, ...patch } = req.body || {};
  const r = await store.update(req.params.table, req.params.id, patch);
  r ? res.json(r) : res.status(404).json({ error: 'Not found' });
}));
api.delete('/:table/:id', wrap(async (req, res) => {
  await store.remove(req.params.table, req.params.id);
  res.status(204).end();
}));
api.put('/:table', wrap(async (req, res) => {
  if (!Array.isArray(req.body)) return res.status(400).json({ error: 'Send an array of rows' });
  const rows = req.body.map((r) => ({ ...r, id: String(r.id || crypto.randomUUID()) }));
  await store.replaceAll(req.params.table, rows);
  res.json({ count: rows.length });
}));
app.use('/api/t', api);

store.init()
  .then(() => app.listen(PORT, () => console.log(`API on :${PORT} · store: ${store.kind}`)))
  .catch((e) => {
    console.error('Could not connect to the database:', e.message);
    process.exit(1);
  });
