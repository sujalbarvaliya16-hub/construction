import { useEffect, useRef, useState } from 'react';
import { Download, Upload, RotateCcw, Database, Save, Building2, HardDrive, ImagePlus, PenLine, Trash2, Check, ShieldCheck, FolderKanban, ArrowLeftRight, Users } from 'lucide-react';
import { useData } from '../data/hooks.js';
import { db, updateRow, createRow, exportAll, importAll, resetDemoData } from '../data/db.js';
import { PageHeader, Section, Field, Loading } from '../components/ui.jsx';
import { TABLES } from '../data/tables.js';
import { todayISO } from '../utils/format.js';
import { MODULES, staffRole } from '../data/access.js';
import { passwordStatus, setRolePassword } from '../data/storage/apiStore.js';

const FIELDS = [
  { key: 'name', label: 'Company name', required: true },
  { key: 'address', label: 'Address', type: 'textarea' },
  { key: 'phone', label: 'Phone', half: true },
  { key: 'gstin', label: 'GSTIN', half: true },
];


// Reads a picture, shrinks it (so it stays small in the database) and returns a data URL.
// PNG keeps a transparent background, which suits a logo or a signature on a white page.
function readImage(file, max) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Please choose an image file (PNG or JPG).'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read this image.')); };
    img.src = url;
  });
}

function ImageField({ label, hint, icon: Icon, value, max, onChange, onError }) {
  const input = useRef(null);
  async function pick(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try { onChange(await readImage(f, max)); } catch (err) { onError(err.message); }
  }
  return (
    <div className="img-field">
      <div className={'img-preview' + (value ? ' has' : '')}>{value ? <Check /> : <Icon />}</div>
      <div className="img-info">
        <b>{label}</b>
        <small className={value ? 'img-ok' : ''}>{value ? 'Uploaded successfully. It prints on your PDFs only.' : hint}</small>
        <div className="img-btns">
          <button type="button" className="btn btn-sm" onClick={() => input.current.click()}><ImagePlus /> {value ? 'Change' : 'Upload'}</button>
          {value && <button type="button" className="btn btn-sm btn-danger-ghost" onClick={() => onChange('')}><Trash2 /> Remove</button>}
        </div>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick} />
      </div>
    </div>
  );
}

function PasswordBox({ title, set, loading, setText, unsetText, offLabel, offAsk, onSave }) {
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  async function run(v) {
    setBusy(true);
    try { await onSave(v); setPw(''); } catch (e) { alert(e.message); } finally { setBusy(false); }
  }
  return (
    <div className="role-pass">
      <b>{title}</b>
      <small>{loading ? 'Checking…' : set ? setText : unsetText}</small>
      <div className="img-btns">
        <input className="input" type={show ? 'text' : 'password'} autoComplete="new-password" placeholder="New password (min. 6 characters)" value={pw} onChange={(e) => setPw(e.target.value)} style={{ maxWidth: 260 }} />
        <button type="button" className="btn btn-sm" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
        <button type="button" className="btn btn-sm btn-primary" disabled={busy || pw.length < 6} onClick={() => run(pw)}>{set ? 'Change' : 'Set'}</button>
        {set && <button type="button" className="btn btn-sm btn-danger-ghost" disabled={busy} onClick={() => confirm(offAsk) && run('')}>{offLabel}</button>}
      </div>
    </div>
  );
}

