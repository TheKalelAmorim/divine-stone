# Next updates — notes

## 1. Cloud sync across devices
- Everything entered in the app (jobs, clients, drawings, layouts, slabs and photos, prices, settings) is saved to the cloud, not just on the device.
- Open the app on the phone, iPad or computer and see the same, up-to-date data.
- Changes on one device show up on the others.
- Planned stack per CLAUDE.md: Supabase (database plus photo storage); the schema already exists in `supabase/`.
- Open questions for later:
  - Sign-in: just the owner, or employees too?
  - Offline: keep working with no signal and sync when back online?
