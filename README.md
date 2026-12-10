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

For the mock payment button to work in development, also run:

```sql
INSERT INTO app_settings (key, value) VALUES ('allow_mock_payments', 'on')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
```

Don't run `supabase/seed.sql` on a hosted project: it inserts profiles without real auth accounts. It's only used by the database tests.

### 3. Connect the app

```bash
cp .env.example .env.local
```

Fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` from **Project Settings → API** (or the **Connect** button). Then:

```bash
npm run dev              # http://localhost:3000
```

### 4. Create test accounts

Sign up in the app at `/register`: one renter, one owner. Then make yourself an admin in the SQL editor:

```sql
UPDATE profiles SET role = 'admin' WHERE email = 'you@example.com';
```

Log in as the admin to approve the owner's application and listings.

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
| `npm run db:bundle` | Bundle all migrations into `supabase/setup.sql` |
