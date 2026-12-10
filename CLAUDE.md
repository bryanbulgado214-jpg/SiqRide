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
  - Writes that touch another user's data go through `SECURITY DEFINER` functions: `notify_user` (use `notify()` from `src/lib/notify.ts`, never insert into `notifications`), `record_pickup_payment`, `report_no_show`, `confirm_pickup_by_renter`/`confirm_return_by_renter` (pay at pickup) and `confirm_mock_payment`. Admin flags are raised only inside the database (`flag_booking`, not callable from the API).
  - Postgres reuses an UPDATE policy's `USING` as its `WITH CHECK` when none is given, which blocks status changes. Always write an explicit `WITH CHECK`.
- **Profiles are created by a trigger on `auth.users`** (`00006_profile_on_signup.sql`) from the `signUp()` metadata (`full_name`, `role`, `phone`). Don't insert profiles from the app: with email confirmation on there's no session yet.
- **Setup:** README.md has the steps for a hosted Supabase project (`npm run db:bundle`, paste `supabase/setup.sql` into the SQL editor, `.env.local` from `.env.example`). No Docker on the dev machine, so no local Supabase.
- **Guests read listings through `public_profiles`** (name and photo of approved owners and reviewers; `00008_guest_browsing.sql`). Never embed `profiles` in guest-visible queries: full profiles (email, phone) are only visible to the user, their booking counterparties and admins. The `vehicle-photos` bucket is public; the document buckets stay private.
- **Mock payments are off by default** and no longer in the UI (renters pay the owner at pickup). The `confirm_mock_payment` function remains for tests; to enable it: `INSERT INTO app_settings (key, value) VALUES ('allow_mock_payments', 'on');` (`app_settings` is unreadable from the API; hosted Supabase does not allow `ALTER DATABASE ... SET` for custom settings).
- **New enum values** (`ALTER TYPE ... ADD VALUE`) can't be used in the same transaction that adds them, and `setup.sql` is one transaction: mention them only inside plpgsql bodies or compare `status::text` (see `00012_manual_payments.sql`).
- **Database tests:** `npm run test:db` runs all migrations in PGlite (in-memory Postgres) and checks the security rules as real users. Add a test for every new policy or trigger.
- Schema and policies: `supabase/migrations/`. Seed data: `supabase/seed.sql`.

## Key product decision: web-first, app second

Most tourists stay on the island for only a few days and won't install an app for one trip. So:

- **Primary entry point is a progressive web app (PWA).** Tourists scan a QR code (pier, resorts, rental stalls) and the app opens in their browser with nothing to install. They can still tap "Add to Home Screen." (PWA manifest/service worker: not added yet.)
- **A native app is second, mainly for owners.** Because the app needs a server (server actions, SSR), it can't be bundled offline into Capacitor without a rewrite. Plan: Android owners use the installed PWA first; for the Play Store, wrap the PWA as a Trusted Web Activity; Capacitor loading the hosted site is the fallback. Decided December 2026 after evaluating Expo, Flutter and Capacitor (an earlier Vite + Capacitor spike is on the local branch `spike/vite-capacitor`, not pushed).
- **Notifications:** iOS only supports web push for PWAs added to the home screen, so important booking updates (accepted, rejected, payment verified) should also go out by SMS or email. In-app today (`00009_notifications.sql`): an **Alerts** tab with a live unread badge for every role (`useUnreadNotifications`, Supabase Realtime) plus a toast while the app is open; new messages notify the other person through a trigger (one unread notification per chat); open chats update live. Owners also get a badge on **Messages** (chats with unread messages); their Alerts badge counts everything else, and those chat notifications clear only when the chat is opened. Renters have no Messages tab, so their Alerts count messages too. Login/logout are server actions, so `AuthProvider` re-checks the session cookie on every page change; call `notificationsChanged()` after marking notifications read so the badges recount at once. **Scheduled reminders** (`00014_blocked_dates_and_reminders.sql`): `send_booking_reminders()` runs every 15 minutes through pg_cron (job `siqride-booking-reminders`; PGlite has no pg_cron, so tests call it with a fixed `p_now`). It expires unanswered requests, sends pickup-day and return-day reminders, asks renters "Did you get your scooter?"/"When did you return it?", nudges owners to record payments and mark rentals completed, and flags bookings past their return date with no payment (`payment_not_recorded`). Each reminder goes out once per booking (`booking_reminders`). **Email alerts** (`00018_email_alerts.sql`): every row inserted into `notifications` (app, trigger or reminder job) is queued in `email_outbox` and sent by `send_pending_emails()` every minute (pg_cron job `siqride-send-emails`) straight from the database to Resend's API with pg_net, so no hosted app is needed. The Resend key lives in Vault (`resend_api_key`); `app_settings` holds `email_from` and `app_url` (README step 5). Chat alerts wait 15 minutes; anything read in the app first, from someone who turned emails off (`profiles.email_alerts`, switch on every profile page), or older than two days is skipped. Mail goes to the `auth.users` address. Emails use the notification's title and body, so write those as full sentences that make sense outside the app. Not yet: SMS and web push. Any query on `notifications` must filter `user_id`: admins can read everyone's.

