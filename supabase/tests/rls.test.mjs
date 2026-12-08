// Database security tests. Runs every migration in an in-memory Postgres (PGlite)
// with minimal stand-ins for Supabase's auth/storage schemas, then acts as real
// users through the `authenticated` role so RLS and triggers apply.
//
//   npm run test:db

import { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const SUPABASE_DIR = join(import.meta.dirname, '..')
const MIGRATIONS_DIR = join(SUPABASE_DIR, 'migrations')

const SUPABASE_STUBS = `
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE ROLE service_role NOLOGIN BYPASSRLS;

  CREATE SCHEMA auth;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
    $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

  CREATE SCHEMA storage;
  CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean);
  CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text, owner uuid);
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql AS
    $$ SELECT string_to_array(name, '/') $$;

  GRANT USAGE ON SCHEMA public, auth, storage TO anon, authenticated, service_role;
  GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
`

// Like Supabase, grant the API roles access to new tables as they are created
// (default privileges); RLS does the filtering. A migration can still REVOKE.
const SUPABASE_GRANTS = `
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
`

async function migratedDb() {
  const db = new PGlite()
  await db.exec(SUPABASE_STUBS)
  await db.exec(SUPABASE_GRANTS)
  for (const file of readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()) {
    try {
      await db.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'))
    } catch (err) {
      throw new Error(`${file}: ${err.message}`)
    }
  }
  return db
}

const id = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`
const U = {
  admin: id(1),
  renter: id(2), // verified
  unverified: id(3),
  owner: id(4), // approved owner application
  pendingOwner: id(5), // signed up as owner, not approved
  driver: id(6), // approved driver
  stranger: id(7),
}
const VEHICLE = id(100)
const VEHICLE_RATE = 500

function isoDate(daysFromToday) {
  const d = new Date(Date.now() + 8 * 3600_000) // Asia/Manila calendar date
  d.setUTCDate(d.getUTCDate() + daysFromToday)
  return d.toISOString().slice(0, 10)
}

/** Fresh database with one user per role, an approved vehicle, and nothing else. */
async function fixtureDb() {
  const db = await migratedDb()
  const roles = { admin: 'admin', renter: 'renter', unverified: 'renter', owner: 'owner', pendingOwner: 'owner', driver: 'driver', stranger: 'renter' }
  for (const [name, uid] of Object.entries(U)) {
    // The on_auth_user_created trigger creates the profile; admin can't be chosen at sign-up, so set roles after.
    await db.query('INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1, $2, $3)', [uid, `${name}@test.local`, { full_name: name }])
    await db.query('UPDATE profiles SET role = $2 WHERE id = $1', [uid, roles[name]])
  }
  await db.query(`INSERT INTO renter_verifications (renter_id, status) VALUES ($1, 'approved'), ($2, 'pending')`, [U.renter, U.unverified])
  await db.query(`INSERT INTO owner_driver_applications (applicant_id, owner_role, status) VALUES ($1, 'owner', 'approved'), ($2, 'owner', 'pending'), ($3, 'driver', 'approved')`, [U.owner, U.pendingOwner, U.driver])
  await db.query(`INSERT INTO vehicles (id, owner_id, type, make, model, year, plate_number, daily_rate, location, status) VALUES ($1, $2, 'scooter', 'Honda', 'Click 125i', 2024, 'ABC 123', $3, 'Siquijor Port', 'approved')`, [VEHICLE, U.owner, VEHICLE_RATE])
  return db
}

/** Run fn as a signed-in user (RLS + triggers apply), then return to superuser. */
async function as(db, uid, fn) {
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [uid])
  await db.exec('SET ROLE authenticated')
  try {
    return await fn()
  } finally {
    await db.exec('RESET ROLE')
    await db.query(`SELECT set_config('request.jwt.claim.sub', '', false)`)
  }
}

async function insertBooking(db, renter, extra = {}) {
  const row = { vehicle_id: VEHICLE, renter_id: renter, owner_id: renter, pickup_date: isoDate(1), return_date: isoDate(3), duration_days: 1, daily_rate: 1, total_amount: 1, request_expires_at: '2099-01-01', ...extra }
  const cols = Object.keys(row)
  const res = await db.query(
    `INSERT INTO bookings (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
    Object.values(row),
  )
  return res.rows[0]
}

