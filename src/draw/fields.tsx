// Small inputs shared by the panel and option rows.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fmtLength, parseLength } from './geometry';

/** A size box: shows 25 1/2, accepts 25.5, 25 1/2, 2' 1 1/2. Commits on Enter or leaving the box. */
export function SizeField({ id, label, value, onCommit, min = 0.25, max = 1200, unit = '″', width = 'w-[84px]' }: {
  id: string; label: string; value: number; onCommit: (n: number) => void; min?: number; max?: number; unit?: string; width?: string;
}) {
  const deg = unit === '°';
  const show = (n: number) => (deg ? String(Math.round(n * 10) / 10) : fmtLength(n));
  const [text, setText] = useState(show(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setText(show(value)); }, [value, focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    const n = deg ? parseFloat(text) : parseLength(text);
    if (n != null && isFinite(n) && n >= min && n <= max) { if (Math.abs(n - value) > 1e-9) onCommit(n); }
    setText(show(value));
  };
  return (
    <label htmlFor={id} className="flex shrink-0 items-center gap-1.5 text-[13px] text-slate-500">
      {label && <span>{label}</span>}
      <span className={`flex items-center rounded-lg border border-line bg-white pr-2 focus-within:border-mint-500 ${width}`}>
        <input id={id} value={text} onChange={e => setText(e.target.value)} autoComplete="off" spellCheck={false}
          inputMode={deg ? 'decimal' : 'text'} enterKeyHint="done"
          onFocus={e => { setFocus(true); e.target.select(); }}
          onBlur={() => { setFocus(false); commit(); }}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { setText(show(value)); setTimeout(() => (e.target as HTMLInputElement).blur()); } }}
          className="h-11 w-full min-w-0 rounded-lg bg-transparent pl-2.5 text-[16px] text-ink outline-none" />
        <span className="text-slate-400">{unit}</span>
      </span>
    </label>
  );
}

/** A chip in an option row. */
export function Chip({ on, onClick, children, id, swatch }: { on: boolean; onClick: () => void; children: ReactNode; id?: string; swatch?: ReactNode }) {
  return (
    <button type="button" id={id} aria-pressed={on} onClick={onClick}
      className={`flex h-11 min-w-[44px] shrink-0 items-center justify-center gap-2 rounded-full border px-3.5 text-[14px] font-medium transition-colors ${on ? 'border-mint-500 bg-mint-50 text-mint-700' : 'border-line bg-white text-slate-600'}`}>
      {swatch}{children}
    </button>
  );
}

/** Square icon button. */
export function IconBtn({ label, onClick, children, disabled, id, danger, className = '' }: { label: string; onClick: () => void; children: ReactNode; disabled?: boolean; id?: string; danger?: boolean; className?: string }) {
  return (
    <button type="button" id={id} aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg disabled:opacity-30 ${danger ? 'text-slate-500 active:text-red-600' : 'text-slate-600 active:bg-slate-100'} ${className}`}>
      {children}
    </button>
  );
}

/** Focus an input as soon as it mounts. */
export function useAutoFocus<T extends HTMLElement>() {
  const r = useRef<T>(null);
  useEffect(() => { r.current?.focus(); (r.current as unknown as HTMLInputElement | null)?.select?.(); }, []);
  return r;
}
