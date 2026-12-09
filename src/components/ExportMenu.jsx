import { useCallback, useRef, useState } from 'react';
import { Download, FileText, Table2 } from 'lucide-react';
import { exportCSV, exportPDF } from '../utils/export.js';
import { useClickOutside } from '../utils/theme.js';

// One Export button for any list: choose PDF or CSV. `build()` returns
// { company, logo, title, filterText, rowCount, rows, columns, totals }.
export default function ExportMenu({ build, className = 'icon-box', label }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close, open);
  const run = (fn) => { fn(build()); close(); };
  return (
    <div style={{ position: 'relative' }} ref={ref}>
      <button type="button" className={className} title="Export" onClick={() => setOpen(!open)}><Download />{label}</button>
      {open && (
        <div className="popover right export-pop">
          <button type="button" className="menu-item" onClick={() => run(exportPDF)}>
            <FileText /><span>PDF<small>Opens the print window — choose “Save as PDF”</small></span>
          </button>
          <button type="button" className="menu-item" onClick={() => run(exportCSV)}>
            <Table2 /><span>CSV<small>For Excel, Google Sheets and other tools</small></span>
          </button>
        </div>
      )}
    </div>
  );
}