## User roles

### Tourist / renter
- Can browse, search and filter scooters (location, dates, price) **without an account**: `/`, `/renter`, search and vehicle pages are open to guests (`isGuestBrowsable` in `src/lib/safe-next.ts`, used by `src/proxy.ts`). "Book" sends guests to sign-up or login with `?next=` back to the vehicle and dates; always pass `next` through `safeNext()`. Search does not filter by dates or price yet
- Must register and pass verification **when they tap "Book"**, not at first launch
- Verification: driver's license (front, back, number, expiry), selfie match, profile details, emergency contact. Built at `/renter/verify` (`00010_renter_verification_details.sql`): sign-up is account-only; "Book" sends unverified renters there with `?next=` back to the vehicle. Photos upload from the browser straight to the renter's own folder in the private `licenses`/`selfies` buckets (`src/lib/upload-photo.ts`, shrunk to 1600px), not through a server action (body size limit). The guard rejects incomplete or expired submissions and photos outside the renter's folder; admins get an Alerts notification and review photos via signed URLs, and must give a reason to reject
- **Automatic verification** (`00011_auto_verification_and_pickup_check.sql`, `src/lib/verification/auto-check.ts`): when `AUTO_VERIFICATION_SECRET` is set (matching `app_settings.auto_verification_secret`), `submitVerification` sends the license photos (never the selfie) to Claude, which only reports facts; code in `decide()` picks approve / retry (renter fixes it, max 2 tries) / review (admins notified). `record_auto_verification` requires the secret, so renters can't approve themselves. Any API error or refusal goes to review. Without the secret, every submission goes to admins as before. Credentials: `ant auth login` locally or `ANTHROPIC_API_KEY`
- **License check at pickup:** from acceptance (`accepted_awaiting_payment`, `paid_confirmed`) the owner sees the renter's license (`get_booking_renter_license`, storage policy for the front photo only) and taps "License checked" (`mark_license_checked`). It must be checked before the owner can record the payment, and the database won't let a booking reach `completed` until `license_checked_at` is set
- When booking, can **pin the pickup/delivery point on a map** or use their phone's location (`00015_pickup_pin.sql`: `pickup_lat`/`pickup_lng`, must be on Siquijor, fixed after booking; the text field becomes landmarks/directions). Owner and renter booking pages show the pin with an "Open in Google Maps" link. The map is Leaflet with OpenStreetMap tiles (`src/components/map/`, no API key); OSM's tile policy is fine for light use, so switch to a tile provider (e.g. MapTiler, Stadia) before real traffic. Tuktuk requests still use text only
- Books scooters, pays the owner at pickup, confirms pickup and return date in the app (or reports an owner no-show), and leaves reviews after the rental
- Cannot create listings, approve bookings, or use admin functions

