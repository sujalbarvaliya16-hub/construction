import { useCallback, useRef, useState } from 'react';
import { Calendar, ChevronDown, PlusCircle } from 'lucide-react';
import { DATE_PRESETS } from '../reports/engine.js';
import { date as fmtDate } from '../utils/format.js';
import { useClickOutside } from '../utils/theme.js';

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close, open);
  return { open, setOpen, ref, close };
}

export function dateLabel(v) {
  if (!v || v.preset === 'all') return null;
  if (v.preset === 'custom') {
    if (v.from && v.to) return `${fmtDate(v.from)} – ${fmtDate(v.to)}`;
    if (v.from) return `From ${fmtDate(v.from)}`;
    if (v.to) return `Until ${fmtDate(v.to)}`;
    return null;
  }
  return DATE_PRESETS.find((p) => p.id === v.preset)?.label;
}

export function selectLabel(v) {
  if (!v || !v.length) return null;
  return v.length === 1 ? v[0] : `${v.length} selected`;
}

export function DateFilter({ filter, value, onChange }) {
  const p = usePopover();
  const [draft, setDraft] = useState(value);
  const label = dateLabel(value);

  return (
    <div style={{ position: 'relative' }} ref={p.ref}>
      <button className={'fbtn' + (label ? ' set' : '')} onClick={() => { setDraft(value); p.setOpen(!p.open); }}>
        <Calendar /> {filter.label}{label && <>: <span className="val">{label}</span></>} <ChevronDown />
      </button>
      {p.open && (
        <div className="popover" style={{ width: 300 }}>
          <div className="preset-grid">
            {DATE_PRESETS.map((pr) => (
              <button
                key={pr.id}
                className={'preset' + (draft.preset === pr.id ? ' on' : '')}
                onClick={() => {
                  if (pr.id === 'custom') setDraft({ ...draft, preset: 'custom' });
                  else { onChange({ preset: pr.id, from: '', to: '' }); p.close(); }
                }}
              >
                {pr.label}
              </button>
            ))}
          </div>
          {draft.preset === 'custom' && (
            <>
              <div className="range">
                <label>From<input type="date" className="input" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} /></label>
                <label>To<input type="date" className="input" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} /></label>
              </div>
              <div className="pop-foot">
                <button className="btn btn-ghost btn-sm" onClick={p.close}>Cancel</button>
                <button className="btn btn-primary btn-sm" onClick={() => { onChange(draft); p.close(); }}>Apply</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function SelectFilter({ filter, value, options, onChange }) {
  const p = usePopover();
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState(value);
  const label = selectLabel(value);
  const shown = options.filter((o) => o.toLowerCase().includes(q.toLowerCase()));
  const toggle = (o) => setDraft(draft.includes(o) ? draft.filter((x) => x !== o) : [...draft, o]);

  return (
    <div style={{ position: 'relative' }} ref={p.ref}>
      <button
        className={'fbtn' + (label ? ' set' : '')}
        onClick={() => { setDraft(value); setQ(''); p.setOpen(!p.open); }}
      >
        {!label && <PlusCircle />} {filter.label}{label && <>: <span className="val">{label}</span></>} <ChevronDown />
      </button>
      {p.open && (
        <div className="popover" style={{ width: 290 }}>
          {options.length > 6 && (
            <input className="input opt-search" placeholder={`Search ${filter.label.toLowerCase()}…`} value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
          )}
          <div className="opt-list">
            {shown.length === 0 && <div className="muted" style={{ padding: 8, fontSize: 13 }}>Nothing found</div>}
            {shown.map((o) => (
              <label key={o} className="opt">
                <input type="checkbox" checked={draft.includes(o)} onChange={() => toggle(o)} />
                <span className="label">{o}</span>
              </label>
            ))}
          </div>
          <div className="pop-foot">
            <div style={{ display: 'flex', gap: 4 }}>
              <button className="btn btn-ghost btn-sm" onClick={() => setDraft([...new Set([...draft, ...shown])])}>Select all</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setDraft([])}>Clear</button>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => { onChange(draft); p.close(); }}>Apply</button>
          </div>
        </div>
      )}
    </div>
  );
}
