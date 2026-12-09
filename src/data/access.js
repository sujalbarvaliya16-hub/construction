// Two roles: Admin (everything, fixed) and one more role (called "Staff" by default) whose
// modules the admin chooses in Settings → Roles & access. The choice is kept on the company row.
import { useData } from './hooks.js';
import { db } from './db.js';
import { getRole } from './storage/apiStore.js';

export const MODULES = [
  { id: 'dashboard', label: 'Dashboard', path: '/dashboard' },
  { id: 'reports', label: 'Report', path: '/reports' },
  { id: 'projects', label: 'Project', path: '/projects' },
  { id: 'finance', label: 'Finance', path: '/finance' },
  { id: 'payroll', label: 'Payroll', path: '/team' },
  { id: 'materials', label: 'Material', path: '/materials' },
  { id: 'library', label: 'Library', path: '/library' },
  { id: 'deletelogs', label: 'Delete Logs', path: '/delete-logs' },
];
// Settings is always admin-only, so it is not in the list above.
export const DEFAULT_STAFF = { name: 'Staff', modules: ['dashboard', 'reports', 'projects', 'finance', 'payroll', 'materials', 'library'] };

export const staffRole = (company) => ({ ...DEFAULT_STAFF, ...(company?.roles?.staff || {}) });

export const moduleOfPath = (pathname) => MODULES.find((m) => pathname === m.path || pathname.startsWith(m.path + '/'))?.id || (pathname.startsWith('/settings') ? 'settings' : null);

// { role, roleName, can(moduleId), firstPath }
export function useAccess() {
  const { data } = useData(['company']);
  const company = data?.company?.[0];
  const role = db.name === 'api' ? getRole() : 'admin';
  const staff = staffRole(company);
  const can = (id) => (role === 'admin' ? true : id !== 'settings' && staff.modules.includes(id));
  const first = MODULES.find((m) => can(m.id));
  return { role, roleName: role === 'admin' ? 'Admin' : staff.name || 'Staff', can, firstPath: first?.path || null, ready: !!data };
}