const status = async (db, table, rowId) => (await db.query(`SELECT status FROM ${table} WHERE id = $1`, [rowId])).rows[0]?.status

// ── Migrations and seed ─────────────────────────────────────

test('all migrations and the seed data load', async () => {
  const db = await migratedDb()
  const seed = readFileSync(join(SUPABASE_DIR, 'seed.sql'), 'utf8')
  for (const uid of new Set(seed.match(/'00000000-0000-0000-0000-\d{12}'/g) ?? [])) {
    await db.query('INSERT INTO auth.users (id) VALUES ($1) ON CONFLICT DO NOTHING', [uid.slice(1, -1)])
  }
  // seed.sql inserts its own profiles (it predates the sign-up trigger), so drop the auto-created ones
  await db.exec('DELETE FROM profiles')
  await db.exec(seed)
})

// ── Privilege escalation ────────────────────────────────────

test('a user cannot make themselves admin', async () => {
  const db = await fixtureDb()
  await as(db, U.renter, () =>
    assert.rejects(db.query(`UPDATE profiles SET role = 'admin' WHERE id = $1`, [U.renter]), /Only an admin can change account roles/),
  )
  await as(db, U.pendingOwner, () =>
    assert.rejects(db.query(`UPDATE profiles SET role = 'driver' WHERE id = $1`, [U.pendingOwner]), /Only an admin/),
  )
})

test('sign-up creates the profile from metadata, and never as admin', async () => {
  const db = await fixtureDb()
  const signUp = (n, meta) =>
    db.query('INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1, $2, $3)', [id(n), `u${n}@test.local`, meta])
  const profile = async (n) => (await db.query('SELECT role, full_name, email, phone FROM profiles WHERE id = $1', [id(n)])).rows[0]

  await signUp(50, { full_name: 'Ana Reyes', role: 'owner', phone: '+639171234567' })
  assert.deepEqual(await profile(50), { role: 'owner', full_name: 'Ana Reyes', email: 'u50@test.local', phone: '+639171234567' })

  await signUp(51, { full_name: 'Sneaky', role: 'admin' })
  assert.equal((await profile(51)).role, 'renter')

  await signUp(52, null) // no metadata at all
  assert.deepEqual(await profile(52), { role: 'renter', full_name: 'u52', email: 'u52@test.local', phone: null })
})

test('a user cannot insert their own profile as admin', async () => {
  const db = await fixtureDb()
  const newUser = id(53)
  await db.query('INSERT INTO auth.users (id) VALUES ($1)', [newUser])
  await db.query('DELETE FROM profiles WHERE id = $1', [newUser]) // as if the trigger hadn't run
  await as(db, newUser, async () => {
    await assert.rejects(db.query(`INSERT INTO profiles (id, role, full_name, email) VALUES ($1, 'admin', 'x', 'x@test.local')`, [newUser]), /Cannot sign up with role admin/)
    await db.query(`INSERT INTO profiles (id, role, full_name, email) VALUES ($1, 'owner', 'x', 'x@test.local')`, [newUser])
  })
})

test('users can still edit their own name and phone', async () => {
  const db = await fixtureDb()
  await as(db, U.renter, () => db.query(`UPDATE profiles SET full_name = 'New Name', phone = '0917' WHERE id = $1`, [U.renter]))
  assert.equal((await db.query('SELECT full_name FROM profiles WHERE id = $1', [U.renter])).rows[0].full_name, 'New Name')
})

// ── Verification ────────────────────────────────────────────

