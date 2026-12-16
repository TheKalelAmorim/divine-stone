// Line icons for the Draw/Layout tool (24px grid, stroke = currentColor).
import type { ReactNode } from 'react';

const I = ({ children, size = 22 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>{children}</svg>
);
export const IDraw = () => <I><rect x="4" y="7" width="16" height="10" rx="1" /><path d="M4 7l3-3M20 17l-3 3" opacity=".5" /></I>;
export const IEdges = () => <I><path d="M4 18V8a1 1 0 0 1 1-1h14" strokeWidth={3} /><path d="M20 7v11H8" opacity=".35" /></I>;
export const ICurves = () => <I><path d="M4 19V11a6 6 0 0 1 6-6h10" /><path d="M20 5v14H4" opacity=".35" /></I>;
export const IBumps = () => <I><path d="M3 15h5v-5h8v5h5" /><path d="M3 19h18" opacity=".35" /></I>;
export const IUndo = () => <I><path d="M9 14 4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></I>;
export const IRedo = () => <I><path d="m15 14 5-5-5-5" /><path d="M20 9H9a5 5 0 0 0 0 10h3" /></I>;
export const IMore = () => <I><circle cx="5" cy="12" r="1.2" fill="currentColor" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /><circle cx="19" cy="12" r="1.2" fill="currentColor" /></I>;
export const IFit = () => <I size={20}><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></I>;
export const ITrash = () => <I size={20}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></I>;
export const IClose = () => <I size={20}><path d="M6 6l12 12M18 6 6 18" /></I>;
export const IBack = () => <I size={20}><path d="m15 5-7 7 7 7" /></I>;
export const IPen = () => <I size={16}><path d="M4 20h4L19 9l-4-4L4 16v4z" /></I>;
export const IRotL = () => <I size={20}><path d="M4 4v5h5" /><path d="M5 9a8 8 0 1 1-1 5" /></I>;
export const IRotR = () => <I size={20}><path d="M20 4v5h-5" /><path d="M19 9a8 8 0 1 0 1 5" /></I>;
export const ICheck = () => <I size={20}><path d="m5 12 5 5 9-10" /></I>;
export const IPlus = () => <I size={18}><path d="M12 5v14M5 12h14" /></I>;
export const INext = () => <I size={20}><path d="M5 12h14M13 6l6 6-6 6" /></I>;
