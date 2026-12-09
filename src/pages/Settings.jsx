import { useEffect, useRef, useState } from 'react';
import { Download, Upload, RotateCcw, Database, Save, Building2, HardDrive, ImagePlus, PenLine, Trash2, FolderKanban, ArrowLeftRight, Users } from 'lucide-react';
import { useData } from '../data/hooks.js';
import { db, updateRow, createRow, exportAll, importAll, resetDemoData } from '../data/db.js';
import { PageHeader, Section, Field, Loading } from '../components/ui.jsx';
import { TABLES } from '../data/tables.js';
import { todayISO } from '../utils/format.js';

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
      <div className={'img-preview' + (value ? ' has' : '')}>{value ? <img src={value} alt={label} /> : <Icon />}</div>
      <div className="img-info">
        <b>{label}</b>
        <small>{value ? 'Shown on your PDFs. Choose another to replace it.' : hint}</small>
        <div className="img-btns">
          <button type="button" className="btn btn-sm" onClick={() => input.current.click()}><ImagePlus /> {value ? 'Change' : 'Upload'}</button>
          {value && <button type="button" className="btn btn-sm btn-danger-ghost" onClick={() => onChange('')}><Trash2 /> Remove</button>}
        </div>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick} />
      </div>
    </div>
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
          <div className="set-logo">{company.logo ? <img src={company.logo} alt="" /> : <Building2 />}</div>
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
