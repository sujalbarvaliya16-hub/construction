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
  // Forgot password: the reset link is emailed (through Resend) to RESET_EMAIL only.
  RESEND_API_KEY,
  RESET_EMAIL,
  MAIL_FROM = 'Shriji Construction <onboarding@resend.dev>',
  APP_URL, // the site address used in the emailed link, e.g. https://www.shrijiconstructions.in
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
// A signed "expires-at + role" stamp. Two roles: "admin" (full access) and "staff" (the second role,
// limited to the modules the admin switched on). The admin password is APP_PASSWORD; the staff password
// is set by the admin inside the app and kept here only as a salted hash.
const sign = (s) => crypto.createHmac('sha256', AUTH_SECRET).update(s).digest('base64url');
function makeToken(role) {
  const exp = String(Date.now() + Number(TOKEN_DAYS) * 864e5);
  return `${exp}.${role}.${sign(`${exp}.${role}`)}`;
}
// Returns the role for a good token, or null.
function roleOfToken(token) {
  const [exp, role, sig] = String(token || '').split('.');
  if (!exp || !role || !sig || !['admin', 'staff'].includes(role)) return null;
  const good = sign(`${exp}.${role}`);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  return Number(exp) > Date.now() ? role : null;
}
function samePassword(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}
// Staff password: scrypt hash with a random salt, kept in a private table that the API never lists.
const hashPassword = (pw, salt = crypto.randomBytes(16).toString('hex')) => ({ salt, hash: crypto.scryptSync(String(pw), salt, 32).toString('hex') });
async function storedPasswordMatches(role, pw) {
  const rec = await store.get('_auth', role);
  if (!rec?.hash) return false;
  const { hash } = hashPassword(pw, rec.salt);
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(rec.hash));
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

function wrapAsync(fn) { return (req, res) => fn(req, res).catch((e) => { console.error(e); res.status(500).json({ error: e.message }); }); }

// Slow down password guessing: 10 tries per 15 minutes per IP.
const tries = new Map();
app.post('/api/login', wrapAsync(async (req, res) => {
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress;
  const now = Date.now();
  const t = (tries.get(ip) || []).filter((x) => now - x < 15 * 60e3);
  if (t.length >= 10) return res.status(429).json({ error: 'Too many tries. Wait 15 minutes.' });
  const pw = req.body?.password || '';
  let role = null;
  // APP_PASSWORD always works as the admin recovery key, even after the admin picks a new password in Settings.
  if (samePassword(pw, APP_PASSWORD) || (pw && (await storedPasswordMatches('admin', pw)))) role = 'admin';
  else if (pw && (await storedPasswordMatches('staff', pw))) role = 'staff';
  if (!role) {
    tries.set(ip, [...t, now]);
    return res.status(401).json({ error: 'Wrong password' });
  }
  tries.delete(ip);
  res.json({ token: makeToken(role), role });
}));

