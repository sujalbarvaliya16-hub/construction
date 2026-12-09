import { useEffect, useState } from 'react';
import { Plus, Minus, Trash2 } from 'lucide-react';
import { Modal } from './ui.jsx';
import { mbQty, mbTotal } from '../data/domain.js';
import { todayISO } from '../utils/format.js';

export const LOCATIONS = ['Ground Floor', 'First Floor', 'Second Floor', 'Terrace', 'Parking', 'Hall', 'Kitchen', 'Bedroom 1', 'Bedroom 2', 'Toilet Block', 'Staircase', 'Compound'];
const blank = (deduct = false) => ({ description: '', location: '', nos: '', length: '', width: '', height: '', deduct });
const fmt = (n) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 3 });

// Measurement book: each row is Nos × L × W × H (a blank box counts as 1).
// "Deduct" rows (openings, doors) are taken away. onSave gets the rows and the total.
export default function MeasurementBook({ open, title, unit, rows: initial, date: initialDate, onSave, onClose, showDate = false }) {
  const [rows, setRows] = useState([]);
  const [day, setDay] = useState(todayISO());
  useEffect(() => {
    if (!open) return;
    setRows(initial?.length ? initial.map((r) => ({ ...r })) : [blank(), blank(), blank()]);
    setDay(initialDate || todayISO());
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (i, k, v) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const total = mbTotal(rows);
  const used = rows.filter((r) => mbQty(r) !== 0 || r.description);

  return (
    <Modal
      open={open}
      onClose={onClose}
      width={860}
      title="Measurement Book"
      subtitle={title}
      actions={showDate && <input type="date" className="input" style={{ width: 150, height: 34 }} value={day} onChange={(e) => setDay(e.target.value)} aria-label="Measurement date" />}
      footer={
        <>
          <span className="hint">Blank box = 1. Use Deduct for openings like doors and windows.</span>
          <div style={{ flex: 1 }} />
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={() => onSave(used.map((r) => ({ ...r, qty: mbQty(r) })), total, day)}>Save measurements</button>
        </>
      }
    >
      <div className="row-between" style={{ marginBottom: 8 }}>
        <div className="form-section" style={{ margin: 0 }}>Measurements</div>
        <div className="inline-form">
          <button className="btn btn-sm btn-danger-ghost" onClick={() => setRows([...rows, blank(true)])}><Minus /> Deduct</button>
          <button className="btn btn-sm" onClick={() => setRows([...rows, blank()])}><Plus /> Add</button>
        </div>
      </div>
      <table className="mb-table">
        <thead>
          <tr><th style={{ width: '28%' }}>Description</th><th>Location</th><th>Nos</th><th>L</th><th>W</th><th>H</th><th style={{ textAlign: 'right' }}>Qty</th><th /></tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={r.deduct ? 'deduct' : ''}>
              <td><input className="input" placeholder={r.deduct ? 'Deduct: e.g. door opening' : 'Description'} value={r.description} onChange={(e) => set(i, 'description', e.target.value)} /></td>
              <td>
                <input className="input" list="mb-locations" placeholder="Select" value={r.location} onChange={(e) => set(i, 'location', e.target.value)} style={{ width: 130 }} />
              </td>
              {['nos', 'length', 'width', 'height'].map((k) => (
                <td key={k}><input className="input num-in" type="number" step="any" value={r[k]} onChange={(e) => set(i, k, e.target.value)} aria-label={k} /></td>
              ))}
              <td className="qty">{fmt(mbQty(r))}</td>
              <td><button className="btn btn-ghost icon-btn btn-sm" aria-label="Remove row" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <datalist id="mb-locations">{LOCATIONS.map((l) => <option key={l} value={l} />)}</datalist>
      <div className="mb-total"><span className="muted">SUBTOTAL</span><b>{fmt(total)} {unit}</b></div>
    </Modal>
  );
}
