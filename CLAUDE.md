# CLAUDE.md — Divine Stone Concepts Operations & Quoting App

## 1. Project Identity & Core Objective
- **Company:** Divine Stone Concepts
- **Role:** Stone fabrication middleman / contractor managing residential and light commercial countertop jobs.
- **Objective:** A fast, touch-optimized iOS-first (iPhone & iPad) quoting, 2D countertop layout, dual-vendor pricing, invoicing, cloud photo storage, and Gantt scheduling application.
- **Development Philosophy:** Build incrementally, verify math strictly with unit tests, and keep the UI dead-simple for fast on-site usage (modeled after Moraware CounterGo's 90%-use-case simplicity, NOT heavy CAD software).

---

## 2. Recommended Tech Stack & Architecture
- **Frontend / Mobile:** Next.js (App Router) + React + TypeScript configured as an installable iOS Progressive Web App (PWA) OR React Native (Expo) with responsive iPhone/iPad layouts.
- **Styling & UI Library:** Tailwind CSS + `shadcn/ui` (strictly use a single unified component system—do NOT invent custom one-off buttons, modals, or form inputs across pages).
- **2D Layout Canvas:** HTML5 Canvas / `Konva.js` (`react-konva`) with touch-first pinch, drag, tap-to-edit dimensions, and image overlay support.
- **Backend, Auth & Cloud Storage:** Supabase (PostgreSQL for relational data + Supabase Storage buckets for cloud-synced per-job photo folders and slab images).
- **Email & PDF Generation:** `@react-pdf/renderer` (or server-side PDF generation) + Resend/SMTP API for direct emailing of Client Quotes/Invoices and Fabricator Work Orders.

---

## 3. Strict UI & Design Guardrails
- **Theme:** Light mode ONLY. High contrast for bright job sites and stone yards.
- **Color Palette:**
  - **Primary Accent:** Rich, vibrant emerald-mint green (`#10B981` primary, `#059669` hover/active states, `#ECFDF5` subtle tinted backgrounds). Stronger than pastel mint, clean and modern.
  - **Surfaces:** Pure crisp white (`#FFFFFF`) cards/modals over soft slate-white canvas (`#F8FAFC`).
  - **Typography & Borders:** Deep slate (`#0F172A`) primary text, muted slate (`#64748B`) secondary labels, subtle `#E2E8F0` borders.
- **Touch & Mobile Rules:**
  - Every interactive button, canvas handle, and Gantt bar must have a minimum `44x44px` touch target for iPhone/iPad usability.
  - Never hide internal margin/cost numbers on client-facing previews or PDFs. Always separate `Internal Cost View` from `Client Quote View`.

---

## 4. Core Features & Business Logic

### A. Moraware-Style 2D Countertop Layout & Slab Nesting
- **Drawing Canvas:** Tap/drag or enter exact inch dimensions to create rectangles, L-shapes, islands, and backsplashes.
- **Auto-Calculations:**
  - Convert square inches to square feet: `sq_ft = (width_in * length_in) / 144` (rounded consistently to 2 decimal places).
  - Calculate linear feet (`ln_ft = edge_in / 12`) grouped by assigned edge profile.
- **Edges & Cutouts:** Tap any perimeter edge to assign profile (`Flat Polish / Eased` — one profile, same edge; `Bevel`, `Bullnose`, `Ogee`, `Mitered`). Drag/drop markers for `Undermount Sink`, `Top-Mount Sink`, `Farmhouse Sink`, `Cooktop`, `Faucet Hole`, and `Electrical Outlet`.
- **Slab Photo Overlay:** Upload or capture a slab photo and overlay scaled 2D countertop pieces on top (with drag and rotation) to visualize vein flow and slab yield.

### B. Dual-Vendor & Independent Installer Cost Engine (CRITICAL MATH RULES)
All pricing calculations must live in a dedicated, pure TypeScript module (`lib/pricingEngine.ts`) with zero UI coupling.

1. **Vendor A — Slab Cutters (Per-Slab Pricing Model):**
   - `Material Cost` = `(Number of Slabs Used * Slab Unit Cost) * (1 + Slab Markup %)` (slab bought separately)
   - `Cutting Cost` = `Slabs * Per-Slab Rate by stone type` (blade only): $300 Dolomite/Granite/Limestone/Marble/Quartz/Travertine; $350 Caesarstone/Neolith/Porcelain; $400 Dekton/Onyx/Quartzite
   - `Edge Cost` = `Sum(Edge Linear Feet * Vendor A Edge Rate per Profile)` — known: Flat Polish/Eased $10/LF, Mitered $15/LF (others TBD)
   - `Cutout Cost` = Sink $65, Integrated sink $275, Cooktop $65, Outlet $25 (faucet TBD)
   - `Add-ons` (optional per job): Template transfer $50/job, Vein matching $50/slab, 3D rendering $50/slab
   - **Slab Cutters does NOT install** — jobs with them always use the Independent Installer.

2. **Vendor B — Granite & Marble Pro, "GMP" (Per-Square-Foot Pricing Model):**
   - `Base Fab/Install Cost` = `Total New Sq Ft * Vendor B Sq Ft Rate` (note: `Flat Polish` edge is `$0.00` extra; only charge linear-foot upcharges when a non-standard specialty edge is selected).
   - `Specialty Edge Cost` = `Sum(Non-Flat-Polish Linear Feet * Vendor B Specialty Edge Rate)`
   - `Cutout Cost` = `(Sink Count * Vendor B Sink Rate) + (Cooktop/Outlet fees if applicable)`
   - `Slab Markup` = GMP's rate does NOT include material; slabs are always bought separately and marked up.

3. **Independent Installer Option (Two-Tier Sq Ft Rates):**
   - Activated via `"Vendor Fab Only (Use Independent Installer)"` toggle.
   - Supports **two distinct per-sq-ft rates**:
     - `Install Cost` = `New Countertop Sq Ft * Installer Install Rate ($/sq ft)`
     - `Removal / Tear-Out Cost` = `Existing Removal Sq Ft * Installer Removal Rate ($/sq ft)` (note: existing tear-out sq ft may differ from new countertop sq ft).

4. **Ancillary Prep Work & Middleman Margin:**
   - Custom line items for: `Bar-to-Peninsula Cutdown`, `Drywall Repair`, `Electrical Rerouting`, `Plumbing Disconnect/Reconnect`, and `Custom Misc`.
   - Every cost bucket tracks `base_cost` and `markup_type` (`percentage` or `flat_dollar`), outputting:
     - `Total Job Cost`
     - `Client Quote Total`
     - `Net Profit ($)` = `Client Quote Total - Total Job Cost`
     - `Gross Margin (%)` = `(Net Profit / Client Quote Total) * 100`

### C. Quoting, Invoicing & Dual-Output Emailing
- **1-Click Quote-to-Invoice:** Approving a quote clones/transitions it into an Invoice preserving layout snapshots, line items, and client details.
- **Payment Tracking:** Log partial deposits (e.g., 50% down), progress payments, payment methods (`Zelle`, `Check`, `Card`, `Cash`, `ACH`), and auto-calculate `Balance Due`. Statuses: `Draft`, `Sent`, `Approved`, `Deposit Paid`, `Paid in Full`, `Overdue`.
- **Two Distinct Email / PDF Templates:**
  1. **Client Quote / Invoice:** Branded for *Divine Stone Concepts*, showing 2D layout, stone specs, scope of work, and client-facing prices ONLY.
  2. **Vendor Work Order / PO:** Strips all client markups/margins and sends the 2D layout, cutout counts, edge specs, and pre-calculated vendor cost breakdown directly to Vendor A or Vendor B for fast verification.

### D. Cloud-Based Per-Job Photo Folders
- Every `job_id` has a dedicated cloud folder (`jobs/{job_id}/photos/`) in Supabase Storage.
- **Post-Quote Reference Capture:** From any quote or active job, tap `Add Reference Photos` to capture via iOS camera or upload from camera roll (auto-compress images client-side to max `1600px` width before upload for fast cellular sync).
- **Metadata & Visibility:** Support quick tags (`Site / Existing`, `Slab / Yard`, `Layout / Sketch`, `Install / Completed`), captions, and a boolean `include_in_client_pdf` toggle (default `false` so reference photos stay internal unless explicitly shared).

### E. Construction Gantt Chart & Pipeline Calendar
- Interactive horizontal timeline (Gantt view) across active jobs with touch-friendly date bars.
- **Mandatory Job Phases (Color-Coded):**
  1. `Estimate / Quote`
  2. `Waiting Period` (explicitly tracks idle gaps waiting on slabs, cabinets, or approvals)
  3. `Templating`
  4. `Fabrication`
  5. `Installation`

### F. Minimalist CRM & Analytics Dashboard
- **CRM:** Store Client Name, Address, Phone, Email, Referral Source (`Church`, `Friend`, `Repeat`, `Other`), Notes, and linked Jobs/Invoices. Keep schema clean and extensible without enterprise bloat.
- **Dashboard Metrics:**
  - Monthly Revenue & Monthly Net Profit (`$`)
  - Average Gross Margin (`%`)
  - Upcoming Installation Dates list (sorted soonest first)
  - Unpaid / Open Invoice Balances (`$`)

---

## 5. Execution Rules for Claude
1. **Plan First:** Before writing code for any major module, output a concise file/schema plan and wait for confirmation if requirements are ambiguous.
2. **Phase Order:**
   - **Phase 1:** Database schema, seed data (Vendor A, Vendor B, Independent Installer two-tier rates, 3 sample jobs), and `lib/pricingEngine.ts` with unit tests.
   - **Phase 2:** Moraware-style 2D layout canvas + slab photo overlay + pricing calculator UI.
   - **Phase 3:** Quote-to-Invoice flow, payment tracking, dual PDF/email templates, and cloud job photo folders.
   - **Phase 4:** Construction Gantt chart, lightweight CRM, and analytics dashboard.
3. **Zero Silent Shortcuts:** Never hardcode vendor rates in UI components—always pull from editable vendor rate settings in the database.