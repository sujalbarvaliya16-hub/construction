import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileText, Table2 } from 'lucide-react';
import { exportCSV, exportPDF } from '../utils/export.js';
import { useClickOutside } from '../utils/theme.js';

// One Export button for any list: choose PDF or CSV. `build()` returns
// { company, logo, title, filterText, rowCount, rows, columns, totals }.
// The menu is drawn on top of the page (not inside the button's box), so a drawer, card or
// table edge can never cut it off: it opens below the button, or above when there is no room,
// and is kept inside the window on both sides.
export default function ExportMenu({ build, className = 'icon-box', label }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const btn = useRef(null);
  const pop = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useClickOutside({ get current() { return { contains: (n) => ref.current?.contains(n) || pop.current?.contains(n) }; } }, close, open);
  const run = (fn) => { fn(build()); close(); };

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const b = btn.current?.getBoundingClientRect();
      const p = pop.current;
      if (!b || !p) return;
      const gap = 6, pad = 8;
      const w = p.offsetWidth, h = p.offsetHeight;
      const vw = window.innerWidth, vh = window.innerHeight;
      // A button on the left half opens its menu to the right, one on the right half to the left;
      // then keep it on screen.
      let left = b.left + b.width / 2 < vw / 2 ? b.left : b.right - w;
      left = Math.min(left, vw - w - pad);
      left = Math.max(pad, left);
      const below = vh - b.bottom - gap - pad;
      const top = below >= h || b.top < h + gap + pad ? Math.min(b.bottom + gap, vh - h - pad) : b.top - gap - h;
      setPos({ left, top: Math.max(pad, top) });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open]);

  return (
    <div style={{ position: 'relative' }} ref={ref}>
      <button ref={btn} type="button" className={className} title="Export" onClick={() => { setPos(null); setOpen(!open); }}><Download />{label}</button>
      {open && createPortal(
        <div ref={pop} className="popover export-pop" role="menu"
          style={{ position: 'fixed', zIndex: 1000, top: pos?.top ?? -9999, left: pos?.left ?? -9999, right: 'auto', visibility: pos ? 'visible' : 'hidden' }}>
          <button type="button" className="menu-item" onClick={() => run(exportPDF)}>
            <FileText /><span>PDF<small>Opens the print window — choose “Save as PDF”</small></span>
          </button>
          <button type="button" className="menu-item" onClick={() => run(exportCSV)}>
            <Table2 /><span>CSV<small>For Excel, Google Sheets and other tools</small></span>
          </button>
        </div>,
        document.body,
      )}
    </div>
  );
}
