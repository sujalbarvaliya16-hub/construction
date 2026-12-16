// Turns a whole HTML page (its own <style>, with an @page size and margin) into a PDF file and
// downloads it, instead of opening the browser's print window. The page is drawn as an image
// (so Gujarati text looks exactly as on screen), cut into A4 pages between table rows, and a table
// that runs onto the next page gets its heading row again at the top of that page.
const PX_PER_MM = 96 / 25.4;
const SCALE = 2; // drawn at twice the size so the text stays sharp
let previewCleanup = null;

export const pdfName = (s) => String(s || 'document').replace(/[^\p{L}\p{M}\p{N}\-]+/gu, '_').replace(/_+/g, '_').replace(/^_|_$/g, '') + '.pdf';

function pageSetup(docHtml) {
  const rule = (docHtml.match(/@page\s*{([^}]*)}/) || [])[1] || '';
  const landscape = /landscape/.test(rule);
  const m = rule.match(/margin:\s*([\d.]+)mm(?:\s+([\d.]+)mm)?/);
  const my = m ? Number(m[1]) : 10;
  const mx = m ? Number(m[2] ?? m[1]) : 10;
  return { w: landscape ? 297 : 210, h: landscape ? 210 : 297, mx, my, landscape };
}

export async function downloadPDF(docHtml, filename) {
  const prevCursor = document.body.style.cursor;
  document.body.style.cursor = 'progress';
  const frame = document.createElement('iframe');
  progress('Making PDF…');
  try {
    const [{ jsPDF }, { default: html2canvas }] = await Promise.all([import('jspdf'), import('html2canvas')]);
    const pg = pageSetup(docHtml);
    const widthPx = Math.round((pg.w - 2 * pg.mx) * PX_PER_MM);
    const pageHpx = (pg.h - 2 * pg.my) * PX_PER_MM;

    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${widthPx}px;height:200px;border:0;visibility:hidden`;
    document.body.appendChild(frame);
    const d = frame.contentDocument;
    d.open();
    d.write(docHtml.replace('</head>', '<style>html,body{margin:0!important;background:#fff!important}body{padding:0 0 16px!important}</style></head>'));
    d.close();
    await (d.fonts?.ready || Promise.resolve());
    await Promise.all([...d.images].map((img) => (img.complete ? null : new Promise((r) => { img.onload = img.onerror = r; }))));
    frame.style.height = d.documentElement.scrollHeight + 'px';
    await new Promise((r) => setTimeout(r, 80));

    const body = d.body;
    const top0 = body.getBoundingClientRect().top;
    const box = (el) => { const r = el.getBoundingClientRect(); return { top: r.top - top0, bottom: r.bottom - top0 }; };
    const total = Math.ceil(Math.max(body.scrollHeight, d.documentElement.scrollHeight));

    // Places where a page may end: under a table row, or above a heading / table / block.
    const cuts = new Set();
    d.querySelectorAll('tr').forEach((tr) => cuts.add(box(tr).bottom));
    d.querySelectorAll('h1,h2,h3,h4,table,section,p,body > div, body > div > div').forEach((el) => cuts.add(box(el).top));
    const cutList = [...cuts].filter((y) => y > 0 && y < total).sort((a, b) => a - b);
    // An element with class "pdf-break" always starts a new page.
    const breaks = [...d.querySelectorAll('.pdf-break')].map((el) => box(el).top);
    const tables = [...d.querySelectorAll('table')].map((t) => {
      const head = t.tHead;
      return { ...box(t), head: head ? box(head) : null };
    });

    // Each page is drawn on its own (a phone cannot hold one picture of a long report).
    const shot = (y0, h0) => html2canvas(body, { scale: SCALE, backgroundColor: '#ffffff', useCORS: true, logging: false, windowWidth: widthPx, windowHeight: total, width: widthPx, x: 0, y: y0, height: Math.ceil(h0), scrollX: 0, scrollY: 0 });
    const headShots = new Map();

    const pdf = new jsPDF({ orientation: pg.landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4', compress: true });
    const mmPerPx = (pg.w - 2 * pg.mx) / widthPx;
    let y = 0;
    let first = true;
    while (y < total - 1) {
      // A table that started on an earlier page gets its heading row repeated.
      const t = tables.find((x) => x.head && x.top < y - 1 && x.bottom > y + 1 && x.head.bottom <= y + 1);
      const headH = t ? t.head.bottom - t.head.top : 0;
      const room = pageHpx - headH;
      let end = y + room;
      const br = breaks.find((b) => b > y + 1 && b <= end);
      if (br) end = br;
      else if (end >= total) end = total;
      else {
        const fit = cutList.filter((c) => c > y + room * 0.3 && c <= end);
        if (fit.length) end = fit[fit.length - 1];
      }
      const sliceH = end - y;
      progress(`Making PDF… page ${pdf.getNumberOfPages() + (first ? 0 : 1)}`);
      if (t && !headShots.has(t)) headShots.set(t, await shot(t.head.top, headH));
      const part = await shot(y, sliceH);
      const pc = document.createElement('canvas');
      pc.width = part.width;
      pc.height = Math.ceil((headH + sliceH) * SCALE);
      const ctx = pc.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, pc.width, pc.height);
      if (t) ctx.drawImage(headShots.get(t), 0, 0);
      ctx.drawImage(part, 0, Math.round(headH * SCALE));
      if (!first) pdf.addPage();
      pdf.addImage(pc.toDataURL('image/jpeg', 0.9), 'JPEG', pg.mx, pg.my, pg.w - 2 * pg.mx, (headH + sliceH) * mmPerPx);
      part.width = part.height = pc.width = pc.height = 0; // free the memory on phones
      first = false;
      y = end;
    }
    const blob = pdf.output('blob');
    progress(null); // clear "Making PDF…" FIRST — it deletes #pdf-bar, which readyBar() re-creates
    if (isPhone()) readyBar(blob, filename);
    else previewPDF(blob, filename);
  } catch (e) {
    console.error(e);
    progress(null);
    alert('Could not make the PDF: ' + (e?.message || e));
  } finally {
    frame.remove();
    document.body.style.cursor = prevCursor;
  }
}

// ---- the small bar at the bottom of the screen ----
const isPhone = () => /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));

function bar() {
  let el = document.getElementById('pdf-bar');
  if (!el) {
    el = document.createElement('div');
    el.id = 'pdf-bar';
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2000;background:#1e1b2e;color:#fff;border-radius:12px;padding:10px 12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center;box-shadow:0 8px 24px rgba(0,0,0,.25);font:13px/1.3 Poppins,Arial,sans-serif;max-width:calc(100vw - 24px)';
    document.body.appendChild(el);
  }
  return el;
}

function progress(text) {
  const old = document.getElementById('pdf-bar');
  if (!text) { old?.remove(); return; }
  const el = bar();
  el.replaceChildren(Object.assign(document.createElement('span'), { textContent: text }));
}

// On a phone the download has to come from a tap, so the finished PDF waits here for one.
function readyBar(blob, filename) {
  const el = bar();
  const url = URL.createObjectURL(blob);
  const file = new File([blob], filename, { type: 'application/pdf' });
  const btn = (label, onClick, primary) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = `border:0;border-radius:8px;padding:8px 12px;font:inherit;font-weight:600;cursor:pointer;${primary ? 'background:#6d4aff;color:#fff' : 'background:#fff;color:#1e1b2e'}`;
    b.onclick = onClick;
    return b;
  };
  const close = () => { el.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000); };
  const download = () => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  const parts = [Object.assign(document.createElement('span'), { textContent: 'PDF ready' }), btn('Download', download, true)];
  if (navigator.canShare?.({ files: [file] })) {
    parts.push(btn('Share', () => navigator.share({ files: [file], title: filename }).catch(() => {})));
  }
  parts.push(btn('Open', () => window.open(url, '_blank')), btn('✕', close));
  el.replaceChildren(...parts);
}

// Desktop: show the finished PDF in a viewer first; the file downloads only when asked.
function previewPDF(blob, filename) {
  previewCleanup?.();                       // a second export replaces + revokes the previous preview
  const url = URL.createObjectURL(blob);

  const overlay = document.createElement('div');
  overlay.id = 'pdf-preview';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:2100;background:rgba(15,15,25,.6);display:flex;align-items:center;justify-content:center;padding:4vh 2vw';

  const panel = document.createElement('div');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', filename);
  panel.style.cssText = 'display:flex;flex-direction:column;width:min(1100px,96vw);height:92vh;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.45)';

  const header = document.createElement('div');
  header.style.cssText = 'display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #e5e5ef;font:13px/1.3 Poppins,Arial,sans-serif';

  const title = document.createElement('div');
  title.textContent = filename;
  title.style.cssText = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;color:#1e1b2e';

  const button = (label, onClick, style) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = `border:0;border-radius:8px;padding:8px 12px;font:inherit;font-weight:600;cursor:pointer;${style}`;
    b.onclick = onClick;
    return b;
  };

  function close() {
    if (close.closed) return;
    close.closed = true;
    document.removeEventListener('keydown', onKey);
    overlay.remove();
    if (previewCleanup === close) previewCleanup = null;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  function onKey(e) { if (e.key === 'Escape') close(); }

  const download = () => {                 // downloads WITHOUT closing the preview
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
  };
  const openTab = () => {                  // window.open only on click, so popup blockers allow it
    const w = window.open(url, '_blank');
    if (!w) { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
  };

  header.append(
    title,
    button('Download', download, 'background:#6d4aff;color:#fff'),
    button('Open in new tab', openTab, 'background:#efeaff;color:#1e1b2e'),
    button('\u2715 Close', close, 'background:#fff;color:#1e1b2e;border:1px solid #d7d7e2'),
  );

  const frame = document.createElement('iframe');
  frame.src = url + '#view=FitH';
  frame.title = filename;
  frame.style.cssText = 'flex:1;width:100%;border:0;background:#fff';

  panel.append(header, frame);
  overlay.appendChild(panel);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); }); // backdrop only
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  previewCleanup = close;
  header.querySelector('button')?.focus?.();
}
