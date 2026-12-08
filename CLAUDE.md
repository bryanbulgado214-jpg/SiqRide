@AGENTS.md

# SiqRide

Scooter (and tuktuk) rental platform for tourists visiting Siquijor, Philippines. Local owners list their scooters, tourists browse and book them, and admins moderate the platform.

**Goal:** a safe, fair, reliable rental experience for tourists that also supports local scooter owners in Siquijor.

## Team

- **Bryan:** project lead / PM, branding, validation interviews
- **Syrel:** tourist-facing design and development
- **Joshua:** owner- and admin-facing design and development

## Stack

- **Next.js 16 (App Router) + Supabase** (Postgres, Auth, Storage), Tailwind 4, Zod. This Next.js version differs from older docs; see AGENTS.md.
- Data access lives in `src/lib/data/*.ts` as server actions (`"use server"`) that use the Supabase anon key with the user's session.
- **Security boundary is Postgres RLS, not the server actions.** The anon key is public, so anyone signed in can call the Supabase API directly. Every business rule that matters (verification before booking, who can change a booking's status, prices) must be enforced in the database. See `supabase/migrations/00005_security_hardening.sql`:
  - `guard_*` triggers restrict API users (`anon`/`authenticated`): allowed status transitions, immutable columns, server-set prices. Admins bypass them (they can override).
  - Writes that touch another user's data go through `SECURITY DEFINER` functions: `notify_user` (use `notify()` from `src/lib/notify.ts`, never insert into `notifications`) and `confirm_mock_payment`.
  - Postgres reuses an UPDATE policy's `USING` as its `WITH CHECK` when none is given, which blocks status changes. Always write an explicit `WITH CHECK`.
- **Mock payments are off by default.** For local testing only: `ALTER DATABASE postgres SET app.allow_mock_payments = 'on';`
- **Database tests:** `npm run test:db` runs all migrations in PGlite (in-memory Postgres) and checks the security rules as real users. Add a test for every new policy or trigger.
- Schema and policies: `supabase/migrations/`. Seed data: `supabase/seed.sql`.

## Key product decision: web-first, app second

Most tourists stay on the island for only a few days and won't install an app for one trip. So:

- **Primary entry point is a progressive web app (PWA).** Tourists scan a QR code (pier, resorts, rental stalls) and the app opens in their browser with nothing to install. They can still tap "Add to Home Screen." (PWA manifest/service worker: not added yet.)
- **A native app is second, mainly for owners.** Because the app needs a server (server actions, SSR), it can't be bundled offline into Capacitor without a rewrite. Plan: Android owners use the installed PWA first; for the Play Store, wrap the PWA as a Trusted Web Activity; Capacitor loading the hosted site is the fallback. Decided December 2026 after evaluating Expo, Flutter and Capacitor (an earlier Vite + Capacitor spike is on the local branch `spike/vite-capacitor`, not pushed).
- **Notifications:** iOS only supports web push for PWAs added to the home screen, so important booking updates (accepted, rejected, payment verified) should also go out by SMS or email.

## User roles

### Tourist / renter
- Can browse, search and filter scooters (location, dates, price) **without an account** (not implemented yet: `/renter/*` currently requires login)
- Must register and pass verification **when they tap "Book"**, not at first launch
- Verification: driver's license (front, back, number, expiry), selfie match, profile details, emergency contact
- Books scooters, uploads proof of payment, and leaves reviews after the rental
- Cannot create listings, approve bookings, or use admin functions

### Owner / operator
- Creates and edits listings (details, price, photos) and manages availability (blocks dates)
- Accepts or rejects booking requests and verifies uploaded payment proof
- Cannot approve other owners or use admin functions
- Owner accounts need admin approval

### Admin
- Approves or rejects owner registrations and listings
- Sees all bookings, suspends accounts, and can manually change booking status
- Cannot change core system settings, the database structure or server configuration (those are developer-only)

## Business rules

- **No booking goes through unless the renter is verified** (enforced in the database).
- Payment for the MVP is manual: the tourist pays the owner (e.g. GCash or Maya) and uploads proof, then the owner confirms it. (Not implemented yet: the code has a "mock" payment that marks the booking paid, plus Xendit/PayMongo placeholders.)
- Booking states should include at least: requested → accepted/rejected → payment uploaded → payment verified → active → completed (plus cancelled). Admins can override. (Current enum: `pending_owner_response → accepted_awaiting_payment → paid_confirmed → completed`, plus `declined`, `expired`, `cancelled`.)

## Where things live

- **Code:** https://github.com/bryanbulgado214-jpg/SiqRide (default branch `master`)
- **Roadmap / tracker:** Google Sheet "SiqRide" (10-week roadmap): https://docs.google.com/spreadsheets/d/1Yc3lvD7ENgl7J-kwFkDNZHVQaDCQI8c1_xwTpag8hlA/edit
- **Shared Drive folder:** https://drive.google.com/drive/folders/179ffnJ1XmsFhhRdeP0iLz-Hiu-GrF5V6 (logo, user roles diagram, wireframes)
- **Designs:** Figma

## Status (as of December 2026)

- Roadmap weeks 1–2 done (scope, roles, journeys, research, low-fi wireframes); week 3 (design system, hi-fi UI) was in progress when the roadmap paused on June 30.
- Separately, a first full build of the app (all three roles) was pushed on August 3, 2026. It has not been run against a real Supabase project yet as far as we know.
- December 2026 review found RLS holes (self-verification, unchecked booking/payment inserts) and policies that blocked owner accept/complete. Fixed on branch `fix/rls-security`.

## Next steps

1. Merge the RLS security fixes; set up a Supabase project and `.env.local` and run the app end to end
2. Guest browsing: make search and vehicle pages public, with verification at "Book"
3. Manual payment: GCash/Maya proof upload by the renter, verification by the owner; update booking states
4. PWA manifest + service worker; SMS/email for key booking updates
5. Update the roadmap for the web-first plan and new dates
