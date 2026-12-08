# Next updates — notes

## 1. Cloud sync across devices (built, December 2026)
- **Status:** built. It turns on once the free Supabase project exists (setup steps below).
- **What syncs:** jobs, clients, rates, settings and photos, to every device signed in to the same account.
- **How it works:**
  - Each device keeps its own copy, so the app works with no signal and syncs when back online.
  - Syncs run after each change, when the app comes back to the front, and every 30 seconds.
  - If the same job is changed on two devices before syncing, the latest save wins.
- **First sign-in on a device:**
  - Jobs only on that device are uploaded, so nothing already on a phone or computer is lost.
  - Copies already in the cloud win over that device's copy of the same job (the sample jobs).
  - Sample jobs deleted on one device stay deleted.
- **Photos:** stored as files in the private "photos" bucket. Records only hold a reference, so each photo uploads once.
- **Code:** `src/cloud/` (api.ts, images.ts, sync.ts, useCloud.ts). Database setup: `supabase/cloud-sync.sql`.
- **Supabase setup:**
  1. Create a free project at supabase.com.
  2. In the SQL Editor, run `supabase/cloud-sync.sql`.
  3. Under Authentication → Email, turn off "Confirm email".
  4. Copy the Project URL and the anon / publishable key. Put them in `BUILT_IN` in `src/cloud/api.ts`, or paste them under Rates → Cloud sync.
  5. Create the account on the device that has the jobs, then sign in on the others.
  6. Optional: turn off new sign-ups.
- **Free plan:**
  - 500 MB database and 1 GB of photo storage.
  - The project pauses after a week of no use. Nothing is lost: press Restore in Supabase.

## 2. Fabricator price list: Granite & Marble Pro (contractors)
Built into Rates and the pricing engine (all editable under Rates). Material is not included: slabs are bought separately.

**Fabrication and installation (per sq ft)**
- Fabrication: default $14. Granite $14, Marble $20, Porcelain $45, Quartz $14, Quartzite $25.
- Installation: $12.
- Pure White quartz, fabrication and installation: $39 per sq ft (a per-job switch).

**Waterfalls**
- Waterfall installation: default $100. Porcelain $150, Quartzite $150.
- Waterfalls on both sides of an island: $100 each, plus the sq ft.

**Finished edges (per linear foot)**

| Edge | Rate |
|---|---|
| 1/4 round, eased, square | $0 |
| Bevel, half bullnose | $5 |
| Demi bullnose, double bevel | $10 |
| Miter | $15 |
| Bullnose | $20 |
| Reverse bevel | $25 |
| Cove, DuPont, lamination, ogee | $30 |
| Special edge (Ritz Carlton) | $40 |

**Appliance edges (per linear foot):** default $0. Porcelain $15.

**Curves and bumpouts:** bump-out arcs $100, bump-in arcs $100. All other corners and bumpouts $0.

**Cutouts**
- Undermount: default $100. Quartzite $150, Dekton $200, Porcelain $200.
- Drop-in $50. Farmhouse $50. Faucet $0. Outlet $0.
- Cooktop: default $50. Dekton, Porcelain and Quartzite $100.
- Integrated sink: $1,200.

**Sinks they sell**

| Sink | Price |
|---|---|
| Kitchen standard square, 30 × 18 | $230 |
| Kitchen small square, 23 × 18 | $180 |
| Kitchen standard round, 30 × 18 | $120 |
| Kitchen small stainless round corner, 23 × 18 | $110 |
| Bathroom oval porcelain, 17 × 14 | $80 |
| Bathroom standard square porcelain, 18 × 13 | $60 |
| Bathroom small square porcelain, 16 × 11 | $55 |
| Customer sinks | $0 |

**Other items (off unless picked on the job)**
- Removal and disposal: $450.
- Electrical move: $450.
- Plumbing hook-up: $300.

## 3. Pricing and material
- **Client-supplied slabs:** the quote still shows how many slabs the client needs, with "Client supplied" in place of a price ($0).
- **Price tab:**
  - The material section (stone, who buys the slabs, price per slab for this job, slabs from the Layout) sits with "Who's building it".
  - Markup (the price adjustment) is its own card under it.

## 4. Done in this round
- Layout no longer resets after visiting Send or Price.
- The Snap button floats on the canvas, top right, styled like Undo and Fit All.
- Logo added: on quotes, invoices and layout sheets, in the app header, and as the iPhone home-screen icon. The original file is kept in `brand/`.

## 5. GMP square feet (measured like Moraware)
- GMP bills from Moraware, so the app measures GMP's square feet the same way: from the drawn runs. Bump-ins, inward arches and corner radii don't reduce the area (bump-outs still add theirs). The total is rounded up to the next whole sq ft.
- Price tab → GMP options → "Square feet they charge" shows that number. You can type GMP's own figure to override it for the job.
- Sergio Almeida: the app had 92.5 exact sq ft and Moraware had 108. Still to check against Moraware's Counter Dimensions where the rest of the gap comes from.