// Two roles: Admin (everything) and one more role with the modules the admin switches on.
function RolesCard({ company, onSave }) {
  const online = db.name === 'api';
  const staff = staffRole(company);
  const [name, setName] = useState(staff.name);
  const [mods, setMods] = useState(staff.modules);
  const [status, setStatus] = useState(null); // { admin, staff } — which passwords were chosen in the app
  const [note, setNote] = useState(null);
  useEffect(() => { if (online) passwordStatus().then(setStatus).catch(() => setStatus(null)); }, [online]);

  const toggle = (id) => setMods((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  const dirty = name !== staff.name || mods.join() !== staff.modules.join();
  async function save() {
    await onSave({ ...(company.roles || {}), staff: { name: name.trim() || 'Staff', modules: MODULES.map((m) => m.id).filter((id) => mods.includes(id)) } });
    setNote('Access saved');
    setTimeout(() => setNote(null), 2500);
  }
  async function savePassword(role, value) {
    const set = await setRolePassword(role, value); // throws with the server's message
    setStatus((st) => ({ ...(st || {}), [role]: set }));
    setNote(value ? 'Password saved' : role === 'staff' ? 'Login switched off' : 'Back to the server password');
    setTimeout(() => setNote(null), 2500);
  }

  return (
    <Section title="Roles & access" subtitle="Two roles: Admin sees everything; the second role sees only the modules you choose."
      actions={dirty ? <button className="btn btn-primary btn-sm" onClick={save}><Save /> Save access</button> : note ? <span className="pill good">{note}</span> : null}>
      <div className="role-row">
        <span className="set-ico"><ShieldCheck /></span>
        <div><b>Admin</b><small>Full access to every module, Settings and backups. Uses the main app password.</small></div>
        <span className="pill">Fixed</span>
      </div>

      <div className="role-row second">
        <span className="set-ico green"><Users /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <label className="role-name"><small>Second role name</small>
            <input className="input" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="role-mods">
            {MODULES.map((m) => (
              <label key={m.id} className={'role-mod' + (mods.includes(m.id) ? ' on' : '')}>
                <input type="checkbox" checked={mods.includes(m.id)} onChange={() => toggle(m.id)} /> {m.label}
              </label>
            ))}
          </div>
          <small className="muted">Settings is always admin-only. {mods.length === 0 && 'No module is on, so this role can sign in but sees nothing.'}</small>
        </div>
      </div>

      {online ? (
        <div className="role-passes">
          <PasswordBox title="Admin password" set={status?.admin} loading={status === null}
            setText="You chose this password in the app. The server's own APP_PASSWORD still works as a spare key."
            unsetText="Using the password saved on the server (APP_PASSWORD). Choose a new one here to change it."
            offLabel="Back to server password" offAsk="Go back to the password saved on the server?" onSave={(v) => savePassword('admin', v)} />
          <PasswordBox title={`${name || 'Staff'} password`} set={status?.staff} loading={status === null}
            setText="People who sign in with it get the access above."
            unsetText="No password yet, so this role cannot sign in."
            offLabel="Switch off" offAsk="Switch off sign-in for this role?" onSave={(v) => savePassword('staff', v)} />
        </div>
      ) : (
        <p className="muted" style={{ fontSize: 12.5, margin: '12px 0 0' }}>Passwords and roles work when the app is connected to the online server (the live site). In this-browser mode everyone is the admin.</p>
      )}
    </Section>
  );
}

export default function Settings() {
  const { data } = useData(TABLES);
  const [company, setCompany] = useState(null);
  const [msg, setMsg] = useState(null);
  const file = useRef(null);

  useEffect(() => { if (data) setCompany(data.company[0] || {}); }, [data]);
  if (!data || !company) return <Loading />;

  const flash = (m) => { setMsg(m); setTimeout(() => setMsg(null), 2500); };
  const size = Math.round(TABLES.reduce((s, t) => s + (localStorage.getItem('bl.db.' + t)?.length || 0), 0) / 1024);

  async function saveCompany() {
    if (!company.name) return;
    if (company.id) await updateRow('company', company.id, company);
    else await createRow('company', company);
    flash('Company details saved');
  }

  // Pictures are saved at once, so they are never lost if Save is forgotten.
  async function saveImage(key, value) {
    const next = { ...company, [key]: value };
    setCompany(next);
    if (next.id) await updateRow('company', next.id, { [key]: value });
    else { const row = await createRow('company', next); setCompany(row || next); }
    flash(value ? 'Picture saved' : 'Picture removed');
  }

  async function saveRoles(roles) {
    setCompany({ ...company, roles });
    if (company.id) await updateRow('company', company.id, { roles });
    else { const row = await createRow('company', { ...company, roles }); setCompany(row || { ...company, roles }); }
  }

  async function backup() {
    const all = await exportAll();
    const blob = new Blob([JSON.stringify(all, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `construction-backup-${todayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function restore(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const json = JSON.parse(await f.text());
      if (!json.projects || !json.transactions) throw new Error('This does not look like a backup from this app.');
      if (!confirm('Replace ALL current data with this backup?')) return;
      await importAll(json);
      flash('Backup restored');
    } catch (err) {
      alert('Could not restore: ' + err.message);
    }
  }

  return (
    <div className="page" style={{ maxWidth: 900 }}>
      <PageHeader title="Settings" subtitle="Company details and your data." />

      <Section title="Company" subtitle="Shown on reports, exports and printed PDFs" actions={<button className="btn btn-primary btn-sm" onClick={saveCompany}><Save /> Save</button>}>
        <div className="set-company">
          <div className="set-logo"><Building2 /></div>
          <div>
            <b>{company.name || 'Your company'}</b>
            <span>{[company.phone, company.gstin && `GSTIN ${company.gstin}`].filter(Boolean).join(' · ') || 'Add phone and GSTIN below'}</span>
          </div>
        </div>
        <div className="form-grid">
          {FIELDS.map((f) => <Field key={f.key} field={f} value={company[f.key]} onChange={(v) => setCompany({ ...company, [f.key]: v })} />)}
        </div>
        <div className="img-fields">
          <ImageField label="Company logo" hint="Printed at the top of invoices, bills and reports." icon={Building2} max={400} value={company.logo}
            onChange={(v) => saveImage('logo', v)} onError={(m) => alert(m)} />
          <ImageField label="Signature" hint="Printed above “Authorised Signatory” on invoices and vouchers." icon={PenLine} max={500} value={company.signature}
            onChange={(v) => saveImage('signature', v)} onError={(m) => alert(m)} />
        </div>
      </Section>

      <RolesCard company={company} onSave={saveRoles} />

      <Section title="Your data" subtitle={db.name === 'local' ? 'Saved in this browser only. Download a backup to keep it safe or move it.' : 'Saved online and kept on this device for speed.'}>
        <div className="set-stats">
          <div className="set-stat"><span className="set-ico"><Database /></span><div><small>Saved in</small><b>{db.name === 'local' ? 'This browser' : 'Online database'}</b></div></div>
          {db.name === 'local' && <div className="set-stat"><span className="set-ico"><HardDrive /></span><div><small>Space used</small><b>{size.toLocaleString('en-IN')} KB <em>of ~5,000</em></b></div></div>}
          <div className="set-stat"><span className="set-ico"><FolderKanban /></span><div><small>Projects</small><b>{data.projects.length}</b></div></div>
          <div className="set-stat"><span className="set-ico"><ArrowLeftRight /></span><div><small>Transactions</small><b>{data.transactions.length.toLocaleString('en-IN')}</b></div></div>
          <div className="set-stat"><span className="set-ico"><Users /></span><div><small>Parties</small><b>{data.parties.length}</b></div></div>
        </div>

        <div className="set-actions">
          <button className="set-action" onClick={backup}>
            <span className="set-ico green"><Download /></span>
            <span><b>Download backup</b><small>Save all data as one file on this computer</small></span>
          </button>
          <button className="set-action" onClick={() => file.current.click()}>
            <span className="set-ico"><Upload /></span>
            <span><b>Restore from backup</b><small>Replace the data with a backup file</small></span>
          </button>
          {db.name === 'local' && (
            <button className="set-action danger" onClick={async () => { if (confirm('Replace all data with fresh demo data? Your changes will be lost.')) { await resetDemoData(); flash('Demo data reloaded'); } }}>
              <span className="set-ico red"><RotateCcw /></span>
              <span><b>Reset to demo data</b><small>Start again with the sample projects</small></span>
            </button>
          )}
          <input ref={file} type="file" accept="application/json" hidden onChange={restore} />
        </div>
      </Section>
      {msg && <div className="toast">{msg}</div>}
    </div>
  );
}
