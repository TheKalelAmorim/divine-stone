import { ReactNode, useEffect, useState } from 'react';
import { Markup } from './types';

export const money = (n: number, cents = false) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });

export function NumInput({ value, onChange, prefix, suffix, id, className = '', min = 0 }: { value: number | null; onChange: (n: number) => void; prefix?: string; suffix?: string; id?: string; className?: string; min?: number }) {
  const [s, setS] = useState(value == null ? '' : String(value));
  useEffect(() => { if (Number(s) !== value) setS(value == null ? '' : String(value)); }, [value]); // eslint-disable-line
  return (
    <label className={`flex items-center rounded-xl border border-line bg-white focus-within:ring-2 focus-within:ring-mint-500 ${className}`}>
      {prefix && <span className="pl-3 text-slate-400 text-sm">{prefix}</span>}
      <input id={id} inputMode="decimal" value={s} className="w-full min-w-0 bg-transparent px-3 py-2.5 text-base tabular-nums outline-none"
        onChange={e => { setS(e.target.value); const n = parseFloat(e.target.value); if (!isNaN(n) && n >= min) onChange(n); }} />
      {suffix && <span className="pr-3 text-slate-400 text-sm whitespace-nowrap">{suffix}</span>}
    </label>
  );
}

export function Segmented<T extends string>({ value, options, onChange, compact }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; compact?: boolean }) {
  return (
    <div className={`flex rounded-xl bg-slate-100 ${compact ? 'gap-0 p-0.5' : 'gap-1 p-1'}`}>
      {options.map(o => (
        <button key={o.v} onClick={() => onChange(o.v)} aria-pressed={value === o.v}
          className={`rounded-lg font-medium transition ${compact ? 'flex-auto whitespace-nowrap px-1 py-2 text-[13px]' : 'min-w-0 flex-1 px-3 py-2 text-sm'} ${value === o.v ? 'bg-white text-mint-700 shadow-sm' : 'text-slate-500'}`}>{o.label}</button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (b: boolean) => void; label: string; hint?: string }) {
  return (
    <button onClick={() => onChange(!on)} className="flex w-full items-center justify-between gap-3 py-2 text-left">
      <span><span className="block font-medium">{label}</span>{hint && <span className="block text-xs text-slate-500">{hint}</span>}</span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-mint-600' : 'bg-slate-300'}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-6' : 'left-1'}`} />
      </span>
    </button>
  );
}

export function MarkupInput({ m, onChange }: { m: Markup; onChange: (m: Markup) => void }) {
  return (
    <div className="flex gap-2">
      <div className="w-24"><Segmented value={m.mode} options={[{ v: 'pct', label: '%' }, { v: 'flat', label: '$' }]} onChange={mode => onChange({ ...m, mode })} /></div>
      <NumInput className="flex-1" value={m.value} onChange={value => onChange({ ...m, value })} prefix={m.mode === 'flat' ? '+$' : '+'} suffix={m.mode === 'pct' ? '%' : ''} />
    </div>
  );
}

export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <section className={`rounded-2xl border p-4 ${/\bbg-/.test(className) ? '' : 'border-line bg-white'} ${className}`}>{children}</section>;
export const Label = ({ children }: { children: ReactNode }) => <div className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">{children}</div>;
export const Btn = ({ children, onClick, kind = 'ghost', className = '' }: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'ghost' | 'danger'; className?: string }) => (
  <button onClick={onClick} className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition active:scale-[.98] ${
    kind === 'primary' ? 'bg-mint-600 text-white hover:bg-mint-700' : kind === 'danger' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'} ${className}`}>{children}</button>
);

const STATUS_STYLE: Record<string, string> = {
  Draft: 'bg-slate-100 text-slate-600', Sent: 'bg-sky-50 text-sky-700', Approved: 'bg-mint-50 text-mint-700',
  'Deposit Paid': 'bg-amber-50 text-amber-700', 'Paid in Full': 'bg-mint-600 text-white', Overdue: 'bg-red-50 text-red-700',
};
export const StatusPill = ({ s }: { s: string }) => <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[s]}`}>{s}</span>;

// Icon + label button for tool-style controls (Undo, Redo). The label hides on phones.
export function ToolButton({ label, icon, onClick, disabled, divider }: { label: string; icon: ReactNode; onClick: () => void; disabled?: boolean; divider?: boolean }) {
  return (
    <button aria-label={label} title={label} disabled={disabled} onClick={onClick}
      className={`flex min-w-11 items-center justify-center gap-1.5 px-3 text-sm font-semibold text-slate-700 transition active:bg-mint-50 disabled:text-slate-300 ${divider ? 'border-l border-line' : ''}`}>
      {icon}<span className="hidden sm:inline">{label}</span>
    </button>
  );
}
const svg = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
export const IconUndo = () => <svg {...svg}><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></svg>;
export const IconRedo = () => <svg {...svg}><path d="m15 14 5-5-5-5" /><path d="M20 9H9a5 5 0 0 0 0 10h3" /></svg>;

/* ---------- Bare-bones page parts: every tab is built from these ---------- */

/** Page title with an optional action on the right. */
export const PageHead = ({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) => (
  <div className="flex min-h-[52px] items-center justify-between gap-3">
    <div className="min-w-0">
      <h1 className="font-display text-xl font-semibold">{title}</h1>
      {sub && <p className="text-sm text-slate-500">{sub}</p>}
    </div>
    {action}
  </div>
);

/** A small grey heading above a list or group. */
export const Section = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <section className="space-y-1.5">
    <div className="flex min-h-11 items-end justify-between gap-2"><h2 className="pb-1 text-sm font-medium text-slate-500">{title}</h2>{action}</div>
    {children}
  </section>
);

/** A plain white list with hairline dividers. */
export const List = ({ children, empty }: { children: ReactNode; empty?: string }) => {
  const has = Array.isArray(children) ? children.some(Boolean) : !!children;
  return has
    ? <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-white">{children}</ul>
    : <p className="py-2 text-sm text-slate-500">{empty ?? 'Nothing here.'}</p>;
};

/** One list row: title, a muted second line, something on the right. Tappable when onClick is given. */
export function Row({ title, sub, right, onClick, id }: { title: ReactNode; sub?: ReactNode; right?: ReactNode; onClick?: () => void; id?: string }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{title}</span>
        {sub && <span className="block truncate text-sm text-slate-500">{sub}</span>}
      </span>
      {right != null && <span className="shrink-0 text-right text-sm tabular-nums">{right}</span>}
    </>
  );
  return (
    <li id={id}>
      {onClick
        ? <button onClick={onClick} className="flex min-h-[52px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-slate-50">{body}</button>
        : <div className="flex min-h-[52px] items-center gap-3 px-4 py-2.5">{body}</div>}
    </li>
  );
}

/** Labeled text box. */
export function Field({ label, value, onChange, type = 'text', id, placeholder, autoComplete }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; id?: string; placeholder?: string; autoComplete?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-slate-500">{label}</span>
      <input id={id} type={type} value={value} placeholder={placeholder} autoComplete={autoComplete} onChange={e => onChange(e.target.value)}
        className="block w-full min-w-0 rounded-xl border border-line bg-white px-3 py-2.5 text-base" />
    </label>
  );
}