### Owner / operator
- Creates and edits listings (details, price, photos) and manages availability: **blocked dates** at `/owner/vehicles/[id]/availability` (`vehicle_blocks`, reason: personal, maintenance, walk-in customer, other). Renters can't book blocked days and only see "Not available" ranges (`get_vehicle_unavailable_dates`, also open to guests); owners can't block over a confirmed booking or accept a request over their own block
- Accepts or rejects booking requests, checks the license and records the payment at pickup (or reports a renter no-show)
- Cannot approve other owners or use admin functions
- Owner accounts need admin approval (`00016_owner_applications.sql`): sign-up (`/register/owner-driver`) is account-only; the owner then fills in `/apply` (government ID front/back, selfie, ID type, town on Siquijor). Photos upload from the browser to the private `ids`/`selfies` buckets (`uploadPrivatePhoto`); the guard checks the submission is complete and uses the applicant's own uploads, and tuktuk drivers must send a driver's license. Admins get an Alerts notification, review the photos via signed URLs at `/admin/owner-driver-approvals`, and must give a reason to reject; the applicant fixes it and resubmits at `/apply`. Until approved, `src/proxy.ts` sends owners and drivers from `/owner` to `/apply`
- **Rental businesses and fleets** (`00017_rental_businesses_and_fleets.sql`): at `/apply` an owner can choose "Rental business" and add the business name, DTI/SEC/CDA registration number, number of vehicles and a photo of the mayor's/business permit (checked by `guard_owner_application_business`; tuktuk-only drivers can't be businesses). Admins review it with the owner's ID. Renters see "Rented by <business> · Verified rental business" (`public_profiles.business_name`, `listed_vehicles`). An approved individual can't switch to a business yet
- **Every vehicle is verified on its own:** a listing sent for review needs photos of its LTO CR and latest OR (plus a deed of sale if it isn't in the owner's name) in the private `vehicle-docs` bucket. Listing photos and papers upload from the browser. A plate can only be listed once (`plate_is_listed`, ignoring spaces, dashes and case). Changing the plate or papers of a listed vehicle sends it back to `pending_approval`. Admins see the papers via signed URLs at `/admin/vehicle-approvals` (grouped by owner) and must give a reason to reject; the owner fixes it on the edit page ("Save and send for review"). Admins get one "Listings to review" alert until they read it, not one per vehicle. Owners copy a listing with "Add another" (`/owner/vehicles/new?copy=<id>`) for fleets of the same model. Listings approved before 00017 have no papers

### Admin
- Approves or rejects owner registrations and listings
- Sees all bookings, suspends accounts, and can manually change booking status
- Cannot change core system settings, the database structure or server configuration (those are developer-only)

## Business rules

