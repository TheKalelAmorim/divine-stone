# Next updates — notes

## 1. Cloud sync across devices
- Everything entered in the app (jobs, clients, drawings, layouts, slabs and photos, prices, settings) is saved to the cloud, not just on the device.
- Open the app on the phone, iPad or computer and see the same, up-to-date data.
- Changes on one device show up on the others.
- Planned stack per CLAUDE.md: Supabase (database plus photo storage); the schema already exists in `supabase/`.
- Open questions for later:
  - Sign-in: just the owner, or employees too?
  - Offline: keep working with no signal and sync when back online?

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
