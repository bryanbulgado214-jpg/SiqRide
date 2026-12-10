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
- **Profiles are created by a trigger on `auth.users`** (`00006_profile_on_signup.sql`) from the `signUp()` metadata (`full_name`, `role`, `phone`). Don't insert profiles from the app: with email confirmation on there's no session yet.
- **Setup:** README.md has the steps for a hosted Supabase project (`npm run db:bundle`, paste `supabase/setup.sql` into the SQL editor, `.env.local` from `.env.example`). No Docker on the dev machine, so no local Supabase.
- **Guests read listings through `public_profiles`** (name and photo of approved owners and reviewers; `00008_guest_browsing.sql`). Never embed `profiles` in guest-visible queries: full profiles (email, phone) are only visible to the user, their booking counterparties and admins. The `vehicle-photos` bucket is public; the document buckets stay private.
- **Mock payments are off by default.** For testing only, run in the SQL editor: `INSERT INTO app_settings (key, value) VALUES ('allow_mock_payments', 'on');` (`app_settings` is unreadable from the API; hosted Supabase does not allow `ALTER DATABASE ... SET` for custom settings).
- **Database tests:** `npm run test:db` runs all migrations in PGlite (in-memory Postgres) and checks the security rules as real users. Add a test for every new policy or trigger.
- Schema and policies: `supabase/migrations/`. Seed data: `supabase/seed.sql`.

## Key product decision: web-first, app second

Most tourists stay on the island for only a few days and won't install an app for one trip. So:

- **Primary entry point is a progressive web app (PWA).** Tourists scan a QR code (pier, resorts, rental stalls) and the app opens in their browser with nothing to install. They can still tap "Add to Home Screen." (PWA manifest/service worker: not added yet.)
- **A native app is second, mainly for owners.** Because the app needs a server (server actions, SSR), it can't be bundled offline into Capacitor without a rewrite. Plan: Android owners use the installed PWA first; for the Play Store, wrap the PWA as a Trusted Web Activity; Capacitor loading the hosted site is the fallback. Decided December 2026 after evaluating Expo, Flutter and Capacitor (an earlier Vite + Capacitor spike is on the local branch `spike/vite-capacitor`, not pushed).
- **Notifications:** iOS only supports web push for PWAs added to the home screen, so important booking updates (accepted, rejected, payment verified) should also go out by SMS or email. In-app today (`00009_notifications.sql`): an **Alerts** tab with a live unread badge for every role (`useUnreadNotifications`, Supabase Realtime) plus a toast while the app is open; new messages notify the other person through a trigger (one unread notification per chat); open chats update live. Owners also get a badge on **Messages** (chats with unread messages); their Alerts badge counts everything else, and those chat notifications clear only when the chat is opened. Renters have no Messages tab, so their Alerts count messages too. Login/logout are server actions, so `AuthProvider` re-checks the session cookie on every page change; call `notificationsChanged()` after marking notifications read so the badges recount at once. Nothing reaches people while the app is closed yet (no email/SMS/web push). Any query on `notifications` must filter `user_id`: admins can read everyone's.

## User roles

### Tourist / renter
- Can browse, search and filter scooters (location, dates, price) **without an account**: `/`, `/renter`, search and vehicle pages are open to guests (`isGuestBrowsable` in `src/lib/safe-next.ts`, used by `src/proxy.ts`). "Book" sends guests to sign-up or login with `?next=` back to the vehicle and dates; always pass `next` through `safeNext()`. Search does not filter by dates or price yet
- Must register and pass verification **when they tap "Book"**, not at first launch
- Verification: driver's license (front, back, number, expiry), selfie match, profile details, emergency contact. Built at `/renter/verify` (`00010_renter_verification_details.sql`): sign-up is account-only; "Book" sends unverified renters there with `?next=` back to the vehicle. Photos upload from the browser straight to the renter's own folder in the private `licenses`/`selfies` buckets (`src/lib/verification/upload-photo.ts`, shrunk to 1600px), not through a server action (body size limit). The guard rejects incomplete or expired submissions and photos outside the renter's folder; admins get an Alerts notification and review photos via signed URLs, and must give a reason to reject
- **Automatic verification** (`00011_auto_verification_and_pickup_check.sql`, `src/lib/verification/auto-check.ts`): when `AUTO_VERIFICATION_SECRET` is set (matching `app_settings.auto_verification_secret`), `submitVerification` sends the license photos (never the selfie) to Claude, which only reports facts; code in `decide()` picks approve / retry (renter fixes it, max 2 tries) / review (admins notified). `record_auto_verification` requires the secret, so renters can't approve themselves. Any API error or refusal goes to review. Without the secret, every submission goes to admins as before. Credentials: `ant auth login` locally or `ANTHROPIC_API_KEY`
- **License check at pickup:** for `paid_confirmed` bookings the owner sees the renter's license (`get_booking_renter_license`, storage policy for the front photo only) and taps "License checked" (`mark_license_checked`). The database won't let a booking reach `completed` until `license_checked_at` is set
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
- **Supabase (dev):** project `siqride` in the "Officient CPS" org, Free plan, Singapore (`https://eetveftpqrfjkuviphba.supabase.co`). Email confirmation is off and mock payments are on, for testing only.

## Status (as of December 2026)

- Roadmap weeks 1–2 done (scope, roles, journeys, research, low-fi wireframes); week 3 (design system, hi-fi UI) was in progress when the roadmap paused on June 30.
- Separately, a first full build of the app (all three roles) was pushed on August 3, 2026. On December 9, 2026 it was run end to end against the hosted dev project (see "Where things live"): guest browsing → sign-up at "Book" → admin approvals → booking → owner accept → mock payment → chat → complete → review. Bugs found and fixed: admins landed on `/renter` after login, and nothing linked to the review form. The owner application and renter verification rows had to be created by hand in SQL (next step 2).
- December 2026 review found RLS holes (self-verification, unchecked booking/payment inserts) and policies that blocked owner accept/complete. Fixed on branch `fix/rls-security`.

## Next steps

1. Merge PRs #1 (security) and #2 (build), then the `feat/supabase-setup` branch (hosted Supabase setup, guest browsing, login and review fixes)
2. **Owner applications never reach admins:** the owner/driver register page doesn't upload documents or create an `owner_driver_applications` row (`uploadOwnerDocs` is never called, and uploads through a server action hit the body size limit). Fix the same way as renter verification (browser upload + guard checks). Renter verification is done (branch `feat/renter-verification`)
3. Search: filter by dates (hide vehicles booked for them) and price
4. Manual payment: GCash/Maya proof upload by the renter, verification by the owner; update booking states
5. PWA manifest + service worker; SMS/email for key booking updates
6. Update the roadmap for the web-first plan and new dates