test('a renter cannot verify themselves', async () => {
  const db = await fixtureDb()
  await as(db, U.stranger, () =>
    assert.rejects(db.query(`INSERT INTO renter_verifications (renter_id, status) VALUES ($1, 'verified')`, [U.stranger]), /Only an admin can approve/),
  )
  await db.query(`UPDATE renter_verifications SET status = 'rejected' WHERE renter_id = $1`, [U.unverified])
  await as(db, U.unverified, () =>
    assert.rejects(db.query(`UPDATE renter_verifications SET status = 'approved' WHERE renter_id = $1`, [U.unverified]), /Only an admin/),
  )
})

test('a rejected renter can resubmit (the app upserts with status pending)', async () => {
  const db = await fixtureDb()
  await db.query(`UPDATE renter_verifications SET status = 'rejected', admin_notes = 'blurry' WHERE renter_id = $1`, [U.unverified])
  await as(db, U.unverified, () =>
    db.query(
      `INSERT INTO renter_verifications (renter_id, license_url, status) VALUES ($1, 'a/b.jpg', 'pending')
       ON CONFLICT (renter_id) DO UPDATE SET license_url = EXCLUDED.license_url, status = EXCLUDED.status, admin_notes = NULL`,
      [U.unverified],
    ),
  )
  const row = (await db.query('SELECT status, admin_notes FROM renter_verifications WHERE renter_id = $1', [U.unverified])).rows[0]
  assert.deepEqual(row, { status: 'pending', admin_notes: 'blurry' }) // renter can't wipe the admin's note
})

test('an admin approving a verification is recorded and audited', async () => {
  const db = await fixtureDb()
  await as(db, U.admin, () => db.query(`UPDATE renter_verifications SET status = 'approved' WHERE renter_id = $1`, [U.unverified]))
  const v = (await db.query('SELECT reviewed_by FROM renter_verifications WHERE renter_id = $1', [U.unverified])).rows[0]
  assert.equal(v.reviewed_by, U.admin)
  const log = (await db.query(`SELECT action FROM admin_audit_logs`)).rows
  assert.deepEqual(log, [{ action: 'approve_renter' }])
})

// ── Owners and listings ─────────────────────────────────────

test('an applicant cannot approve their own owner application', async () => {
  const db = await fixtureDb()
  const appStatus = async () => (await db.query(`SELECT status FROM owner_driver_applications WHERE applicant_id = $1`, [U.pendingOwner])).rows[0].status
  // Pending: the UPDATE policy only matches rejected applications, so nothing changes
  await as(db, U.pendingOwner, () => db.query(`UPDATE owner_driver_applications SET status = 'approved' WHERE applicant_id = $1`, [U.pendingOwner]))
  assert.equal(await appStatus(), 'pending')
  // Rejected: the row is editable (to resubmit), but approving is refused
  await db.query(`UPDATE owner_driver_applications SET status = 'rejected' WHERE applicant_id = $1`, [U.pendingOwner])
  await as(db, U.pendingOwner, () =>
    assert.rejects(db.query(`UPDATE owner_driver_applications SET status = 'approved' WHERE applicant_id = $1`, [U.pendingOwner]), /Only an admin/),
  )
  assert.equal(await appStatus(), 'rejected')
})

test('admin approval of a driver application sets the driver role', async () => {
  const db = await fixtureDb()
  const newDriver = id(51)
  await db.query('INSERT INTO auth.users (id) VALUES ($1)', [newDriver]) // trigger creates a renter profile
  await db.query(`INSERT INTO owner_driver_applications (applicant_id, owner_role, status) VALUES ($1, 'driver', 'pending')`, [newDriver])
  await as(db, U.admin, () => db.query(`UPDATE owner_driver_applications SET status = 'approved' WHERE applicant_id = $1`, [newDriver]))
  assert.equal((await db.query('SELECT role FROM profiles WHERE id = $1', [newDriver])).rows[0].role, 'driver')
})

