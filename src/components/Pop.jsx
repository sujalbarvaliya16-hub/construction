import { useLayoutEffect, useRef } from 'react';

// A drop-down panel that always stays fully on screen. It opens under its button like a normal
// `.popover`; after it is drawn it measures itself and, if it would run past an edge, slides back
// sideways, opens upward instead, or (when there is room neither way) scrolls inside itself.
const PAD = 8;

export default function Pop({ className = '', style, children }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      // Start from the normal position each time, then correct it.
      Object.assign(el.style, { translate: '', top: '', bottom: '', maxHeight: '', overflowY: '' });
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      el.style.maxWidth = `${vw - PAD * 2}px`;
      let r = el.getBoundingClientRect();

      // Sideways
      let dx = 0;
      if (r.right > vw - PAD) dx = vw - PAD - r.right;
      if (r.left + dx < PAD) dx = PAD - r.left;
      if (dx) el.style.translate = `${Math.round(dx)}px 0`;

      // Up or down
      if (r.bottom > vh - PAD) {
        const anchor = el.parentElement.getBoundingClientRect();
        const roomBelow = vh - PAD - anchor.bottom - 6;
        const roomAbove = anchor.top - PAD - 6;
        if (roomAbove > roomBelow && roomAbove >= Math.min(r.height, 160)) {
          Object.assign(el.style, { top: 'auto', bottom: 'calc(100% + 6px)' });
          if (r.height > roomAbove) Object.assign(el.style, { maxHeight: `${roomAbove}px`, overflowY: 'auto' });
        } else {
          Object.assign(el.style, { maxHeight: `${Math.max(roomBelow, 120)}px`, overflowY: 'auto' });
        }
      }
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  return <div ref={ref} className={'popover ' + className} style={style}>{children}</div>;
}
