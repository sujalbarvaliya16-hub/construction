import { useEffect, useState, useCallback } from 'react';
import { loadTables } from './db.js';

// Loads tables (with xxxById lookups) and reloads whenever any of them changes.
export function useData(tables) {
  const key = tables.join(',');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    loadTables(key.split(',')).then(setData).catch((e) => setError(e.message));
  }, [key]);

  useEffect(() => {
    load();
    const names = key.split(',');
    const h = (e) => {
      const t = e.detail?.table;
      if (t === '*' || names.includes(t)) load();
    };
    window.addEventListener('bl:data', h);
    return () => window.removeEventListener('bl:data', h);
  }, [key, load]);

  return { data, error, reload: load };
}

// Next number in a series, e.g. nextNumber(rows, 'txn_no', 'INV') -> "INV-142"
export function nextNumber(rows, field, prefix) {
  let max = 100;
  rows.forEach((r) => {
    const v = r[field];
    if (typeof v === 'string' && v.startsWith(prefix + '-')) {
      const n = parseInt(v.slice(prefix.length + 1), 10);
      if (n > max) max = n;
    }
  });
  return `${prefix}-${max + 1}`;
}

// Current tab kept in the URL (?tab=...), so links can open a page on a given tab.
import { useSearchParams } from 'react-router-dom';
export function useTabParam(defaultTab) {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || defaultTab;
  const setTab = (t) => setParams((p) => { const n = new URLSearchParams(p); n.set('tab', t); return n; }, { replace: true });
  return [tab, setTab];
}