// ---------------- forgot password ----------------
// "Forgot password" emails a one-time link (valid 30 minutes) to RESET_EMAIL, never to an address typed
// on the page. Opening it sets a new admin password (kept as a salted hash), which signs you in.
const RESET_MINUTES = 30;
const resetAsks = [];
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const maskEmail = (e) => String(e).replace(/^(.{2})[^@]*(.{0,2}@)/, (_, a, b) => a + '•••••' + b);
function siteUrl(req) {
  if (APP_URL) return APP_URL.replace(/\/+$/, '');
  const o = String(req.headers.origin || '').replace(/\/+$/, '');
  if (o && (origins.includes(o) || origins.includes('*'))) return o;
  return origins.find((x) => x !== '*' && !/localhost/.test(x)) || '';
}
async function sendMail({ subject, html, text }) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: MAIL_FROM, to: [RESET_EMAIL], subject, html, text }),
  });
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new Error(`Email not sent: ${body.message || r.status}`);
  }
}
app.post('/api/forgot', wrapAsync(async (req, res) => {
  if (!RESEND_API_KEY || !RESET_EMAIL) return res.status(503).json({ error: 'Password reset by email is not set up on the server yet.' });
  const now = Date.now();
  while (resetAsks.length && now - resetAsks[0] > 15 * 60e3) resetAsks.shift();
  if (resetAsks.length >= 3) return res.status(429).json({ error: 'A reset email was sent a moment ago. Check the inbox (and spam), or wait 15 minutes.' });
  resetAsks.push(now);
  const site = siteUrl(req);
  if (!site) return res.status(500).json({ error: 'Set APP_URL on the server.' });
  const token = crypto.randomBytes(32).toString('base64url');
  await store.insert('_auth', { id: 'reset', hash: sha(token), exp: now + RESET_MINUTES * 60e3 });
  const link = `${site}/?reset=${token}`;
  await sendMail({
    subject: 'Reset your Shriji Construction password',
    text: `Someone asked to reset the Shriji Construction app password.\n\nSet a new password here (the link works once, for ${RESET_MINUTES} minutes):\n${link}\n\nIf this was not you, ignore this email; the password stays the same.`,
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111;max-width:480px">
      <h2 style="margin:0 0 12px">Reset your password</h2>
      <p>Someone asked to reset the <b>Shriji Construction</b> app password.</p>
      <p><a href="${link}" style="display:inline-block;background:#6d4aff;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:bold">Set a new password</a></p>
      <p style="color:#555;font-size:13px">The link works once, for ${RESET_MINUTES} minutes. If this was not you, ignore this email; the password stays the same.</p>
    </div>`,
  });
  res.json({ ok: true, sentTo: maskEmail(RESET_EMAIL) });
}));
app.post('/api/reset', wrapAsync(async (req, res) => {
  const token = String(req.body?.token || '');
  const pw = String(req.body?.password || '');
  const rec = await store.get('_auth', 'reset');
  const ok = token && rec?.hash && rec.exp > Date.now()
    && crypto.timingSafeEqual(Buffer.from(sha(token)), Buffer.from(rec.hash));
  if (!ok) return res.status(400).json({ error: 'This reset link has expired or was already used. Ask for a new one.' });
  if (pw.length < 6) return res.status(400).json({ error: 'Use at least 6 characters' });
  if (await storedPasswordMatches('staff', pw)) return res.status(400).json({ error: 'Pick a password different from the second role\'s' });
  await store.insert('_auth', { id: 'admin', ...hashPassword(pw) });
  await store.remove('_auth', 'reset');
  res.json({ token: makeToken('admin'), role: 'admin' });
}));

const api = express.Router();
api.use((req, res, next) => {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const role = roleOfToken(token);
  if (!role) return res.status(401).json({ error: 'Please log in' });
  req.role = role;
  // Staff can work in the modules the admin allows, but cannot change company settings or replace whole tables.
  if (role === 'staff' && req.method !== 'GET' && (req.method === 'PUT' || req.path.split('/')[1] === 'company')) {
    return res.status(403).json({ error: 'Only an admin can do this' });
  }
  next();
});
api.param('table', (req, res, next, table) => (TABLES.has(table) ? next() : res.status(404).json({ error: `Unknown table ${table}` })));
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error(e); res.status(500).json({ error: e.message }); });

// Admin only: set, change or switch off the staff password.
const adminOnly = (req, res, next) => (req.role === 'admin' ? next() : res.status(403).json({ error: 'Only an admin can do this' }));
api.get('/_passwords', adminOnly, wrap(async (_req, res) => res.json({
  admin: !!(await store.get('_auth', 'admin'))?.hash,
  staff: !!(await store.get('_auth', 'staff'))?.hash,
})));
api.put('/_password/:role', adminOnly, wrap(async (req, res) => {
  const role = req.params.role;
  if (!['admin', 'staff'].includes(role)) return res.status(404).json({ error: 'Unknown role' });
  const pw = String(req.body?.password || '');
  if (!pw) {
    // Empty: staff login off; admin falls back to the APP_PASSWORD set on the server.
    await store.remove('_auth', role);
    return res.json({ set: false });
  }
  if (pw.length < 6) return res.status(400).json({ error: 'Use at least 6 characters' });
  const other = role === 'admin' ? 'staff' : 'admin';
  if ((await storedPasswordMatches(other, pw)) || (role === 'staff' && samePassword(pw, APP_PASSWORD))) {
    return res.status(400).json({ error: 'Admin and the second role need different passwords' });
  }
  await store.insert('_auth', { id: role, ...hashPassword(pw) });
  res.json({ set: true });
}));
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
