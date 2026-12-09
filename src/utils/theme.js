import { useEffect, useState } from 'react';

// 'light' | 'dark' | 'system'
export function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem('bl.theme') || 'system');
  useEffect(() => {
    localStorage.setItem('bl.theme', theme);
    if (theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);
  return [theme, setTheme];
}

export function useClickOutside(ref, onOutside, active = true) {
  useEffect(() => {
    if (!active) return;
    const h = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onOutside();
    };
    const k = (e) => e.key === 'Escape' && onOutside();
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [ref, onOutside, active]);
}
