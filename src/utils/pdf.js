// Turns a whole HTML page (its own <style>, with an @page size and margin) into a PDF file and
// downloads it, instead of opening the browser's print window. The page is drawn as an image
// (so Gujarati text looks exactly as on screen), cut into A4 pages between table rows, and a table
// that runs onto the next page gets its heading row again at the top of that page.
const PX_PER_MM = 96 / 25.4;
const SCALE = 2; // drawn at twice the size so the text stays sharp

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
    const tables = [...d.querySelectorAll('table')].map((t) => {
      const head = t.tHead;
      return { ...box(t), head: head ? box(head) : null };
    });

    const canvas = await html2canvas(body, { scale: SCALE, backgroundColor: '#ffffff', useCORS: true, logging: false, windowWidth: widthPx, width: widthPx, height: total });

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
      if (end >= total) end = total;
      else {
        const fit = cutList.filter((c) => c > y + room * 0.3 && c <= end);
        if (fit.length) end = fit[fit.length - 1];
      }
      const sliceH = end - y;
      const pc = document.createElement('canvas');
      pc.width = canvas.width;
      pc.height = Math.ceil((headH + sliceH) * SCALE);
      const ctx = pc.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, pc.width, pc.height);
      if (t) ctx.drawImage(canvas, 0, t.head.top * SCALE, canvas.width, headH * SCALE, 0, 0, canvas.width, headH * SCALE);
      ctx.drawImage(canvas, 0, y * SCALE, canvas.width, sliceH * SCALE, 0, headH * SCALE, canvas.width, sliceH * SCALE);
      if (!first) pdf.addPage();
      pdf.addImage(pc.toDataURL('image/jpeg', 0.92), 'JPEG', pg.mx, pg.my, pg.w - 2 * pg.mx, (headH + sliceH) * mmPerPx);
      first = false;
      y = end;
    }
    pdf.save(filename);
  } catch (e) {
    console.error(e);
    alert('Could not make the PDF: ' + (e?.message || e));
  } finally {
    frame.remove();
    document.body.style.cursor = prevCursor;
  }
}
