// The app's cloud connection: sign-in state, and syncing whenever something changes, the app comes
// back to the front, the connection returns, or every 30 seconds while it's open.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Cloud, CloudConfig, loadConfig, saveConfig } from './api';
import { Data, SyncEngine, SyncStatus } from './sync';

export interface CloudState {
  configured: boolean; builtIn: boolean;
  email: string | null;
  status: SyncStatus; error?: string; lastSync: Date | null;
  connect: (c: CloudConfig) => void; disconnect: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => void;
  syncNow: () => void;
}

export function useCloud(data: Data | null, setData: (fn: (d: Data | null) => Data | null) => void): CloudState {
  const [cfg, setCfg] = useState(loadConfig);
  const cloud = useMemo(() => (cfg ? new Cloud(cfg) : null), [cfg]);
  const [email, setEmail] = useState<string | null>(cloud?.session?.user.email ?? null);
  const [status, setStatus] = useState<SyncStatus>('idle');
  const [error, setError] = useState<string | undefined>();
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const latest = useRef(data); latest.current = data;
  const engine = useRef<SyncEngine | null>(null);
  const timer = useRef<number>();

  // one sync engine per signed-in account
  useEffect(() => {
    engine.current = null;
    setEmail(cloud?.session?.user.email ?? null);
    if (!cloud?.session || !data) return;
    engine.current = new SyncEngine(cloud, () => latest.current, fn => setData(d => d && fn(d)), (s, err) => {
      setStatus(s); setError(err);
      if (s === 'ok') setLastSync(new Date());
      if (!cloud.session) { engine.current = null; setEmail(null); }   // signed out by the server (expired)
    });
    engine.current.run();
  }, [cloud, email, !!data]); // eslint-disable-line react-hooks/exhaustive-deps

  // something changed here: send it after a short pause
  useEffect(() => {
    if (!engine.current || !data) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => engine.current?.run(), 1500);
  }, [data]);

  useEffect(() => {
    const go = () => { if (document.visibilityState === 'visible') engine.current?.run(); };
    document.addEventListener('visibilitychange', go); window.addEventListener('online', go);
    const iv = window.setInterval(go, 30000);
    return () => { document.removeEventListener('visibilitychange', go); window.removeEventListener('online', go); window.clearInterval(iv); };
  }, []);

  return {
    configured: !!cfg, builtIn: !!cfg?.builtIn, email, status, error, lastSync,
    connect: c => { saveConfig(c); setCfg(loadConfig()); },
    disconnect: () => { cloud?.signOut(); SyncEngine.forget(); saveConfig(null); setCfg(loadConfig()); setEmail(null); setStatus('idle'); },
    signIn: async (e, p) => { await cloud!.signIn(e, p); setEmail(cloud!.session!.user.email); },
    signUp: async (e, p) => { await cloud!.signUp(e, p); setEmail(cloud!.session!.user.email); },
    signOut: () => { cloud?.signOut(); SyncEngine.forget(); setEmail(null); setStatus('idle'); setLastSync(null); },
    syncNow: () => engine.current?.run(),
  };
}
