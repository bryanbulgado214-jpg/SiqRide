# SiqRide

Scooter and tuktuk rentals for tourists in Siquijor, Philippines. Next.js 16 + Supabase. Product context and conventions are in [CLAUDE.md](CLAUDE.md).

## Run it locally

You need Node 20+ and a Supabase project (the free plan is fine).

### 1. Create the Supabase project

1. Sign in at [supabase.com](https://supabase.com) and create a new project (region: **Southeast Asia (Singapore)** is closest to Siquijor). Save the database password somewhere safe; you won't need it for the steps below.
2. **Authentication → Sign In / Providers → Email:** turn off **Confirm email** for development, so new accounts can sign in and upload documents straight away. Turn it back on before real users sign up.

### 2. Create the database

```bash
npm install
npm run db:bundle        # writes supabase/setup.sql from supabase/migrations/
```

In the dashboard open **SQL Editor → New query**, paste the whole of `supabase/setup.sql`, and click **Run**. It creates the tables, security rules, storage buckets and functions in one transaction (if anything fails, nothing is applied).

SiqRide's commission on each booking defaults to 10%. To change it (applies to new bookings only):

```sql
INSERT INTO app_settings (key, value) VALUES ('commission_percent', '10')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
```

Booking reminders (pickup day, return day, expired requests) run every 15 minutes through the **pg_cron** extension, which the setup turns on. To check the schedule: `SELECT jobname, schedule, active FROM cron.job;` and recent runs: `SELECT status, return_message, start_time FROM cron.job_run_details ORDER BY start_time DESC LIMIT 5;`

Don't run `supabase/seed.sql` on a hosted project: it inserts profiles without real auth accounts. It's only used by the database tests.

### 3. Connect the app

```bash
cp .env.example .env.local
```

Fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` from **Project Settings → API** (or the **Connect** button). Then:

```bash
npm run dev              # http://localhost:3000
```

### 4. Automatic license checks (optional)

Without this, every renter's license waits for an admin. With it, the app checks the license photos with Claude (Anthropic's AI) in about 10–20 seconds and approves, asks the renter to retake, or sends unclear cases to an admin. The owner still checks the license and the person at pickup.

1. In the SQL editor, create a secret the app server shares with the database:

   ```sql
   INSERT INTO app_settings (key, value)
   SELECT 'auto_verification_secret', replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-','')
   RETURNING value;
   ```

2. Put the returned value in `.env.local` as `AUTO_VERIFICATION_SECRET=...` (never with a `NEXT_PUBLIC_` prefix).
3. Give the server Claude API access: on your own machine run `ant auth login` (Claude Console sign-in), or set `ANTHROPIC_API_KEY` in `.env.local`. On a hosting server, use `ANTHROPIC_API_KEY`.
4. Restart `npm run dev`.

If the secret is set but Claude can't be reached, licenses fall back to admin review, so nothing gets approved by mistake.

### 5. Email alerts (optional)

Every in-app alert (new booking request, accepted, declined, reminders, approvals) is also emailed. The database sends them itself every minute through [Resend](https://resend.com) (free plan: 3,000 emails a month, 100 a day), so it works whether or not the app is hosted yet. Without a key nothing is sent, and alerts older than two days are dropped rather than sent late. People can turn email alerts off in their profile.

1. Create a Resend account and an API key with "Sending access".
2. To send to anyone, verify a domain you own in Resend (Domains → Add domain, then add the DNS records it shows). Until then Resend only delivers to your own Resend account email, from `onboarding@resend.dev`.
3. In the Supabase SQL editor, store the key in Vault (paste your key in place of `re_...`):

   ```sql
   SELECT vault.create_secret('re_...', 'resend_api_key');
   ```

4. Set the sender and the app's address used in email links:

   ```sql
   INSERT INTO app_settings (key, value) VALUES
     ('email_from', 'SiqRide <alerts@your-domain.com>'),
     ('app_url', 'https://your-app-address')
   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
   ```

To see what went out: `SELECT o.status, o.last_error, o.created_at, n.title FROM email_outbox o JOIN notifications n ON n.id = o.notification_id ORDER BY o.created_at DESC LIMIT 20;` (`skipped` means it was read in the app first, the person turned emails off, or it was too old). To change the key later: `SELECT vault.update_secret((SELECT id FROM vault.secrets WHERE name = 'resend_api_key'), 're_...');`

### 6. Create test accounts

Sign up in the app at `/register`: one renter, one owner. Then make yourself an admin in the SQL editor:

```sql
UPDATE profiles SET role = 'admin' WHERE email = 'you@example.com';
```

Log in as the admin to approve the owner's application and listings. Renters pay at pickup: owners accept cash by default and can add GCash or Maya under **Profile → Payment details**. To test the pickup steps (no-show, payment) the booking's pickup date must be today or earlier.

## Changing the database

Add a new numbered file in `supabase/migrations/`, add tests for it in `supabase/tests/rls.test.mjs`, and run:

```bash
npm run test:db          # all migrations in in-memory Postgres, ~1 minute
```

Then run **only the new file** in the SQL editor of each Supabase project.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on port 3000 |
| `npm run build` | Production build (includes type checking) |
| `npm run lint` | ESLint |
| `npm run test:db` | Database security tests (PGlite) |
| `npm run test:unit` | Unit tests (license check decisions) |
| `npm run db:bundle` | Bundle all migrations into `supabase/setup.sql` |
| `npm run icons` | Rebuild the app icons from `public/brand/siqride-logo.png` |