test('an unapproved owner cannot list a vehicle', async () => {
  const db = await fixtureDb()
  await as(db, U.pendingOwner, () =>
    assert.rejects(
      db.query(`INSERT INTO vehicles (owner_id, type, make, model, year, plate_number, daily_rate, location, status) VALUES ($1, 'scooter', 'Yamaha', 'Mio', 2023, 'X', 300, 'Lazi', 'pending_approval')`, [U.pendingOwner]),
      /awaiting admin approval/,
    ),
  )
})

test('an owner cannot approve their own listing', async () => {
  const db = await fixtureDb()
  await as(db, U.owner, async () => {
    await assert.rejects(
      db.query(`INSERT INTO vehicles (owner_id, type, make, model, year, plate_number, daily_rate, location, status) VALUES ($1, 'scooter', 'Yamaha', 'Mio', 2023, 'X', 300, 'Lazi', 'approved')`, [U.owner]),
      /must be reviewed by an admin/,
    )
    const v = (await db.query(`INSERT INTO vehicles (owner_id, type, make, model, year, plate_number, daily_rate, location, status) VALUES ($1, 'scooter', 'Yamaha', 'Mio', 2023, 'X', 300, 'Lazi', 'pending_approval') RETURNING id`, [U.owner])).rows[0]
    await assert.rejects(db.query(`UPDATE vehicles SET status = 'approved' WHERE id = $1`, [v.id]), /needs an admin/)
  })
})

test('an owner can pause and resume an approved listing and edit its price', async () => {
  const db = await fixtureDb()
  await as(db, U.owner, async () => {
    await db.query(`UPDATE vehicles SET status = 'inactive' WHERE id = $1`, [VEHICLE])
    await db.query(`UPDATE vehicles SET status = 'approved', daily_rate = 450 WHERE id = $1`, [VEHICLE])
  })
  assert.equal(await status(db, 'vehicles', VEHICLE), 'approved')
})

// ── Bookings ────────────────────────────────────────────────

test('an unverified renter cannot book, even by calling the API directly', async () => {
  const db = await fixtureDb()
  await as(db, U.unverified, () => assert.rejects(insertBooking(db, U.unverified), /verified|row-level security/))
})

test('the database sets price, owner and status on a new booking', async () => {
  const db = await fixtureDb()
  const b = await as(db, U.renter, () => insertBooking(db, U.renter, { status: 'paid_confirmed', total_amount: 1 }))
  assert.equal(b.status, 'pending_owner_response')
  assert.equal(b.owner_id, U.owner)
  assert.equal(b.duration_days, 2)
  assert.equal(Number(b.total_amount), 2 * VEHICLE_RATE)
})

test('a renter cannot accept their own booking or change its price', async () => {
  const db = await fixtureDb()
  const b = await as(db, U.renter, () => insertBooking(db, U.renter))
  await as(db, U.renter, async () => {
    await assert.rejects(db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [b.id]), /cannot change/)
    await assert.rejects(db.query(`UPDATE bookings SET total_amount = 1 WHERE id = $1`, [b.id]), /Only the booking status/)
  })
})

test('owner accept, mock payment, and complete all work end to end', async () => {
  const db = await fixtureDb()
  const b = await as(db, U.renter, () => insertBooking(db, U.renter))

  await as(db, U.owner, () => db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [b.id]))
  assert.equal(await status(db, 'bookings', b.id), 'accepted_awaiting_payment')

  await as(db, U.renter, () => assert.rejects(db.query('SELECT confirm_mock_payment($1)', [b.id]), /Mock payments are disabled/))
  await db.exec(`SET app.allow_mock_payments = 'on'`)
  await as(db, U.renter, () => db.query('SELECT confirm_mock_payment($1)', [b.id]))
  assert.equal(await status(db, 'bookings', b.id), 'paid_confirmed')
  assert.equal((await db.query('SELECT count(*)::int AS n FROM conversations WHERE booking_id = $1', [b.id])).rows[0].n, 1)
  assert.equal((await db.query('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1', [U.owner])).rows[0].n, 1)

  await as(db, U.owner, () => db.query(`UPDATE bookings SET status = 'completed' WHERE id = $1`, [b.id]))
  assert.equal(await status(db, 'bookings', b.id), 'completed')
})

