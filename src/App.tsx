import { useState } from 'react';
import { MARK, BRAND } from './brand';
import { StoreProvider, useStore } from './store';
import { JobsList } from './screens/JobsList';
import { JobScreen } from './screens/JobScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { ClientsScreen } from './screens/ClientsScreen';
import { QuotesScreen } from './screens/QuotesScreen';
import { HomeScreen } from './screens/HomeScreen';
import type { Tab } from './screens/JobScreen';

type View = { name: 'home' } | { name: 'jobs'; adding?: boolean } | { name: 'job'; id: string; fromClient?: string; fromQuotes?: boolean; fromHome?: boolean; step?: Tab } | { name: 'clients'; id: string | null } | { name: 'quotes' } | { name: 'settings' };

function Mark() {
  return (
    <img src={MARK} alt="" className="h-8 w-8 shrink-0 rounded" aria-hidden="true" />
  );
}

function Shell() {
  const [view, setView] = useState<View>({ name: 'home' });
  const { saveFailed } = useStore();
  const nav = [{ k: 'home', label: 'Home' }, { k: 'jobs', label: 'Jobs' }, { k: 'quotes', label: 'Quotes' }, { k: 'clients', label: 'Clients' }, { k: 'settings', label: 'Rates' }] as const;
  const current = view.name === 'job' ? (view.fromClient ? 'clients' : view.fromQuotes ? 'quotes' : view.fromHome ? 'home' : 'jobs') : view.name;
  return (
    <div className="min-h-full bg-canvas text-ink">
      <header className="app-header border-b border-line bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 py-2 gutter sm:py-3">
          <button className="flex min-w-0 items-center gap-2.5" aria-label={BRAND.name} onClick={() => setView({ name: 'home' })}>
            <Mark />
            <span className="hidden min-w-0 text-left leading-tight sm:block">
              <span className="block truncate whitespace-nowrap font-display text-[15px] font-semibold tracking-tight">{BRAND.name}</span>
              <span className="hidden text-[11px] uppercase tracking-[.14em] text-slate-500 sm:block">Operations</span>
            </span>
          </button>
          <nav className="flex shrink-0 gap-0.5 sm:gap-1">
            {nav.map(n => (
              <button key={n.k} onClick={() => setView(n.k === 'clients' ? { name: 'clients', id: null } : n.k === 'home' ? { name: 'home' } : n.k === 'jobs' ? { name: 'jobs' } : n.k === 'quotes' ? { name: 'quotes' } : { name: 'settings' })}
                className={`rounded-xl px-2 py-2 text-sm font-medium sm:px-3 ${current === n.k ? 'bg-mint-50 text-mint-700' : 'text-slate-500'}`}>{n.label}</button>
            ))}
          </nav>
        </div>
      </header>
      {saveFailed && (
        <div role="alert" className="gutter bg-amber-50 py-2 text-sm text-amber-900">
          This device's storage is full, so recent changes aren't saved. Slab photos take the most space; remove one you no longer need.
        </div>
      )}
      <main className="app-main mx-auto max-w-7xl py-3 gutter sm:py-5">
        {view.name === 'home' && <HomeScreen openJob={(id, step) => setView({ name: 'job', id, step, fromHome: true })}
          go={to => setView(to === 'clients' ? { name: 'clients', id: null } : to === 'quotes' ? { name: 'quotes' } : { name: 'jobs' })} newQuote={() => setView({ name: 'jobs', adding: true })} />}
        {view.name === 'jobs' && <JobsList startAdding={view.adding} open={id => setView({ name: 'job', id })} />}
        {view.name === 'job' && <JobScreen jobId={view.id} startTab={view.step ?? (view.fromQuotes ? 'send' : 'draw')}
          backLabel={view.fromClient ? 'Client' : view.fromQuotes ? 'Quotes' : view.fromHome ? 'Home' : 'Jobs'}
          back={() => setView(view.fromClient ? { name: 'clients', id: view.fromClient } : view.fromQuotes ? { name: 'quotes' } : view.fromHome ? { name: 'home' } : { name: 'jobs' })} />}
        {view.name === 'quotes' && <QuotesScreen open={id => setView({ name: 'job', id, fromQuotes: true })} />}
        {view.name === 'clients' && <ClientsScreen clientId={view.id} setClientId={id => setView({ name: 'clients', id })}
          openJob={id => setView({ name: 'job', id, fromClient: view.id ?? undefined })} />}
        {view.name === 'settings' && <SettingsScreen />}
      </main>
    </div>
  );
}

export default function App() {
  return <StoreProvider><Shell /></StoreProvider>;
}
