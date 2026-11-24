# Divine Stone Concepts — Operations & Quoting

Mobile-first PWA (React + Vite + Tailwind) for estimating, layout, quoting and scheduling stone countertop jobs.

## Phase 1 (built)
- **Pricing engine** `src/pricing.ts`: Vendor A (per slab + edge $/LF + cutout fees), Vendor B (per sq ft, specialty edges only), independent installer (install + tear-out $/sq ft), extra-work lines, markup % or flat $, profit and margin. Tested in `src/pricing.test.ts`.
- **2D layout** `src/screens/LayoutEditor.tsx`: touch drawing, edge profiles per side, sink/cooktop/faucet/outlet cutouts, live sq ft / LF takeoff.
- **Slab nesting** `src/screens/SlabNesting.tsx`: slab photo with pieces overlaid, drag/rotate, yield %.
- **Pricing setup**: editable vendor rates and materials.
- **Database schema** `supabase/schema.sql` for phase 2 cloud sync.

Data is stored on the device for now (localStorage, photos in IndexedDB).

## Next phases
2. Supabase auth + sync, quote → invoice, payment tracking
3. Client quote PDF + vendor work order, email sending
4. Gantt schedule, CRM, dashboard, per-job photo folders

## Run
```
npm install
npm run dev      # local dev server
npx vitest run   # pricing tests
npx vite build   # single-file build in dist/index.html
```