test('another user cannot accept, cancel or pay for someone else’s booking', async () => {
  const db = await fixtureDb()
  const b = await as(db, U.renter, () => insertBooking(db, U.renter))
  await db.exec(`SET app.allow_mock_payments = 'on'`)
  await as(db, U.stranger, async () => {
    await db.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [b.id]) // RLS: matches no rows
    await assert.rejects(db.query('SELECT confirm_mock_payment($1)', [b.id]), /Booking not found/)
  })
  await as(db, U.driver, () => db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [b.id]))
  assert.equal(await status(db, 'bookings', b.id), 'pending_owner_response')
})

test('app_settings turns mock payments on, and API users cannot read or change it', async () => {
  const db = await fixtureDb()
  const b = await as(db, U.renter, () => insertBooking(db, U.renter))
  await as(db, U.owner, () => db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [b.id]))

  await as(db, U.renter, async () => {
    await assert.rejects(db.query(`INSERT INTO app_settings (key, value) VALUES ('allow_mock_payments', 'on')`), /permission denied/)
    await assert.rejects(db.query(`SELECT * FROM app_settings`), /permission denied/)
    await assert.rejects(db.query(`SELECT app_setting('allow_mock_payments')`), /permission denied/)
    await assert.rejects(db.query('SELECT confirm_mock_payment($1)', [b.id]), /Mock payments are disabled/)
  })

  await db.exec(`INSERT INTO app_settings (key, value) VALUES ('allow_mock_payments', 'on')`)
  await as(db, U.renter, () => db.query('SELECT confirm_mock_payment($1)', [b.id]))
  assert.equal(await status(db, 'bookings', b.id), 'paid_confirmed')
})

test('renters cannot insert payments directly', async () => {
  const db = await fixtureDb()
  const b = await as(db, U.renter, () => insertBooking(db, U.renter))
  await as(db, U.renter, () =>
    assert.rejects(db.query(`INSERT INTO payments (booking_id, payer_id, amount, method, status) VALUES ($1, $2, 1000, 'mock', 'paid')`, [b.id, U.renter]), /row-level security/),
  )
})

test('an owner cannot accept two bookings for the same dates', async () => {
  const db = await fixtureDb()
  await db.query(`INSERT INTO renter_verifications (renter_id, status) VALUES ($1, 'approved')`, [U.stranger])
  const first = await as(db, U.renter, () => insertBooking(db, U.renter))
  const second = await as(db, U.stranger, () => insertBooking(db, U.stranger))
  await as(db, U.owner, async () => {
    await db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [first.id])
    await assert.rejects(db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [second.id]), /already accepted another booking/)
  })
  // New requests for taken dates are refused up front
  await db.query(`INSERT INTO renter_verifications (renter_id, status) VALUES ($1, 'approved')`, [U.admin])
  await as(db, U.admin, () => assert.rejects(insertBooking(db, U.admin), /already booked/))
})

test('an expired request cannot be accepted, only expired', async () => {
  const db = await fixtureDb()
  const b = await as(db, U.renter, () => insertBooking(db, U.renter))
  await db.query(`UPDATE bookings SET request_expires_at = now() - interval '1 minute' WHERE id = $1`, [b.id])
  await as(db, U.owner, async () => {
    await assert.rejects(db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [b.id]), /cannot change/)
    await db.query(`UPDATE bookings SET status = 'expired' WHERE id = $1`, [b.id])
  })
  assert.equal(await status(db, 'bookings', b.id), 'expired')
})

