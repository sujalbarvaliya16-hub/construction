import { useEffect, useRef, useState } from 'react';
import { Download, Upload, RotateCcw, Database, Save } from 'lucide-react';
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
        <div className="form-grid">
          {FIELDS.map((f) => <Field key={f.key} field={f} value={company[f.key]} onChange={(v) => setCompany({ ...company, [f.key]: v })} />)}
        </div>
      </Section>

      <Section title="Data storage" subtitle={db.name === 'local' ? 'Data is saved in this browser only. Use backups to move it or keep it safe.' : 'Data is saved in Supabase.'}>
        <dl className="kv" style={{ marginBottom: 16 }}>
          <dt>Where data is saved</dt><dd><span className="pill"><Database size={13} /> {db.name === 'local' ? 'This browser (localStorage)' : 'Supabase'}</span></dd>
          {db.name === 'local' && <><dt>Space used</dt><dd>{size.toLocaleString('en-IN')} KB of about 5,000 KB</dd></>}
          <dt>Projects · transactions</dt><dd>{data.projects.length} · {data.transactions.length.toLocaleString('en-IN')}</dd>
        </dl>
        <div className="inline-form">
          <button className="btn" onClick={backup}><Download /> Download backup</button>
          <button className="btn" onClick={() => file.current.click()}><Upload /> Restore from backup</button>
          <input ref={file} type="file" accept="application/json" hidden onChange={restore} />
          {db.name === 'local' && (
            <button className="btn btn-danger-ghost" onClick={async () => { if (confirm('Replace all data with fresh demo data? Your changes will be lost.')) { await resetDemoData(); flash('Demo data reloaded'); } }}>
              <RotateCcw /> Reset to demo data
            </button>
          )}
        </div>
      </Section>

      <Section title="Move to Supabase" subtitle="When you are ready for a shared online database">
        <ol style={{ margin: 0, paddingLeft: 18, color: 'var(--text-2)', display: 'grid', gap: 6 }}>
          <li>Create a project on supabase.com.</li>
          <li>Open its SQL editor and run the file <code>supabase/schema.sql</code> from this project.</li>
          <li>Copy <code>.env.example</code> to <code>.env</code> and fill in <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, and set <code>VITE_DATA_SOURCE=supabase</code>.</li>
          <li>Restart the app. To bring your current data along, download a backup here first, then restore it after switching.</li>
        </ol>
      </Section>
      {msg && <div className="toast">{msg}</div>}
    </div>
  );
}