- **No booking goes through unless the renter is verified** (enforced in the database).
- **Pay at pickup** (decided December 2026, `00013_pay_at_pickup.sql`; replaced 00012's pay-first receipt flow because renters paying before seeing the scooter could be scammed by no-show owners). Nothing is paid upfront. When the owner accepts, the chat opens and the renter sees how the owner takes payment: cash (default) and/or GCash/Maya (`/owner/profile/payment-details`, optional; `get_booking_payment_details`). At pickup the owner checks the license, takes the money and records method and optional reference (`record_pickup_payment`) → `paid_confirmed`. From the pickup date either side can report a no-show (`report_no_show`, cancels the booking); an owner reported twice in 90 days has their listings set back to `pending_approval`. Foreign cards need PayMongo/Xendit and a registered business: later.
- **How SiqRide makes money: commission billed to owners** (decided December 2026), like "pay at the property" on hotel sites. Each booking stores `commission_rate`/`commission_amount` at creation (`app_settings 'commission_percent'`, default 10%; users can't change them). It's owed once the owner records the payment (`paid_confirmed`/`completed`). Admins record what owners pay in `commission_payments` (`/admin/commissions`); owners see their balance on Earnings. Leakage (renter and owner dealing off-app, or booking fewer days than they ride) is the main risk: keep the fee modest and the app worth using. Checks in 00013: dates can't change after acceptance; cancelling an accepted booking and rebooking the same owner for less within 7 days keeps the original commission (`commission_basis_booking_id`); the renter confirms pickup and return date separately. Mismatches raise `booking_flags` for admins (`/admin/flags`). Blocking the dates of an accepted booking cancelled in the last 14 days (including a reported renter no-show), or blocking from the day a rental ends, raises `blocked_after_booking` (00014)
- Booking states should include at least: requested → accepted/rejected → payment uploaded → payment verified → active → completed (plus cancelled). Admins can override. (Current enum: `pending_owner_response → accepted_awaiting_payment` ("Confirmed · pay at pickup") `→ paid_confirmed` ("Rental under way") `→ completed`, plus `declined`, `expired`, `cancelled` (with `no_show_by` for no-shows). `payment_submitted` is from 00012 and no longer used.)

## Where things live

- **Code:** https://github.com/bryanbulgado214-jpg/SiqRide (default branch `master`)
- **Roadmap / tracker:** Google Sheet "SiqRide" (10-week roadmap): https://docs.google.com/spreadsheets/d/1Yc3lvD7ENgl7J-kwFkDNZHVQaDCQI8c1_xwTpag8hlA/edit
- **Shared Drive folder:** https://drive.google.com/drive/folders/179ffnJ1XmsFhhRdeP0iLz-Hiu-GrF5V6 (logo, user roles diagram, wireframes)
- **Designs:** Figma
- **Supabase (dev):** project `siqride` in the "Officient CPS" org, Free plan, Singapore (`https://eetveftpqrfjkuviphba.supabase.co`). Email confirmation is off and mock payments are on, for testing only.

## Status (as of December 2026)

- Roadmap weeks 1–2 done (scope, roles, journeys, research, low-fi wireframes); week 3 (design system, hi-fi UI) was in progress when the roadmap paused on June 30.
- Separately, a first full build of the app (all three roles) was pushed on August 3, 2026. On December 9, 2026 it was run end to end against the hosted dev project (see "Where things live"): guest browsing → sign-up at "Book" → admin approvals → booking → owner accept → mock payment → chat → complete → review. Bugs found and fixed: admins landed on `/renter` after login, and nothing linked to the review form. The owner application and renter verification rows had to be created by hand in SQL (both fixed since: renter verification and owner applications).
- December 2026 review found RLS holes (self-verification, unchecked booking/payment inserts) and policies that blocked owner accept/complete. Fixed on branch `fix/rls-security`.

## Next steps

1. Merge PRs #1 (security) and #2 (build), then the `feat/supabase-setup` branch (hosted Supabase setup, guest browsing, login and review fixes)
2. Owner applications, rental businesses and per-vehicle CR/OR checks: done (branch `feat/manual-payments`, 00016–00017). Follow-ups: let approved individual owners upgrade to a business; staff accounts for businesses; ask for papers on listings approved before 00017; yearly OR and business permit renewals
3. Search: filter by dates (hide vehicles booked or blocked for them: `get_vehicle_unavailable_dates` has the ranges) and price
4. Pay at pickup with commission and admin flags: done (branch `feat/manual-payments`). Follow-ups: commission discount for longer rentals and an "Extend rental" button (Bryan sets rates), email/SMS for reminders, card payments (PayMongo/Xendit), and tuktuk rides still use the mock payment
5. PWA manifest + service worker; SMS for key booking updates (email alerts done in 00018: needs the Resend key and a verified domain to go live)
6. Update the roadmap for the web-first plan and new dates