test('an admin can override a booking status', async () => {
  const db = await fixtureDb()
  const b = await as(db, U.renter, () => insertBooking(db, U.renter))
  await as(db, U.admin, () => db.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [b.id]))
  assert.equal(await status(db, 'bookings', b.id), 'cancelled')
})

// ── Tuktuk rides ────────────────────────────────────────────

async function requestRide(db) {
  return as(db, U.renter, async () =>
    (await db.query(
      `INSERT INTO tuktuk_ride_requests (renter_id, driver_id, pickup_location, dropoff_location, ride_date, ride_time, passengers, total_amount, status, request_expires_at)
       VALUES ($1, $2, 'Port', 'Salagdoong', $3, '09:00', 2, 1, 'paid_confirmed', '2099-01-01') RETURNING *`,
      [U.renter, U.driver, isoDate(1)],
    )).rows[0],
  )
}

test('a ride request starts open with no driver or fare, whatever the client sends', async () => {
  const db = await fixtureDb()
  const r = await requestRide(db)
  assert.equal(r.status, 'pending_driver_response')
  assert.equal(r.driver_id, null)
  assert.equal(r.total_amount, null)
})

test('only an approved driver can accept a ride, and then complete it once paid', async () => {
  const db = await fixtureDb()
  const r = await requestRide(db)
  await as(db, U.pendingOwner, () => db.query(`UPDATE tuktuk_ride_requests SET driver_id = $2, total_amount = 200, status = 'accepted_awaiting_payment' WHERE id = $1`, [r.id, U.pendingOwner]))
  assert.equal(await status(db, 'tuktuk_ride_requests', r.id), 'pending_driver_response')
  await as(db, U.renter, () =>
    assert.rejects(db.query(`UPDATE tuktuk_ride_requests SET status = 'accepted_awaiting_payment' WHERE id = $1`, [r.id]), /cannot change|only|cannot accept/i),
  )

  await as(db, U.driver, () => db.query(`UPDATE tuktuk_ride_requests SET driver_id = $2, total_amount = 200, status = 'accepted_awaiting_payment' WHERE id = $1`, [r.id, U.driver]))
  assert.equal(await status(db, 'tuktuk_ride_requests', r.id), 'accepted_awaiting_payment')

  await db.query(`UPDATE tuktuk_ride_requests SET status = 'paid_confirmed' WHERE id = $1`, [r.id]) // no tuktuk payment flow yet
  await as(db, U.driver, () => db.query(`UPDATE tuktuk_ride_requests SET status = 'completed' WHERE id = $1`, [r.id]))
  assert.equal(await status(db, 'tuktuk_ride_requests', r.id), 'completed')
})

// ── Notifications, messages, reviews ────────────────────────

test('notify_user only reaches people you share a booking with, with internal links', async () => {
  const db = await fixtureDb()
  await as(db, U.renter, () => insertBooking(db, U.renter))
  await as(db, U.renter, async () => {
    await db.query(`SELECT notify_user($1, 'Hi', 'New request', '/owner/bookings')`, [U.owner])
    await assert.rejects(db.query(`SELECT notify_user($1, 'Hi', 'spam')`, [U.stranger]), /only notify people you have a booking with/)
    await assert.rejects(db.query(`SELECT notify_user($1, 'Hi', 'x', 'https://evil.example')`, [U.owner]), /paths inside SiqRide/)
  })
  await as(db, U.owner, () => db.query(`SELECT notify_user($1, 'Accepted', 'ok', '/renter/bookings')`, [U.renter]))
  assert.equal((await db.query('SELECT count(*)::int AS n FROM notifications')).rows[0].n, 2)
})

test('notifications cannot be inserted directly', async () => {
  const db = await fixtureDb()
  await as(db, U.stranger, () =>
    assert.rejects(db.query(`INSERT INTO notifications (user_id, title, body) VALUES ($1, 'x', 'y')`, [U.renter]), /row-level security/),
  )
})

