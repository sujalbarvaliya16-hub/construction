// Backend (Render) implementation of the data store. Turned on with VITE_DATA_SOURCE=api.
// The backend keeps the data in Supabase Postgres; the database password never reaches the browser.
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');
const TOKEN_KEY = 'bl.token';
const ROLE_KEY = 'bl.role';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
// 'admin' or 'staff'. Without an online login (this-browser mode) everyone is the admin.
export const getRole = () => localStorage.getItem(ROLE_KEY) || 'admin';
export function logout() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(ROLE_KEY);
  window.dispatchEvent(new Event('bl:logout'));
}

export const API_URL = BASE;

export async function login(password) {
  if (!BASE) throw new Error('VITE_API_URL is not set in Vercel. Add it, then redeploy.');
  const r = await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `Login failed (${r.status})`);
  localStorage.setItem(TOKEN_KEY, body.token);
  localStorage.setItem(ROLE_KEY, body.role || 'admin');
  return true;
}

async function post(path, body) {
  if (!BASE) throw new Error('VITE_API_URL is not set in Vercel. Add it, then redeploy.');
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `Failed (${r.status})`);
  return data;
}
// Forgot password: the server emails a one-time link to the owner's address. Returns the masked address.
export async function forgotPassword() {
  return (await post('/api/forgot', {})).sentTo;
}
// From the emailed link: set a new admin password, which also signs in.
export async function resetPassword(token, password) {
  const body = await post('/api/reset', { token, password });
  localStorage.setItem(TOKEN_KEY, body.token);
  localStorage.setItem(ROLE_KEY, body.role || 'admin');
  return true;
}

async function call(method, path, body) {
  if (!BASE) throw new Error('VITE_API_URL is not set');
  const r = await fetch(`${BASE}/api/t${path}`, {
    method,
    headers: { Authorization: `Bearer ${getToken() || ''}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) {
    logout();
    throw Object.assign(new Error('Please log in'), { status: 401 });
  }
  if (r.status === 204) return null;
  const data = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(data?.error || `Server error ${r.status}`), { status: r.status });
  return data;
}

// Admin only: which passwords were chosen in the app ({ admin, staff }), and set / change / clear one.
// Clearing the staff password switches that login off; clearing the admin one goes back to the server's APP_PASSWORD.
export const passwordStatus = () => call('GET', '/_passwords');
export const setRolePassword = (role, password) => call('PUT', `/_password/${role}`, { password }).then((r) => r.set);

const enc = encodeURIComponent;

export const apiStore = {
  name: 'api',
  list: (table) => call('GET', `/${table}`),
  get: (table, id) => call('GET', `/${table}/${enc(id)}`),
  insert: (table, row) => call('POST', `/${table}`, row),
  update: (table, id, patch) => call('PATCH', `/${table}/${enc(id)}`, patch),
  remove: (table, id) => call('DELETE', `/${table}/${enc(id)}`),
  replaceAll: (table, rows) => call('PUT', `/${table}`, rows),
  async isEmpty() {
    return (await call('GET', '/empty')).empty;
  },
  async clear() {
    throw new Error('Clearing all data is disabled on the server.');
  },
};
