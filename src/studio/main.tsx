import React from 'react';
import { createRoot } from 'react-dom/client';
import StudioApp from './StudioApp';
import './studio.css';
['gesturestart', 'gesturechange'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));
createRoot(document.getElementById('root')!).render(<React.StrictMode><StudioApp /></React.StrictMode>);