test('a recipient can mark a message read but not rewrite it', async () => {
  const db = await fixtureDb()
  const b = await as(db, U.renter, () => insertBooking(db, U.renter))
  const conv = (await db.query('INSERT INTO conversations (booking_id, renter_id, owner_driver_id) VALUES ($1, $2, $3) RETURNING id', [b.id, U.renter, U.owner])).rows[0]
  const msg = await as(db, U.renter, async () => (await db.query(`INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, 'hello') RETURNING id`, [conv.id, U.renter])).rows[0])
  await as(db, U.owner, async () => {
    await db.query('UPDATE messages SET read_at = now() WHERE id = $1', [msg.id])
    await assert.rejects(db.query(`UPDATE messages SET body = 'edited' WHERE id = $1`, [msg.id]), /cannot be edited/)
  })
})

test('a review must match the booking’s vehicle and owner', async () => {
  const db = await fixtureDb()
  const b = await as(db, U.renter, () => insertBooking(db, U.renter))
  await db.query(`UPDATE bookings SET status = 'completed' WHERE id = $1`, [b.id])
  await as(db, U.renter, async () => {
    await assert.rejects(
      db.query(`INSERT INTO reviews (booking_id, reviewer_id, vehicle_id, owner_id, vehicle_rating, owner_rating) VALUES ($1, $2, $3, $4, 1, 1)`, [b.id, U.renter, VEHICLE, U.driver]),
      /row-level security/,
    )
    await db.query(`INSERT INTO reviews (booking_id, reviewer_id, vehicle_id, owner_id, vehicle_rating, owner_rating) VALUES ($1, $2, $3, $4, 5, 5)`, [b.id, U.renter, VEHICLE, U.owner])
  })
})

// ── Guest browsing (00008) ──────────────────────────────────

/** Run fn as a signed-out visitor (the anon role), then return to superuser. */
async function asGuest(db, fn) {
  await db.query(`SELECT set_config('request.jwt.claim.sub', '', false)`)
  await db.exec('SET ROLE anon')
  try {
    return await fn()
  } finally {
    await db.exec('RESET ROLE')
  }
}

test('guests can browse approved listings, photos, reviews and owner names, nothing else', async () => {
  const db = await fixtureDb()
  const PENDING = id(101)
  await db.query(`INSERT INTO vehicles (id, owner_id, type, make, model, year, plate_number, daily_rate, location, status) VALUES ($1, $2, 'scooter', 'Yamaha', 'Mio', 2023, 'XYZ 789', 400, 'Larena', 'pending_approval')`, [PENDING, U.owner])
  await db.query(`INSERT INTO vehicle_photos (vehicle_id, photo_url) VALUES ($1, 'https://x/approved.jpg'), ($2, 'https://x/pending.jpg')`, [VEHICLE, PENDING])
  const b = await insertBooking(db, U.renter, { owner_id: U.owner, status: 'completed' })
  await db.query(`INSERT INTO reviews (booking_id, reviewer_id, vehicle_id, owner_id, vehicle_rating, owner_rating, comment) VALUES ($1, $2, $3, $4, 5, 4, 'Smooth ride')`, [b.id, U.renter, VEHICLE, U.owner])

  await asGuest(db, async () => {
    assert.deepEqual((await db.query('SELECT id FROM vehicles')).rows.map((r) => r.id), [VEHICLE])
    assert.deepEqual((await db.query('SELECT photo_url FROM vehicle_photos')).rows.map((r) => r.photo_url), ['https://x/approved.jpg'])
    assert.equal((await db.query('SELECT comment FROM reviews')).rows[0].comment, 'Smooth ride')

    // Names of the owner and the reviewer, but no contact details and no other users
    const names = (await db.query('SELECT * FROM public_profiles ORDER BY full_name')).rows
    assert.deepEqual(names.map((r) => r.full_name), ['owner', 'renter'])
    assert.deepEqual(Object.keys(names[0]).sort(), ['avatar_url', 'full_name', 'id'])

    assert.equal((await db.query('SELECT * FROM profiles')).rows.length, 0)
    assert.equal((await db.query('SELECT * FROM bookings')).rows.length, 0)
    assert.equal((await db.query('SELECT * FROM renter_verifications')).rows.length, 0)
  })
})

