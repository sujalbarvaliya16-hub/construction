import { useEffect, useState } from 'react';
import { Check, CloudUpload, CloudOff, RefreshCw } from 'lucide-react';
import { db } from '../data/db.js';

// Small line in the sidebar: are all changes on the server, or still waiting on this device?
export default function SyncStatus() {
  const [s, setS] = useState(() => db.status?.());
  useEffect(() => {
    const h = (e) => setS(e.detail);
    window.addEventListener('bl:sync', h);
    return () => window.removeEventListener('bl:sync', h);
  }, []);
  if (!db.cached || !s) return null;
  const n = s.pending;
  const changes = `${n} change${n === 1 ? '' : 's'}`;
  const view = {
    saved: { icon: Check, text: 'All changes saved', tone: 'ok' },
    saving: { icon: CloudUpload, text: `Saving ${changes}…`, tone: 'busy' },
    offline: { icon: CloudOff, text: `Offline · ${changes} kept on this device`, tone: 'warn' },
    error: { icon: CloudOff, text: `${s.error} · ${changes} waiting`, tone: 'warn' },
  }[s.state];
  return (
    <div className={`sync-status ${view.tone}`} title={view.text}>
      <view.icon size={14} />
      <span className="ellipsis">{view.text}</span>
      {s.state === 'error' && <button onClick={() => db.sync()} aria-label="Retry now"><RefreshCw size={12} /></button>}
    </div>
  );
}
