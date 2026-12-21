'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';

const STORAGE_KEY = 'mailpulse.theme';
const ThemeContext = createContext({ dark: false, toggle: () => {} });

export function WorkspaceTheme({ children }: { children: ReactNode }) {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const read = () => {
      let value = document.documentElement.classList.contains('dark');
      try { value = localStorage.getItem(STORAGE_KEY) === 'dark'; } catch { /* unavailable */ }
      setDark(value);
      document.documentElement.classList.toggle('dark', value);
    };
    read();
    const onStorage = (event: StorageEvent) => { if (event.key === STORAGE_KEY || event.key === null) read(); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    try { localStorage.setItem(STORAGE_KEY, next ? 'dark' : 'light'); } catch { /* session only */ }
  };
  return <ThemeContext.Provider value={{ dark, toggle }}>{children}</ThemeContext.Provider>;
}

export function useWorkspaceTheme() { return useContext(ThemeContext); }

export function ThemeToggle() {
  const { dark, toggle } = useWorkspaceTheme();
  const label = dark ? 'Light mode' : 'Dark mode';
  return (
    <button type="button" onClick={toggle} title={label} aria-label={label} className="icon-button shrink-0 max-sm:flex-col max-sm:gap-0.5 max-sm:px-1.5 max-sm:py-1">
      {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
      <span className="text-[11px] font-semibold sm:hidden">{dark ? 'Light' : 'Dark'}</span>
    </button>
  );
}
