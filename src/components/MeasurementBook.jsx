import { useEffect, useState } from 'react';
import { Plus, MinusSquare, Trash2, X } from 'lucide-react';
import { mbQty, mbTotal, mbDims, mbDivisor } from '../data/domain.js';
import { todayISO } from '../utils/format.js';

export const LOCATIONS = ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Terrace', 'Parking', 'Hall', 'Kitchen', 'Bedroom 1', 'Bedroom 2', 'Bedroom 3', 'Toilet Block', 'Staircase', 'Lift', 'Compound', 'Elevation'];
const LABELS = { nos: 'Nos', length: 'Length', width: 'Width', height: 'Height' };
const blank = (deduct = false) => ({ description: '', location: '', nos: '', length: '', width: '', height: '', deduct });
const fmt = (n) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 3 });

// Measurement book (same layout as the client's current app):
// each row is Nos × Length × Width × Height (a blank box counts as 1). "Deduct" rows (doors, openings) are taken away.
// onSave(rows, total, date)
export default function MeasurementBook({ open, title, unit, rows: initial, date: initialDate, onSave, onClose }) {
  const [rows, setRows] = useState([]);
  const [day, setDay] = useState(todayISO());

  useEffect(() => {
    if (!open) return;
    setRows(initial?.length ? initial.map((r) => ({ ...blank(), ...r })) : [blank()]);
    setDay(initialDate || todayISO());
    const k = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', k, true);
    return () => document.removeEventListener('keydown', k, true);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;
  const set = (i, k, v) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  // Only the boxes that count for this unit are shown (nos → Nos; rmt → Nos × Length; sqft → Nos × L × W; cft → all four).
  const dims = mbDims(unit);
  const q = (r) => mbQty(r, unit);
  const total = mbTotal(rows, unit);
  const save = () => onSave(
    rows.filter((r) => q(r) !== 0 || r.description).map((r) => {
      const keep = { ...r, qty: q(r) };
      Object.keys(LABELS).forEach((k) => { if (!dims.includes(k)) keep[k] = ''; });
      return keep;
    }),
    total,
    day
  );
  const locations = [...new Set([...LOCATIONS, ...rows.map((r) => r.location).filter(Boolean)])];

  return (
    <div className="modal-backdrop mb-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="mb-modal" role="dialog" aria-modal="true" aria-label="Measurement Book">
        <header className="mb-head">
          <div className="mb-title">
            <h2>Measurement Book</h2>
            {title && <p>{title}</p>}
          </div>
          <input type="date" className="mb-date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Measurement date" />
          <button className="mb-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>

        <div className="mb-body">
          <div className="mb-bar">
            <span className="mb-label">Measurements</span>
            <div className="mb-bar-btns">
              <button className="mb-deduct" onClick={() => setRows([...rows, blank(true)])}><MinusSquare size={15} /> Deduct</button>
              <button className="mb-add" onClick={() => setRows([...rows, blank()])}><Plus size={15} /> Add</button>
            </div>
          </div>

          <div className="mb-formula">
            Qty = {dims.map((k) => LABELS[k]).join(' × ')}{mbDivisor(unit) > 1 ? ` ÷ ${mbDivisor(unit)}` : ''}{unit ? ` (${unit})` : ''}
          </div>
          <div className="mb-grid" data-dims={dims.length} style={{ '--dims': dims.length }}>
            <div className="mb-row mb-row-head">
              <span>Description</span><span>Location</span>{dims.map((k) => <span key={k}>{LABELS[k]}</span>)}<span>Qty</span><span />
            </div>
            {rows.map((r, i) => (
              <div key={i} className={'mb-row' + (r.deduct ? ' deduct' : '')}>
                <input className="mb-in mb-desc" placeholder={r.deduct ? 'Deduct: e.g. door opening' : 'Description'} value={r.description} onChange={(e) => set(i, 'description', e.target.value)} />
                <select className="mb-in mb-loc" value={r.location} onChange={(e) => set(i, 'location', e.target.value)} aria-label="Location">
                  <option value="">Select</option>
                  {locations.map((l) => <option key={l}>{l}</option>)}
                </select>
                {dims.map((k) => (
                  <input key={k} className="mb-in mb-num" type="number" inputMode="decimal" step="any" value={r[k]} onChange={(e) => set(i, k, e.target.value)} aria-label={LABELS[k]} placeholder={LABELS[k]} />
                ))}
                <span className="mb-qty">{r.deduct && q(r) ? '−' : ''}{fmt(Math.abs(q(r)))}</span>
                <button className="mb-del" aria-label="Remove row" onClick={() => setRows(rows.length > 1 ? rows.filter((_, j) => j !== i) : [blank()])}><Trash2 size={17} /></button>
              </div>
            ))}
          </div>

          <div className="mb-sub"><span>Subtotal</span><b>{fmt(total)} {unit || ''}</b></div>
          <button className="mb-save" onClick={save}>Save Measurements</button>
        </div>
      </div>
    </div>
  );
}
