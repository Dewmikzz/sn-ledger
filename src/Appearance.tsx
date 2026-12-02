import { Moon, Sun } from 'lucide-react';

export type ColorMode = 'dark' | 'light';
const storageKey = 'pshycowork:color-mode';

export function readColorMode(): ColorMode {
  try { return localStorage.getItem(storageKey) === 'light' ? 'light' : 'dark'; }
  catch { return 'dark'; }
}

export function applyColorMode(mode: ColorMode) {
  document.documentElement.dataset.colorMode = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'dark' ? '#111319' : '#f3f5f9');
}

export function saveColorMode(mode: ColorMode) {
  try { localStorage.setItem(storageKey, mode); }
  catch { /* The theme can still change for this session. */ }
}

export function ColorModeSwitch({mode,onChange}: {mode: ColorMode;onChange: (mode: ColorMode)=>void}) {
  const dark = mode === 'dark';
  return <button
    type="button"
    role="switch"
    aria-label="Dark theme"
    aria-checked={dark}
    title={dark ? 'Switch to light theme' : 'Switch to dark theme'}
    className="color-mode-switch"
    onClick={() => onChange(dark ? 'light' : 'dark')}
  >
    <span className="color-mode-track" aria-hidden="true"><Sun size={14}/><Moon size={14}/></span>
  </button>;
}