test('owner email and phone are only visible to renters who booked with them', async () => {
  const db = await fixtureDb()
  await db.query(`UPDATE profiles SET phone = '09171234567' WHERE id = $1`, [U.owner])

  await as(db, U.stranger, async () => {
    assert.equal((await db.query('SELECT phone FROM profiles WHERE id = $1', [U.owner])).rows.length, 0)
    assert.equal((await db.query('SELECT full_name FROM public_profiles WHERE id = $1', [U.owner])).rows[0].full_name, 'owner')
  })

  await as(db, U.renter, () => insertBooking(db, U.renter))
  await as(db, U.renter, async () => {
    assert.equal((await db.query('SELECT phone FROM profiles WHERE id = $1', [U.owner])).rows[0].phone, '09171234567')
  })
})

test('the vehicle-photos bucket is public and the document buckets stay private', async () => {
  const db = await migratedDb()
  const rows = (await db.query('SELECT id, public FROM storage.buckets ORDER BY id')).rows
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id, r.public])), { ids: false, licenses: false, selfies: false, 'vehicle-photos': true })
})

// ── Notifications (00009) ───────────────────────────────────

test('a new message notifies the other person, one unread notification per chat', async () => {
  const db = await fixtureDb()
  const conv = (await db.query('INSERT INTO conversations (renter_id, owner_driver_id) VALUES ($1, $2) RETURNING id', [U.renter, U.owner])).rows[0].id
  const send = (uid, body) => as(db, uid, () => db.query('INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, $3)', [conv, uid, body]))
  const notes = async (uid) => (await db.query('SELECT title, body, link, read FROM notifications WHERE user_id = $1 ORDER BY created_at', [uid])).rows

  await send(U.renter, 'Hi! Is the helmet included?')
  await send(U.renter, 'Also, can I pick up at 8am?')
  let owner = await notes(U.owner)
  assert.equal(owner.length, 1)
  assert.deepEqual(owner[0], { title: 'New message from renter', body: 'Also, can I pick up at 8am?', link: `/owner/messages/${conv}`, read: false })

  // Once read, the next message starts a new notification
  await as(db, U.owner, () => db.query('UPDATE notifications SET read = true WHERE user_id = $1', [U.owner]))
  await send(U.renter, 'Thanks!')
  owner = await notes(U.owner)
  assert.deepEqual(owner.map((n) => [n.body, n.read]), [['Also, can I pick up at 8am?', true], ['Thanks!', false]])

  // Replies notify the renter, linking to the renter's chat page
  await send(U.owner, 'Yes, helmet included. 8am works.')
  assert.deepEqual((await notes(U.renter)).map((n) => n.link), [`/renter/messages/${conv}`])
  assert.equal((await notes(U.stranger)).length, 0)
})

test('users can mark their own notifications read, and change nothing else', async () => {
  const db = await fixtureDb()
  await db.query(`INSERT INTO notifications (user_id, title, body) VALUES ($1, 'Booking accepted!', 'See you soon'), ($2, 'Other', 'Not yours')`, [U.renter, U.owner])

  await as(db, U.renter, async () => {
    await db.query('UPDATE notifications SET read = true WHERE user_id = $1', [U.renter])
    await assert.rejects(db.query(`UPDATE notifications SET title = 'Payment refunded' WHERE user_id = $1`, [U.renter]), /Only the read flag/)
    await db.query('UPDATE notifications SET read = true WHERE user_id = $1', [U.owner]) // RLS: matches no rows
  })
  const rows = (await db.query('SELECT user_id, title, read FROM notifications ORDER BY title')).rows
  assert.deepEqual(rows.map((r) => [r.title, r.read]), [['Booking accepted!', true], ['Other', false]])
})
