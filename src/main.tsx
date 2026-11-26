import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
// iOS: no page pinch-zoom (the drawing has its own zoom); Safari ignores user-scalable=no.
['gesturestart', 'gesturechange'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));
createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
