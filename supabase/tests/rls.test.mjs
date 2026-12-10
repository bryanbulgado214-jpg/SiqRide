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
  -- Like Supabase: API roles have table access to storage.objects; RLS policies decide.
  GRANT ALL ON storage.objects TO anon, authenticated, service_role;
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
  await db.query('DELETE FROM notifications') // the pending verification and application above alerted the admin; start clean
  await db.query(`INSERT INTO vehicles (id, owner_id, type, make, model, year, plate_number, daily_rate, location, status) VALUES ($1, $2, 'scooter', 'Honda', 'Click 125i', 2024, 'ABC 123', $3, 'Siquijor Port', 'approved')`, [VEHICLE, U.owner, VEHICLE_RATE])
  // Where renters pay this owner (needed before accepting bookings, 00012)
  await db.query(`INSERT INTO owner_payment_details (owner_id, gcash_number, gcash_name) VALUES ($1, '09171234567', 'Owner Santos')`, [U.owner])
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

/** Put verification photos in the user's storage folders, as an upload from the app would. */
async function uploadVerificationPhotos(db, uid) {
  const paths = { front: `${uid}/license-front.jpg`, back: `${uid}/license-back.jpg`, selfie: `${uid}/selfie.jpg` }
  await db.query(
    `INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('licenses', $1, $4), ('licenses', $2, $4), ('selfies', $3, $4)`,
    [paths.front, paths.back, paths.selfie, uid],
  )
  return paths
}

/** A complete verification submission, as /renter/verify sends it. Override fields to break it. */
function verificationRow(uid, paths, extra = {}) {
  return {
    renter_id: uid,
    license_url: paths.front,
    license_back_url: paths.back,
    selfie_url: paths.selfie,
    license_number: 'n01-23-456789',
    license_expiry: isoDate(365),
    emergency_contact_name: 'Maria Santos',
    emergency_contact_phone: '+63 917 123 4567',
    emergency_contact_relationship: 'Mother',
    status: 'pending',
    ...extra,
  }
}

/** Upsert a verification as the app does (insert, or update a rejected one). */
function submitVerification(db, row) {
  const cols = Object.keys(row)
  return db.query(
    `INSERT INTO renter_verifications (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})
     ON CONFLICT (renter_id) DO UPDATE SET ${cols.filter((c) => c !== 'renter_id').map((c) => `${c} = EXCLUDED.${c}`).join(', ')}`,
    Object.values(row),
  )
}

test('a rejected renter can resubmit (the app upserts with status pending)', async () => {
  const db = await fixtureDb()
  await db.query(`UPDATE renter_verifications SET status = 'rejected', admin_notes = 'blurry' WHERE renter_id = $1`, [U.unverified])
  const paths = await uploadVerificationPhotos(db, U.unverified)
  await as(db, U.unverified, () => submitVerification(db, verificationRow(U.unverified, paths, { admin_notes: null })))
  const row = (await db.query('SELECT status, admin_notes FROM renter_verifications WHERE renter_id = $1', [U.unverified])).rows[0]
  assert.deepEqual(row, { status: 'pending', admin_notes: 'blurry' }) // renter can't wipe the admin's note
})

test('a complete verification is accepted, tidied, and admins are told about it', async () => {
  const db = await fixtureDb()
  const paths = await uploadVerificationPhotos(db, U.stranger)
  await as(db, U.stranger, () => submitVerification(db, verificationRow(U.stranger, paths)))
  const row = (await db.query('SELECT status, license_number, submitted_at FROM renter_verifications WHERE renter_id = $1', [U.stranger])).rows[0]
  assert.equal(row.status, 'pending')
  assert.equal(row.license_number, 'N01-23-456789')
  assert.ok(row.submitted_at)
  const notes = (await db.query(`SELECT user_id, link FROM notifications WHERE body LIKE 'stranger submitted%'`)).rows
  assert.deepEqual(notes, [{ user_id: U.admin, link: '/admin/renter-verifications' }])
})

test('a verification must be complete, unexpired, and use the renter’s own uploaded photos', async () => {
  const db = await fixtureDb()
  const mine = await uploadVerificationPhotos(db, U.stranger)
  const theirs = await uploadVerificationPhotos(db, U.renter)
  const attempts = [
    [{ license_back_url: null }, /Upload the front and back/],
    [{ license_url: theirs.front }, /Upload the front and back/], // someone else's license
    [{ selfie_url: `${U.stranger}/never-uploaded.jpg` }, /Upload the front and back/],
    [{ license_number: ' ' }, /license number/],
    [{ license_expiry: isoDate(-1) }, /expired/],
    [{ emergency_contact_phone: '12' }, /emergency contact/],
  ]
  for (const [broken, error] of attempts) {
    await as(db, U.stranger, () => assert.rejects(submitVerification(db, verificationRow(U.stranger, mine, broken)), error))
  }
  // A draft (unsubmitted) can be saved incomplete.
  await as(db, U.stranger, () => submitVerification(db, { renter_id: U.stranger, license_url: mine.front, status: 'unsubmitted' }))
})

// ── Automatic verification ──────────────────────────────────

const SECRET = 'test-auto-verification-secret'

/** Turn automatic checks on and submit a complete verification as the stranger. */
async function autoSubmitted(db) {
  await db.query(`INSERT INTO app_settings (key, value) VALUES ('auto_verification_secret', $1)`, [SECRET])
  const paths = await uploadVerificationPhotos(db, U.stranger)
  await as(db, U.stranger, () => submitVerification(db, verificationRow(U.stranger, paths)))
  return paths
}

const record = (db, decision, reason = null, secret = SECRET) =>
  as(db, U.stranger, () =>
    db.query('SELECT record_auto_verification($1, $2, $3, $4, $5) AS status', [secret, U.stranger, decision, reason, { name_on_license: 'stranger' }]),
  ).then((r) => r.rows[0].status)

const adminAlerts = async (db) =>
  (await db.query(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1`, [U.admin])).rows[0].n

test('only the server, with the secret, can record an automatic decision', async () => {
  const db = await fixtureDb()
  await autoSubmitted(db)
  await assert.rejects(record(db, 'approve', null, null), /Not allowed/)
  await assert.rejects(record(db, 'approve', null, 'guess'), /Not allowed/)
  assert.equal(await status(db, 'renter_verifications', (await db.query('SELECT id FROM renter_verifications WHERE renter_id = $1', [U.stranger])).rows[0].id), 'pending')
})

test('an automatic approval verifies the renter at once, without bothering admins', async () => {
  const db = await fixtureDb()
  await autoSubmitted(db)
  assert.equal(await adminAlerts(db), 0) // with automatic checks on, submitting alone alerts nobody
  assert.equal(await record(db, 'approve'), 'approved')
  const v = (await db.query('SELECT status, reviewed_by, auto_check FROM renter_verifications WHERE renter_id = $1', [U.stranger])).rows[0]
  assert.equal(v.status, 'approved')
  assert.equal(v.reviewed_by, null)
  assert.equal(v.auto_check.decision, 'approve')
  assert.equal(await adminAlerts(db), 0)
  const renterAlert = (await db.query(`SELECT title FROM notifications WHERE user_id = $1`, [U.stranger])).rows
  assert.deepEqual(renterAlert, [{ title: 'Verification approved!' }])
})

test('"retry" lets the renter fix and resend at once; the third time an admin decides', async () => {
  const db = await fixtureDb()
  const paths = await autoSubmitted(db)
  for (let round = 1; round <= 2; round++) {
    assert.equal(await record(db, 'retry', 'The back photo is blurry.'), 'rejected')
    const v = (await db.query('SELECT admin_notes, auto_attempts FROM renter_verifications WHERE renter_id = $1', [U.stranger])).rows[0]
    assert.deepEqual(v, { admin_notes: 'The back photo is blurry.', auto_attempts: round })
    await as(db, U.stranger, () => submitVerification(db, verificationRow(U.stranger, paths)))
  }
  assert.equal(await adminAlerts(db), 0)
  assert.equal(await record(db, 'retry', 'Still blurry.'), 'pending')
  assert.equal(await adminAlerts(db), 1)
  const v = (await db.query('SELECT auto_check FROM renter_verifications WHERE renter_id = $1', [U.stranger])).rows[0]
  assert.equal(v.auto_check.decision, 'review')
})

test('"review" keeps it pending and alerts the admins with the reason', async () => {
  const db = await fixtureDb()
  await autoSubmitted(db)
  assert.equal(await record(db, 'review', 'The name on the license differs from the account.'), 'pending')
  const alert = (await db.query(`SELECT body FROM notifications WHERE user_id = $1`, [U.admin])).rows[0]
  assert.match(alert.body, /name on the license differs/)
})

test('renters cannot write the automatic-check columns', async () => {
  const db = await fixtureDb()
  const paths = await uploadVerificationPhotos(db, U.stranger)
  await as(db, U.stranger, () =>
    submitVerification(db, verificationRow(U.stranger, paths, { auto_check: { decision: 'approve' }, auto_attempts: -5 })),
  )
  const v = (await db.query('SELECT auto_check, auto_attempts FROM renter_verifications WHERE renter_id = $1', [U.stranger])).rows[0]
  assert.deepEqual(v, { auto_check: null, auto_attempts: 0 })
})

// ── License check at pickup ─────────────────────────────────

async function paidBooking(db) {
  const paths = await uploadVerificationPhotos(db, U.renter)
  await db.query(`UPDATE renter_verifications SET license_url = $2, license_number = 'N01-23-456789' WHERE renter_id = $1`, [U.renter, paths.front])
  const b = await as(db, U.renter, () => insertBooking(db, U.renter))
  await db.query(`UPDATE bookings SET status = 'paid_confirmed' WHERE id = $1`, [b.id])
  return { booking: b, paths }
}

test('at pickup the owner sees the renter’s license, and nobody else does', async () => {
  const db = await fixtureDb()
  const { booking, paths } = await paidBooking(db)
  const forOwner = await as(db, U.owner, () => db.query('SELECT * FROM get_booking_renter_license($1)', [booking.id]))
  assert.deepEqual(forOwner.rows.map((r) => [r.full_name, r.license_number]), [['renter', 'N01-23-456789']])
  const forStranger = await as(db, U.stranger, () => db.query('SELECT * FROM get_booking_renter_license($1)', [booking.id]))
  assert.equal(forStranger.rows.length, 0)

  // Storage: the owner can open the license photo (front) only, the stranger nothing.
  const visible = (uid) => as(db, uid, () => db.query(`SELECT name FROM storage.objects WHERE bucket_id IN ('licenses', 'selfies') AND name LIKE $1`, [`${U.renter}/%`])).then((r) => r.rows.map((x) => x.name))
  assert.deepEqual(await visible(U.owner), [paths.front])
  assert.deepEqual(await visible(U.stranger), [])

  // Once the rental is over, the owner no longer sees it.
  await as(db, U.owner, () => db.query('SELECT mark_license_checked($1)', [booking.id]))
  await as(db, U.owner, () => db.query(`UPDATE bookings SET status = 'completed' WHERE id = $1`, [booking.id]))
  assert.deepEqual(await visible(U.owner), [])
})

test('only the owner can record the pickup check, and not by editing the booking', async () => {
  const db = await fixtureDb()
  const { booking } = await paidBooking(db)
  await as(db, U.renter, () => assert.rejects(db.query('SELECT mark_license_checked($1)', [booking.id]), /Only the owner/))
  await as(db, U.owner, () =>
    assert.rejects(db.query(`UPDATE bookings SET license_checked_at = now() WHERE id = $1`, [booking.id]), /Use "License checked"/),
  )
  const at = await as(db, U.owner, () => db.query('SELECT mark_license_checked($1) AS at', [booking.id]))
  assert.ok(at.rows[0].at)
  const row = (await db.query('SELECT license_checked_by FROM bookings WHERE id = $1', [booking.id])).rows[0]
  assert.equal(row.license_checked_by, U.owner)
})

test('a pending verification cannot be changed by the renter until an admin decides', async () => {
  const db = await fixtureDb()
  const paths = await uploadVerificationPhotos(db, U.stranger)
  await as(db, U.stranger, () => submitVerification(db, verificationRow(U.stranger, paths)))
  const res = await as(db, U.stranger, () =>
    db.query(`UPDATE renter_verifications SET license_number = 'X1234' WHERE renter_id = $1`, [U.stranger]),
  )
  assert.equal(res.affectedRows, 0)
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
      db.query(`INSERT INTO vehicles (owner_id, type, make, model, year, plate_number, daily_rate, location, town, status) VALUES ($1, 'scooter', 'Yamaha', 'Mio', 2023, 'X', 300, 'Lazi', 'Lazi', 'pending_approval')`, [U.pendingOwner]),
      /awaiting admin approval/,
    ),
  )
})

test('an owner cannot approve their own listing', async () => {
  const db = await fixtureDb()
  await as(db, U.owner, async () => {
    await assert.rejects(
      db.query(`INSERT INTO vehicles (owner_id, type, make, model, year, plate_number, daily_rate, location, town, status) VALUES ($1, 'scooter', 'Yamaha', 'Mio', 2023, 'X', 300, 'Lazi', 'Lazi', 'approved')`, [U.owner]),
      /must be reviewed by an admin/,
    )
    const papers = await uploadVehiclePapers(db, U.owner)
    const v = (await db.query(`INSERT INTO vehicles (owner_id, type, make, model, year, plate_number, daily_rate, location, town, status, cr_url, or_url) VALUES ($1, 'scooter', 'Yamaha', 'Mio', 2023, 'X', 300, 'Lazi', 'Lazi', 'pending_approval', $2, $3) RETURNING id`, [U.owner, papers.cr, papers.or])).rows[0]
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

  // The owner checks the renter's license at pickup before the rental can be completed.
  await as(db, U.owner, () =>
    assert.rejects(db.query(`UPDATE bookings SET status = 'completed' WHERE id = $1`, [b.id]), /Check the renter's driver's license/),
  )
  await as(db, U.owner, () => db.query('SELECT mark_license_checked($1)', [b.id]))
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
    // Public display details only (business name and listing count from 00017): never email or phone
    assert.deepEqual(Object.keys(names[0]).sort(), ['avatar_url', 'business_name', 'full_name', 'id', 'listed_vehicles'])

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
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id, r.public])), { ids: false, licenses: false, 'payment-proofs': false, selfies: false, 'vehicle-docs': false, 'vehicle-photos': true })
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

// ── Manual payments and commission (00012) ──────────────────

const notificationsFor = async (db, uid) =>
  (await db.query('SELECT title, link FROM notifications WHERE user_id = $1 ORDER BY created_at', [uid])).rows

test('each booking records SiqRide’s commission, from the setting at the time, and users can’t change it', async () => {
  const db = await fixtureDb()
  const first = await as(db, U.renter, () => insertBooking(db, U.renter, { commission_rate: 0, commission_amount: 0 }))
  assert.equal(Number(first.total_amount), 2 * VEHICLE_RATE)
  assert.deepEqual([Number(first.commission_rate), Number(first.commission_amount)], [0.1, 100]) // default 10%

  await db.exec(`INSERT INTO app_settings (key, value) VALUES ('commission_percent', '12.5')`)
  await db.query(`INSERT INTO renter_verifications (renter_id, status) VALUES ($1, 'approved')`, [U.stranger])
  const second = await as(db, U.stranger, () => insertBooking(db, U.stranger, { pickup_date: isoDate(5), return_date: isoDate(6) }))
  assert.deepEqual([Number(second.commission_rate), Number(second.commission_amount)], [0.125, 62.5])
  assert.equal(Number((await db.query('SELECT commission_rate FROM bookings WHERE id = $1', [first.id])).rows[0].commission_rate), 0.1)

  await as(db, U.owner, () =>
    assert.rejects(db.query(`UPDATE bookings SET commission_amount = 0 WHERE id = $1`, [first.id]), /commission is set by SiqRide/),
  )
  await as(db, U.renter, () =>
    assert.rejects(db.query(`UPDATE bookings SET commission_rate = 0 WHERE id = $1`, [first.id]), /commission is set by SiqRide/),
  )
})

test('owners can accept without GCash/Maya (cash), and manage only their own payment details', async () => {
  const db = await fixtureDb()
  const b = await as(db, U.renter, () => insertBooking(db, U.renter))
  await as(db, U.owner, async () => {
    await db.query('DELETE FROM owner_payment_details WHERE owner_id = $1', [U.owner])
    await db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [b.id])
    await assert.rejects(db.query(`INSERT INTO owner_payment_details (owner_id, gcash_number, gcash_name) VALUES ($1, '12345', 'Owner')`, [U.owner]), /check constraint/)
    await assert.rejects(db.query(`INSERT INTO owner_payment_details (owner_id, maya_number) VALUES ($1, '09181234567')`, [U.owner]), /chk_maya_complete/)
    await assert.rejects(db.query(`INSERT INTO owner_payment_details (owner_id, accepts_cash) VALUES ($1, false)`, [U.owner]), /chk_some_method/)
    await db.query(`INSERT INTO owner_payment_details (owner_id, accepts_cash, maya_number, maya_name) VALUES ($1, false, '09181234567', 'Owner Santos')`, [U.owner])
    await assert.rejects(db.query(`INSERT INTO owner_payment_details (owner_id, gcash_number, gcash_name) VALUES ($1, '09171111111', 'X')`, [U.driver]), /row-level security/)
  })
  await as(db, U.renter, async () => {
    await assert.rejects(db.query(`INSERT INTO owner_payment_details (owner_id, gcash_number, gcash_name) VALUES ($1, '09171111111', 'Renter')`, [U.renter]), /row-level security/)
    assert.equal((await db.query('SELECT * FROM owner_payment_details')).rows.length, 0)
  })
})

test('the renter of a confirmed booking sees how to pay at pickup (cash only if the owner set nothing)', async () => {
  const db = await fixtureDb()
  const b = await as(db, U.renter, () => insertBooking(db, U.renter))
  const details = (uid) => as(db, uid, async () => (await db.query('SELECT * FROM get_booking_payment_details($1)', [b.id])).rows)

  assert.deepEqual(await details(U.renter), []) // not accepted yet
  await as(db, U.owner, () => db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [b.id]))
  assert.deepEqual(await details(U.renter), [{ accepts_cash: true, gcash_number: '09171234567', gcash_name: 'Owner Santos', maya_number: null, maya_name: null }])
  assert.equal((await details(U.owner)).length, 1)
  assert.deepEqual(await details(U.stranger), [])

  await db.query('DELETE FROM owner_payment_details')
  assert.deepEqual(await details(U.renter), [{ accepts_cash: true, gcash_number: null, gcash_name: null, maya_number: null, maya_name: null }])
})

/** A confirmed booking whose pickup day is today, with the renter's license on file. */
async function pickupToday(db) {
  const paths = await uploadVerificationPhotos(db, U.renter)
  await db.query(`UPDATE renter_verifications SET license_url = $2, license_number = 'N01-23-456789' WHERE renter_id = $1`, [U.renter, paths.front])
  const b = await as(db, U.renter, () => insertBooking(db, U.renter, { pickup_date: isoDate(0), return_date: isoDate(2) }))
  await as(db, U.owner, () => db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [b.id]))
  return b
}

const flags = async (db) => (await db.query('SELECT kind, booking_id FROM booking_flags ORDER BY created_at')).rows
const bookingRow = async (db, bookingId) => (await db.query('SELECT * FROM bookings WHERE id = $1', [bookingId])).rows[0]

test('accepting opens the chat; at pickup the owner checks the license, then records the payment', async () => {
  const db = await fixtureDb()
  const b = await pickupToday(db)
  assert.equal((await db.query('SELECT count(*)::int AS n FROM conversations WHERE booking_id = $1', [b.id])).rows[0].n, 1)
  assert.ok((await bookingRow(db, b.id)).accepted_at)

  // The owner sees the license as soon as the booking is confirmed
  const lic = await as(db, U.owner, () => db.query('SELECT license_number FROM get_booking_renter_license($1)', [b.id]))
  assert.deepEqual(lic.rows, [{ license_number: 'N01-23-456789' }])

  await as(db, U.owner, async () => {
    await assert.rejects(db.query(`SELECT record_pickup_payment($1, 'cash')`, [b.id]), /license first/)
    await db.query('SELECT mark_license_checked($1)', [b.id])
    await assert.rejects(db.query(`SELECT record_pickup_payment($1, 'card')`, [b.id]), /cash, GCash or Maya/)
    await assert.rejects(db.query(`SELECT record_pickup_payment($1, 'gcash', 'x')`, [b.id]), /reference number/)
  })
  await as(db, U.renter, () => assert.rejects(db.query(`SELECT record_pickup_payment($1, 'cash')`, [b.id]), /Booking not found/))

  await as(db, U.owner, () => db.query(`SELECT record_pickup_payment($1, 'cash', 'ignored for cash')`, [b.id]))
  assert.equal(await status(db, 'bookings', b.id), 'paid_confirmed')
  const pay = (await db.query('SELECT method, status, amount, reference_number, reviewed_by FROM payments WHERE booking_id = $1', [b.id])).rows[0]
  assert.deepEqual({ ...pay, amount: Number(pay.amount) }, { method: 'cash', status: 'paid', amount: 2 * VEHICLE_RATE, reference_number: null, reviewed_by: U.owner })
  assert.deepEqual((await notificationsFor(db, U.renter)).at(-1), { title: 'Enjoy your ride!', link: `/renter/bookings/${b.id}` })
  await as(db, U.owner, () => assert.rejects(db.query(`SELECT record_pickup_payment($1, 'cash')`, [b.id]), /isn't waiting for payment/))
})

test('nobody records pickups, returns or no-shows by editing the booking directly', async () => {
  const db = await fixtureDb()
  const b = await pickupToday(db)
  await as(db, U.renter, async () => {
    await assert.rejects(db.query(`UPDATE bookings SET renter_pickup_confirmed_at = now() WHERE id = $1`, [b.id]), /Use the buttons/)
    await assert.rejects(db.query(`UPDATE bookings SET status = 'cancelled', no_show_by = 'owner' WHERE id = $1`, [b.id]), /Use the buttons/)
  })
  // Owners can't update a confirmed booking at all (RLS matches no rows)
  await as(db, U.owner, () => db.query(`UPDATE bookings SET accepted_at = NULL, commission_basis_booking_id = $1 WHERE id = $1`, [b.id]))
  const row = await bookingRow(db, b.id)
  assert.deepEqual([row.status, row.renter_pickup_confirmed_at, row.no_show_by, row.commission_basis_booking_id], ['accepted_awaiting_payment', null, null, null])
  assert.ok(row.accepted_at)
})

test('a GCash or Maya reference can only be recorded once', async () => {
  const db = await fixtureDb()
  const b = await pickupToday(db)
  await as(db, U.owner, async () => {
    await db.query('SELECT mark_license_checked($1)', [b.id])
    await db.query(`SELECT record_pickup_payment($1, 'gcash', '1234 567 890123')`, [b.id])
  })
  assert.equal((await db.query('SELECT reference_number FROM payments WHERE booking_id = $1', [b.id])).rows[0].reference_number, '1234567890123')

  await db.query(`INSERT INTO renter_verifications (renter_id, status) VALUES ($1, 'approved')`, [U.stranger])
  const other = await as(db, U.stranger, () => insertBooking(db, U.stranger, { pickup_date: isoDate(5), return_date: isoDate(6) }))
  await as(db, U.owner, async () => {
    await db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [other.id])
    await db.query('SELECT mark_license_checked($1)', [other.id])
    await assert.rejects(db.query(`SELECT record_pickup_payment($1, 'gcash', '1234567890123')`, [other.id]), /already been used/)
  })
})

test('a renter can report an owner no-show from the pickup date; it cancels the booking and alerts admins', async () => {
  const db = await fixtureDb()
  const early = await as(db, U.renter, () => insertBooking(db, U.renter, { pickup_date: isoDate(5), return_date: isoDate(6) }))
  await as(db, U.owner, () => db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [early.id]))
  await as(db, U.renter, () => assert.rejects(db.query('SELECT report_no_show($1)', [early.id]), /from the pickup date/))

  const b = await pickupToday(db)
  await as(db, U.stranger, () => assert.rejects(db.query('SELECT report_no_show($1)', [b.id]), /Booking not found/))
  await as(db, U.renter, () => db.query('SELECT report_no_show($1, $2)', [b.id, 'Waited an hour at the port']))
  const row = await bookingRow(db, b.id)
  assert.deepEqual([row.status, row.no_show_by, row.no_show_note], ['cancelled', 'owner', 'Waited an hour at the port'])
  assert.deepEqual(await flags(db), [{ kind: 'owner_no_show', booking_id: b.id }])
  assert.equal((await notificationsFor(db, U.admin)).at(-1).link, '/admin/flags')
  assert.equal((await notificationsFor(db, U.owner)).at(-1).title, "Renter reported you didn't show up")

  // The owner can't then claim the rental happened
  await as(db, U.owner, () => assert.rejects(db.query(`SELECT record_pickup_payment($1, 'cash')`, [b.id]), /isn't waiting for payment/))
  assert.equal(await status(db, 'vehicles', VEHICLE), 'approved') // one strike: listings stay up
  // Flags are for admins only
  await as(db, U.owner, async () => assert.equal((await db.query('SELECT * FROM booking_flags')).rows.length, 0))
})

test('a second owner no-show in 90 days pauses the owner’s listings until an admin re-approves them', async () => {
  const db = await fixtureDb()
  const first = await pickupToday(db)
  await as(db, U.renter, () => db.query('SELECT report_no_show($1)', [first.id]))
  await db.query(`INSERT INTO renter_verifications (renter_id, status) VALUES ($1, 'approved')`, [U.stranger])
  const second = await as(db, U.stranger, () => insertBooking(db, U.stranger, { pickup_date: isoDate(0), return_date: isoDate(1) }))
  await as(db, U.owner, () => db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [second.id]))
  await as(db, U.stranger, () => db.query('SELECT report_no_show($1)', [second.id]))
  assert.equal(await status(db, 'vehicles', VEHICLE), 'pending_approval')
  assert.equal((await notificationsFor(db, U.owner)).at(-1).title, 'Your listings are paused')
  await as(db, U.owner, () => assert.rejects(db.query(`UPDATE vehicles SET status = 'approved' WHERE id = $1`, [VEHICLE]), /admin/i))
})

test('an owner can report a renter no-show, without strikes against the owner', async () => {
  const db = await fixtureDb()
  const b = await pickupToday(db)
  await as(db, U.owner, () => db.query('SELECT report_no_show($1)', [b.id]))
  assert.equal((await bookingRow(db, b.id)).no_show_by, 'renter')
  assert.deepEqual((await flags(db)).map((f) => f.kind), ['renter_no_show'])
  assert.equal((await notificationsFor(db, U.renter)).at(-1).title, 'Booking cancelled: no-show')
})

test('the renter confirms pickup and return; gaps with the owner’s records are flagged', async () => {
  const db = await fixtureDb()
  const b = await pickupToday(db)

  // Renter has the scooter but the owner never recorded a payment
  await as(db, U.renter, () => db.query('SELECT confirm_pickup_by_renter($1)', [b.id]))
  assert.ok((await bookingRow(db, b.id)).renter_pickup_confirmed_at)
  assert.deepEqual((await flags(db)).map((f) => f.kind), ['pickup_not_recorded'])
  assert.equal((await notificationsFor(db, U.owner)).at(-1).title, 'Record the payment')
  await as(db, U.renter, () => db.query('SELECT confirm_pickup_by_renter($1)', [b.id])) // twice: no second flag
  assert.equal((await flags(db)).length, 1)

  // Return: only after the rental starts, never in the future
  await as(db, U.renter, () => assert.rejects(db.query('SELECT confirm_return_by_renter($1, $2)', [b.id, isoDate(0)]), /once the rental has started/))
  await as(db, U.owner, async () => {
    await db.query('SELECT mark_license_checked($1)', [b.id])
    await db.query(`SELECT record_pickup_payment($1, 'cash')`, [b.id])
  })
  // Move the rental into the past (as if it ran from 6 to 4 days ago)
  await db.query('UPDATE bookings SET pickup_date = $2, return_date = $3 WHERE id = $1', [b.id, isoDate(-6), isoDate(-4)])
  await as(db, U.renter, async () => {
    await assert.rejects(db.query('SELECT confirm_return_by_renter($1, $2)', [b.id, isoDate(1)]), /between the pickup date and today/)
    await db.query('SELECT confirm_return_by_renter($1, $2)', [b.id, isoDate(-1)]) // kept it 3 more days
    await assert.rejects(db.query('SELECT confirm_return_by_renter($1, $2)', [b.id, isoDate(-4)]), /already told us/)
  })
  assert.deepEqual((await flags(db)).map((f) => f.kind), ['pickup_not_recorded', 'returned_late'])
  assert.match((await db.query(`SELECT details FROM booking_flags WHERE kind = 'returned_late'`)).rows[0].details, /3 days after/)
})

test('cancelling an accepted booking and rebooking the same owner for less keeps the original commission', async () => {
  const db = await fixtureDb()
  const long = await as(db, U.renter, () => insertBooking(db, U.renter, { pickup_date: isoDate(0), return_date: isoDate(5) }))
  assert.equal(Number(long.commission_amount), 250) // 5 days × 500 × 10%
  await as(db, U.owner, () => db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [long.id]))
  await as(db, U.renter, () => db.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [long.id]))
  assert.ok((await bookingRow(db, long.id)).cancelled_at)
  assert.deepEqual((await flags(db)).map((f) => f.kind), ['cancelled_at_pickup'])

  const short = await as(db, U.renter, () => insertBooking(db, U.renter, { pickup_date: isoDate(0), return_date: isoDate(2) }))
  assert.equal(Number(short.total_amount), 1000)
  assert.deepEqual([Number(short.commission_amount), short.commission_basis_booking_id], [250, long.id])
  assert.deepEqual((await flags(db)).map((f) => f.kind), ['cancelled_at_pickup', 'rebooked_shorter'])

  // A cancelled request the owner never accepted doesn't count
  await db.query(`INSERT INTO renter_verifications (renter_id, status) VALUES ($1, 'approved')`, [U.stranger])
  const req = await as(db, U.stranger, () => insertBooking(db, U.stranger, { pickup_date: isoDate(10), return_date: isoDate(15) }))
  await as(db, U.stranger, () => db.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [req.id]))
  const again = await as(db, U.stranger, () => insertBooking(db, U.stranger, { pickup_date: isoDate(10), return_date: isoDate(11) }))
  assert.deepEqual([Number(again.commission_amount), again.commission_basis_booking_id], [50, null])
})

test('admins record commission payments; owners see only their own and can’t add any', async () => {
  const db = await fixtureDb()
  await as(db, U.admin, () => db.query(`INSERT INTO commission_payments (owner_id, amount, method, reference) VALUES ($1, 150, 'GCash', 'ABC123')`, [U.owner]))
  assert.equal((await db.query('SELECT recorded_by FROM commission_payments')).rows[0].recorded_by, U.admin)
  await as(db, U.owner, async () => {
    assert.equal((await db.query('SELECT amount FROM commission_payments')).rows.length, 1)
    await assert.rejects(db.query(`INSERT INTO commission_payments (owner_id, amount) VALUES ($1, 9999)`, [U.owner]), /row-level security/)
  })
  await as(db, U.driver, async () => assert.equal((await db.query('SELECT * FROM commission_payments')).rows.length, 0))
})

// ── Blocked dates and scheduled reminders (00014) ───────────

const block = (db, from, to, reason = 'personal') =>
  db.query(`INSERT INTO vehicle_blocks (vehicle_id, owner_id, start_date, end_date, reason) VALUES ($1, $2, $3, $4, $5) RETURNING *`, [VEHICLE, U.owner, from, to, reason])

test('owners block dates on their own vehicles; renters can’t book over them and see only “unavailable”', async () => {
  const db = await fixtureDb()
  const pending = await as(db, U.renter, () => insertBooking(db, U.renter, { pickup_date: isoDate(3), return_date: isoDate(5) }))

  await as(db, U.owner, async () => {
    await assert.rejects(block(db, isoDate(-1), isoDate(1)), /today or later/)
    await assert.rejects(block(db, isoDate(5), isoDate(4)), /can't be before the first/)
    await block(db, isoDate(4), isoDate(6), 'maintenance')
    // A request made before the block can't be accepted over it
    await assert.rejects(db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [pending.id]), /You blocked some of these dates/)
  })
  await as(db, U.driver, () => assert.rejects(
    db.query(`INSERT INTO vehicle_blocks (vehicle_id, owner_id, start_date, end_date, reason) VALUES ($1, $2, $3, $3, 'other')`, [VEHICLE, U.driver, isoDate(1)]),
    /row-level security/,
  ))

  await as(db, U.renter, async () => {
    await assert.rejects(insertBooking(db, U.renter, { pickup_date: isoDate(6), return_date: isoDate(8) }), /isn't available on some of those dates/)
    await insertBooking(db, U.renter, { pickup_date: isoDate(7), return_date: isoDate(8) }) // the day after the block is fine
    assert.equal((await db.query('SELECT * FROM vehicle_blocks')).rows.length, 0) // reasons stay private
  })
  const unavailable = await asGuest(db, () => db.query('SELECT start_date::text AS s, end_date::text AS e FROM get_vehicle_unavailable_dates($1)', [VEHICLE]))
  assert.deepEqual(unavailable.rows, [{ s: isoDate(4), e: isoDate(6) }])

  // Owners can't block over a confirmed booking
  await as(db, U.owner, async () => {
    await db.query('DELETE FROM vehicle_blocks')
    await db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [pending.id])
    await assert.rejects(block(db, isoDate(4), isoDate(4)), /confirmed booking/)
    await block(db, isoDate(5), isoDate(5)) // the return day is free
  })
  const after = await asGuest(db, () => db.query('SELECT start_date::text AS s, end_date::text AS e FROM get_vehicle_unavailable_dates($1)', [VEHICLE]))
  assert.deepEqual(after.rows, [{ s: isoDate(3), e: isoDate(4) }, { s: isoDate(5), e: isoDate(5) }])
})

test('blocking the dates of a cancelled booking, or the days right after a rental, is flagged', async () => {
  const db = await fixtureDb()
  const b = await as(db, U.renter, () => insertBooking(db, U.renter, { pickup_date: isoDate(2), return_date: isoDate(5) }))
  await as(db, U.owner, () => db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [b.id]))
  await as(db, U.renter, () => db.query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [b.id]))
  assert.deepEqual(await flags(db), [])

  await as(db, U.owner, () => block(db, isoDate(20), isoDate(21))) // unrelated dates
  assert.deepEqual(await flags(db), [])
  await as(db, U.owner, () => block(db, isoDate(3), isoDate(4), 'walk_in'))
  assert.deepEqual(await flags(db), [{ kind: 'blocked_after_booking', booking_id: b.id }])
  assert.match((await db.query('SELECT details FROM booking_flags')).rows[0].details, /walk-in customer.*cancelled/)

  // A rental under way that ends on day 8; the owner blocks days 8–9
  const r = await pickupToday(db)
  await db.query(`UPDATE bookings SET return_date = $2, status = 'paid_confirmed' WHERE id = $1`, [r.id, isoDate(8)])
  await as(db, U.owner, () => block(db, isoDate(8), isoDate(9)))
  const blockFlags = (await flags(db)).filter((f) => f.kind === 'blocked_after_booking').map((f) => f.booking_id)
  assert.deepEqual(blockFlags, [b.id, r.id])
})

const manilaAt = (daysFromToday, hour) => `${isoDate(daysFromToday)}T${String(hour).padStart(2, '0')}:00:00+08:00`
const remind = async (db, daysFromToday, hour) =>
  (await db.query('SELECT send_booking_reminders($1) AS n', [manilaAt(daysFromToday, hour)])).rows[0].n

test('reminders: pickup day for both sides, then “did you get it?”, then the owner, each once', async () => {
  const db = await fixtureDb()
  const b = await pickupToday(db) // pickup today, return in 2 days
  await db.query('DELETE FROM notifications')
  const titles = async (uid) => (await notificationsFor(db, uid)).map((n) => n.title)

  assert.equal(await remind(db, 0, 6), 0) // too early
  await remind(db, 0, 8)
  assert.deepEqual(await titles(U.renter), ['Pickup today'])
  assert.deepEqual(await titles(U.owner), ['Pickup today'])
  assert.equal(await remind(db, 0, 9), 0) // nothing twice

  await remind(db, 0, 19)
  assert.deepEqual(await titles(U.renter), ['Pickup today', 'Did you get your scooter?'])
  await remind(db, 1, 8)
  assert.deepEqual(await titles(U.owner), ['Pickup today', 'Record the payment'])
  assert.equal((await notificationsFor(db, U.owner)).at(-1).link, `/owner/bookings/${b.id}`)

  // After the return date with nothing recorded: one flag for admins
  await remind(db, 3, 8)
  await remind(db, 4, 8)
  assert.deepEqual((await flags(db)).map((f) => f.kind), ['payment_not_recorded'])

  // Reminders are internal: users can't call the job or read what was sent
  await as(db, U.renter, async () => {
    await assert.rejects(db.query('SELECT send_booking_reminders()'), /permission denied/)
    assert.equal((await db.query('SELECT * FROM booking_reminders')).rows.length, 0)
  })
})

test('reminders: return day, then “mark completed” and “when did you return it?”; unanswered requests expire', async () => {
  const db = await fixtureDb()
  const b = await pickupToday(db)
  await as(db, U.owner, async () => {
    await db.query('SELECT mark_license_checked($1)', [b.id])
    await db.query(`SELECT record_pickup_payment($1, 'cash')`, [b.id])
  })
  await db.query('DELETE FROM notifications')

  await remind(db, 2, 8) // return day
  assert.deepEqual((await notificationsFor(db, U.renter)).map((n) => n.title), ['Return day'])
  await remind(db, 3, 8)
  assert.deepEqual((await notificationsFor(db, U.owner)).map((n) => n.title), ['Mark the rental completed'])
  assert.deepEqual((await notificationsFor(db, U.renter)).map((n) => n.title), ['Return day', 'When did you return the scooter?'])

  // A request nobody answered expires and the renter is told
  await db.query(`INSERT INTO renter_verifications (renter_id, status) VALUES ($1, 'approved')`, [U.stranger])
  const req = await as(db, U.stranger, () => insertBooking(db, U.stranger, { pickup_date: isoDate(10), return_date: isoDate(11) }))
  await db.query('SELECT send_booking_reminders()')
  assert.equal(await status(db, 'bookings', req.id), 'pending_owner_response')
  await db.query(`UPDATE bookings SET request_expires_at = now() - interval '1 minute' WHERE id = $1`, [req.id])
  await db.query('SELECT send_booking_reminders()')
  assert.equal(await status(db, 'bookings', req.id), 'expired')
  assert.deepEqual((await notificationsFor(db, U.stranger)).at(-1), { title: 'Request expired', link: `/renter/bookings/${req.id}` })
})

// ── Pickup pin (00015) ──────────────────────────────────────

test('a booking can carry a pinned pickup point on Siquijor, fixed once the request is sent', async () => {
  const db = await fixtureDb()
  const PORT = { pickup_lat: 9.2134, pickup_lng: 123.5149 } // Siquijor town pier
  const b = await as(db, U.renter, () => insertBooking(db, U.renter, PORT))
  assert.deepEqual([b.pickup_lat, b.pickup_lng], [PORT.pickup_lat, PORT.pickup_lng])

  await as(db, U.renter, async () => {
    await assert.rejects(insertBooking(db, U.renter, { pickup_date: isoDate(10), return_date: isoDate(11), pickup_lat: 9.2 }), /chk_pickup_point/)
    // Dumaguete, on the mainland
    await assert.rejects(insertBooking(db, U.renter, { pickup_date: isoDate(10), return_date: isoDate(11), pickup_lat: 9.3068, pickup_lng: 123.3054 }), /chk_pickup_point/)
    await assert.rejects(db.query('UPDATE bookings SET pickup_lat = 9.1, pickup_lng = 123.6 WHERE id = $1', [b.id]), /can't be changed after booking/)
  })
  // The owner sees it; a stranger doesn't
  await as(db, U.owner, async () => assert.equal((await db.query('SELECT pickup_lat FROM bookings WHERE id = $1', [b.id])).rows[0].pickup_lat, PORT.pickup_lat))
  await as(db, U.stranger, async () => assert.equal((await db.query('SELECT pickup_lat FROM bookings WHERE id = $1', [b.id])).rows.length, 0))
})

// ── Owner applications (00016) ──────────────────────────────

test('owner applications need the applicant’s own ID and selfie, reach admins, and need a reason to reject', async () => {
  const db = await fixtureDb()
  const applicant = id(52)
  await db.query('INSERT INTO auth.users (id, raw_user_meta_data) VALUES ($1, $2)', [applicant, { full_name: 'Maria Owner', role: 'owner' }])
  const upload = async (uid, bucket, name) => {
    const path = `${uid}/${name}.jpg`
    await db.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ($1, $2, $3)`, [bucket, path, uid])
    return path
  }
  const apply = (row) => {
    const full = { applicant_id: applicant, owner_role: 'owner', status: 'pending', id_type: 'philsys', municipality: 'Larena', ...row }
    const cols = Object.keys(full)
    return db.query(`INSERT INTO owner_driver_applications (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`, Object.values(full))
  }

  const idFront = await upload(applicant, 'ids', 'id-front')
  const selfie = await upload(applicant, 'selfies', 'selfie')
  const othersId = await upload(U.renter, 'ids', 'id-front')
  await as(db, applicant, async () => {
    await assert.rejects(apply({}), /Upload a photo of your ID and a selfie/)
    await assert.rejects(apply({ id_url: othersId, selfie_url: selfie }), /Upload a photo of your ID and a selfie/)
    await assert.rejects(apply({ id_url: idFront, selfie_url: selfie, municipality: null }), /town where you're based/)
    await assert.rejects(apply({ id_url: idFront, selfie_url: selfie, owner_role: 'driver', id_type: 'passport' }), /driver's license/)
    await assert.rejects(apply({ id_url: idFront, selfie_url: selfie, status: 'approved' }), /Only an admin/)
    const row = (await apply({ id_url: idFront, selfie_url: selfie, address: '  Brgy. Tigbawan  ' })).rows[0]
    assert.equal(row.address, 'Brgy. Tigbawan')
    assert.ok(row.submitted_at)
    // While pending it can't be changed (the update policy only matches rejected applications)
    await db.query(`UPDATE owner_driver_applications SET municipality = 'Maria' WHERE applicant_id = $1`, [applicant])
  })
  const app = async () => (await db.query('SELECT * FROM owner_driver_applications WHERE applicant_id = $1', [applicant])).rows[0]
  assert.equal((await app()).municipality, 'Larena')
  assert.deepEqual((await notificationsFor(db, U.admin)).at(-1), { title: 'Owner application to review', link: '/admin/owner-driver-approvals' })

  // Admins can see the photos; other users can't
  const sees = (uid) => as(db, uid, async () => (await db.query(`SELECT name FROM storage.objects WHERE bucket_id = 'ids' AND name = $1`, [idFront])).rows.length)
  assert.equal(await sees(U.admin), 1)
  assert.equal(await sees(U.owner), 0)

  await as(db, U.admin, async () => {
    await assert.rejects(db.query(`UPDATE owner_driver_applications SET status = 'rejected' WHERE applicant_id = $1`, [applicant]), /Say why/)
    await db.query(`UPDATE owner_driver_applications SET status = 'rejected', admin_notes = 'The ID photo is blurry' WHERE applicant_id = $1`, [applicant])
  })

  // Resubmit with a sharper photo
  const sharper = await upload(applicant, 'ids', 'id-front-2')
  await as(db, applicant, () => db.query(`UPDATE owner_driver_applications SET status = 'pending', id_url = $2 WHERE applicant_id = $1`, [applicant, sharper]))
  assert.deepEqual([(await app()).status, (await app()).admin_notes], ['pending', 'The ID photo is blurry'])
  const alerts = await db.query(`SELECT body FROM notifications WHERE user_id = $1 AND title = 'Owner application to review' ORDER BY created_at`, [U.admin])
  assert.match(alerts.rows.at(-1).body, /Maria Owner applied as a scooter owner in Larena \(resubmitted/)

  await as(db, U.admin, () => db.query(`UPDATE owner_driver_applications SET status = 'approved' WHERE applicant_id = $1`, [applicant]))
  assert.equal((await db.query('SELECT role FROM profiles WHERE id = $1', [applicant])).rows[0].role, 'owner')
  assert.equal((await db.query('SELECT is_approved_owner($1) AS ok', [applicant])).rows[0].ok, true)
})

// ── Rental businesses and fleets (00017) ────────────────────

/** Photos of a vehicle's CR and OR in the owner's vehicle-docs folder. */
async function uploadVehiclePapers(db, uid, tag = '') {
  const cr = `${uid}/cr${tag}-${Math.random().toString(36).slice(2)}.jpg`
  const or = `${uid}/or${tag}-${Math.random().toString(36).slice(2)}.jpg`
  await db.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('vehicle-docs', $1, $3), ('vehicle-docs', $2, $3)`, [cr, or, uid])
  return { cr, or }
}

test('a rental business applies with its registration and permit, and renters see its name', async () => {
  const db = await fixtureDb()
  const shop = id(53)
  await db.query('INSERT INTO auth.users (id, raw_user_meta_data) VALUES ($1, $2)', [shop, { full_name: 'Pedro Shop', role: 'owner' }])
  const up = async (bucket, name) => {
    const path = `${shop}/${name}.jpg`
    await db.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ($1, $2, $3)`, [bucket, path, shop])
    return path
  }
  const idFront = await up('ids', 'id-front')
  const selfie = await up('selfies', 'selfie')
  const permit = await up('ids', 'business-permit')
  const othersPermit = `${U.owner}/business-permit.jpg`
  await db.query(`INSERT INTO storage.objects (bucket_id, name, owner) VALUES ('ids', $1, $2)`, [othersPermit, U.owner])
  const apply = (row) => {
    const full = { applicant_id: shop, owner_role: 'owner', status: 'pending', id_type: 'philsys', municipality: 'San Juan', id_url: idFront, selfie_url: selfie,
      account_type: 'business', business_name: 'Pedro Scooter Rentals', business_reg_type: 'dti', business_reg_number: 'abc-12345', business_permit_url: permit, fleet_size: 8, ...row }
    const cols = Object.keys(full)
    return db.query(`INSERT INTO owner_driver_applications (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`, Object.values(full))
  }
  await as(db, shop, async () => {
    await assert.rejects(apply({ business_name: ' ' }), /business name/)
    await assert.rejects(apply({ business_reg_number: null }), /registration number/)
    await assert.rejects(apply({ business_permit_url: null }), /business permit/)
    await assert.rejects(apply({ business_permit_url: othersPermit }), /business permit/)
    await assert.rejects(apply({ owner_role: 'driver', id_type: 'drivers_license' }), /rents out vehicles/)
    const row = (await apply({})).rows[0]
    assert.equal(row.business_reg_number, 'ABC-12345')
  })
  assert.match((await db.query(`SELECT body FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`, [U.admin])).rows[0].body, /rental business \(Pedro Scooter Rentals\) in San Juan/)
  await as(db, U.admin, () => db.query(`UPDATE owner_driver_applications SET status = 'approved' WHERE applicant_id = $1`, [shop]))

  // The fleet: each scooter has its own papers and needs its own approval
  const fleet = []
  await as(db, shop, async () => {
    for (const plate of ['111 AAA', '222 BBB']) {
      const p = await uploadVehiclePapers(db, shop)
      fleet.push((await db.query(`INSERT INTO vehicles (owner_id, type, make, model, year, plate_number, daily_rate, location, town, status, cr_url, or_url) VALUES ($1, 'scooter', 'Honda', 'Beat', 2023, $2, 350, 'San Juan', 'San Juan', 'pending_approval', $3, $4) RETURNING id`, [shop, plate, p.cr, p.or])).rows[0].id)
    }
  })
  for (const v of fleet) await db.query(`INSERT INTO vehicle_photos (vehicle_id, photo_url) VALUES ($1, 'https://example.com/p.jpg')`, [v])
  await as(db, U.admin, () => db.query(`UPDATE vehicles SET status = 'approved' WHERE id = ANY($1)`, [fleet]))
  const seen = await asGuest(db, () => db.query(`SELECT business_name, listed_vehicles FROM public_profiles WHERE id = $1`, [shop]))
  assert.deepEqual(seen.rows[0], { business_name: 'Pedro Scooter Rentals', listed_vehicles: 2 })
  // Individual owners have no business name
  assert.equal((await asGuest(db, () => db.query(`SELECT business_name FROM public_profiles WHERE id = $1`, [U.owner]))).rows[0].business_name, null)
})

test('every listed vehicle needs its own CR and OR, a plate not already listed, and re-review when they change', async () => {
  const db = await fixtureDb()
  const insert = (row) => {
    const full = { owner_id: U.owner, type: 'scooter', make: 'Yamaha', model: 'Mio', year: 2023, plate_number: 'NEW 1', daily_rate: 300, location: 'Lazi', town: 'Lazi', status: 'pending_approval', ...row }
    const cols = Object.keys(full)
    return db.query(`INSERT INTO vehicles (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`, Object.values(full))
  }
  const mine = await uploadVehiclePapers(db, U.owner)
  const theirs = await uploadVehiclePapers(db, U.renter)
  await as(db, U.owner, async () => {
    await assert.rejects(insert({}), /CR and latest OR/)
    await assert.rejects(insert({ cr_url: theirs.cr, or_url: theirs.or }), /CR and latest OR/)
    // Same plate as the fixture's listed scooter ('ABC 123'), written differently
    await assert.rejects(insert({ plate_number: 'abc-123', cr_url: mine.cr, or_url: mine.or }), /already listed/)
    // A draft can be saved without papers, but not sent for review
    const draft = (await insert({ status: 'draft', plate_number: 'drf  9' })).rows[0]
    assert.equal(draft.plate_number, 'DRF 9')
    await assert.rejects(db.query(`UPDATE vehicles SET status = 'pending_approval' WHERE id = $1`, [draft.id]), /CR and latest OR/)
    const v = (await insert({ cr_url: mine.cr, or_url: mine.or })).rows[0]
    assert.ok(v.submitted_at)
    const second = await uploadVehiclePapers(db, U.owner, '2')
    await insert({ plate_number: 'NEW 2', cr_url: second.cr, or_url: second.or })
  })
  // Two new listings, one alert
  assert.deepEqual((await notificationsFor(db, U.admin)).map((n) => n.title), ['Listings to review'])

  await as(db, U.admin, async () => {
    await assert.rejects(db.query(`UPDATE vehicles SET status = 'rejected' WHERE plate_number = 'NEW 2'`), /Say why/)
    await db.query(`UPDATE vehicles SET status = 'rejected', admin_notes = 'The OR has expired' WHERE plate_number = 'NEW 2'`)
  })

  // Price changes keep an approved listing live; new papers or plate send it back for review
  const fresh = await uploadVehiclePapers(db, U.owner, '3')
  await as(db, U.owner, async () => {
    await db.query(`UPDATE vehicles SET daily_rate = 520 WHERE id = $1`, [VEHICLE])
    assert.equal(await status(db, 'vehicles', VEHICLE), 'approved')
    await assert.rejects(db.query(`UPDATE vehicles SET plate_number = 'ZZZ 999' WHERE id = $1`, [VEHICLE]), /CR and latest OR/)
    await db.query(`UPDATE vehicles SET plate_number = 'ZZZ 999', cr_url = $2, or_url = $3 WHERE id = $1`, [VEHICLE, fresh.cr, fresh.or])
  })
  assert.equal(await status(db, 'vehicles', VEHICLE), 'pending_approval')
  // Nobody else can open an owner's papers; admins can
  const sees = (uid) => as(db, uid, async () => (await db.query(`SELECT 1 FROM storage.objects WHERE bucket_id = 'vehicle-docs' AND name = $1`, [fresh.cr])).rows.length)
  assert.deepEqual([await sees(U.admin), await sees(U.renter), await sees(U.owner)], [1, 0, 1])
})

// ── Email alerts (00018) ────────────────────────────────────

test('every notification is queued for email; chats wait, and read, opted-out or stale alerts are skipped', async () => {
  const db = await fixtureDb()
  const outbox = async () =>
    (await db.query(`SELECT n.title, o.user_id, o.status, o.last_error, o.send_after > now() + interval '10 minutes' AS delayed
                       FROM email_outbox o JOIN notifications n ON n.id = o.notification_id ORDER BY n.title`)).rows
  const alert = (uid, title, link = '/renter/bookings') =>
    db.query('INSERT INTO notifications (user_id, title, body, link) VALUES ($1, $2, $3, $4) RETURNING id', [uid, title, 'Body', link])

  await alert(U.renter, 'Booking accepted!')
  await alert(U.owner, 'New booking request', '/owner/booking-requests')
  const conv = (await db.query('INSERT INTO conversations (renter_id, owner_driver_id) VALUES ($1, $2) RETURNING id', [U.renter, U.owner])).rows[0].id
  await as(db, U.renter, () => db.query('INSERT INTO messages (conversation_id, sender_id, body) VALUES ($1, $2, $3)', [conv, U.renter, 'Hi! Is it free?']))
  assert.deepEqual((await outbox()).map((o) => [o.title, o.status, o.delayed]), [
    ['Booking accepted!', 'pending', false],
    ['New booking request', 'pending', false],
    ['New message from renter', 'pending', true], // chats wait 15 minutes
  ])

  // Read in the app before it went out; the owner turned email alerts off
  await db.query(`UPDATE notifications SET read = true WHERE title = 'Booking accepted!'`)
  await as(db, U.owner, () => db.query('UPDATE profiles SET email_alerts = false WHERE id = $1', [U.owner]))
  // No pg_net here, so nothing is sent; the rest is still sorted out
  assert.equal((await db.query('SELECT send_pending_emails() AS n')).rows[0].n, 0)
  assert.deepEqual((await outbox()).map((o) => [o.title, o.status, o.last_error]), [
    ['Booking accepted!', 'skipped', 'Read in the app'],
    ['New booking request', 'skipped', 'Email alerts turned off'],
    ['New message from renter', 'pending', null], // not due yet
  ])
  // Never sent late: two days on, it's dropped
  await alert(U.renter, 'Return day')
  await db.query(`SELECT send_pending_emails(now() + interval '3 days')`)
  assert.deepEqual((await outbox()).filter((o) => o.title === 'Return day').map((o) => o.last_error), ['Too old to send'])

  // Users can't read the outbox or switch someone else's alerts; admins can read it
  await as(db, U.renter, async () => {
    assert.equal((await db.query('SELECT 1 FROM email_outbox')).rows.length, 0)
    await db.query('UPDATE profiles SET email_alerts = true WHERE id = $1', [U.owner])
    await assert.rejects(db.query('SELECT send_pending_emails()'), /permission denied/)
  })
  assert.equal((await db.query('SELECT email_alerts FROM profiles WHERE id = $1', [U.owner])).rows[0].email_alerts, false)
  await as(db, U.admin, async () => assert.equal((await db.query('SELECT 1 FROM email_outbox')).rows.length, 4))
})

// ── Vehicle towns (00021) ───────────────────────────────────

test('listings need one of the six towns, and existing ones were given theirs', async () => {
  const db = await fixtureDb()
  // The fixture listing ("Siquijor Port") was there before 00021: no town yet, still listed
  assert.equal((await db.query('SELECT town FROM vehicles WHERE id = $1', [VEHICLE])).rows[0].town, null)

  // How 00021 filled in existing listings (run again on sample locations)
  const guess = async (location) => (await db.query(
    `SELECT CASE
       WHEN $1 ~* 'larena' THEN 'Larena' WHEN $1 ~* 'villanueva' THEN 'Enrique Villanueva'
       WHEN $1 ~* '\\mmaria\\M' AND $1 !~* 'santa\\s+maria' THEN 'Maria' WHEN $1 ~* '\\mlazi\\M' THEN 'Lazi'
       WHEN $1 ~* 'san\\s*juan' THEN 'San Juan' END AS town`, [location])).rows[0].town
  assert.equal(await guess('Lazi, Siquijor'), 'Lazi')
  assert.equal(await guess('Brgy. Poblacion, E. Villanueva'), 'Enrique Villanueva')
  assert.equal(await guess('Sanjuan beach road'), 'San Juan')
  assert.equal(await guess('Santa Maria St, Siquijor'), null) // a street name, not the town

  const papers = await uploadVehiclePapers(db, U.owner, 'town')
  const insert = (town) => as(db, U.owner, () => db.query(
    `INSERT INTO vehicles (owner_id, type, make, model, year, plate_number, daily_rate, location, town, status, cr_url, or_url)
     VALUES ($1, 'scooter', 'Honda', 'Beat', 2024, 'TWN 1', 300, 'Near the port', $2, 'pending_approval', $3, $4) RETURNING id`,
    [U.owner, town, papers.cr, papers.or]))
  await assert.rejects(insert(null), /Choose the town/)
  await assert.rejects(insert('Dumaguete'), /check/i) // not on Siquijor
  const id = (await insert('Larena')).rows[0].id

  // A town can't be removed once set; older listings without one can still be edited
  await as(db, U.owner, async () => {
    await assert.rejects(db.query(`UPDATE vehicles SET town = NULL WHERE id = $1`, [id]), /Choose the town/)
    await db.query(`UPDATE vehicles SET daily_rate = 460 WHERE id = $1`, [VEHICLE])
    await db.query(`UPDATE vehicles SET town = 'Siquijor' WHERE id = $1`, [VEHICLE])
  })
  assert.equal((await db.query('SELECT town, daily_rate FROM vehicles WHERE id = $1', [VEHICLE])).rows[0].town, 'Siquijor')
})

test('an admin can approve a listing only with its CR, OR, town, a photo and an approved owner', async () => {
  const db = await fixtureDb()
  const approve = (vid) => as(db, U.admin, () => db.query(`UPDATE vehicles SET status = 'approved' WHERE id = $1`, [vid]))
  const addPhoto = (vid) => db.query(`INSERT INTO vehicle_photos (vehicle_id, photo_url) VALUES ($1, 'https://example.com/p.jpg')`, [vid])
  // Rows an owner couldn't send through the app (the API checks papers on submit), made directly
  const listing = async (owner, plate, extra = '') => (await db.query(
    `INSERT INTO vehicles (owner_id, type, make, model, year, plate_number, daily_rate, location, status ${extra ? ', ' + extra.split('=')[0] : ''})
     VALUES ($1, 'scooter', 'Yamaha', 'Mio', 2023, $2, 350, 'Near the port', 'pending_approval' ${extra ? ', ' + extra.split('=')[1] : ''}) RETURNING id`,
    [owner, plate])).rows[0].id

  const noPapers = await listing(U.owner, 'APR 1', `town='Larena'`)
  await addPhoto(noPapers)
  await assert.rejects(approve(noPapers), /CR and latest OR/)

  const papers = await uploadVehiclePapers(db, U.owner, 'apr')
  const ok = (await as(db, U.owner, () => db.query(
    `INSERT INTO vehicles (owner_id, type, make, model, year, plate_number, daily_rate, location, town, status, cr_url, or_url)
     VALUES ($1, 'scooter', 'Yamaha', 'Mio', 2023, 'APR 2', 350, 'Near the port', 'Larena', 'pending_approval', $2, $3) RETURNING id`,
    [U.owner, papers.cr, papers.or]))).rows[0].id
  await assert.rejects(approve(ok), /photo of the vehicle/)
  await addPhoto(ok)
  await approve(ok)
  assert.equal((await db.query('SELECT status FROM vehicles WHERE id = $1', [ok])).rows[0].status, 'approved')

  // Pausing and resuming an approved listing needs nothing new
  await as(db, U.owner, async () => {
    await db.query(`UPDATE vehicles SET status = 'inactive' WHERE id = $1`, [ok])
    await db.query(`UPDATE vehicles SET status = 'approved' WHERE id = $1`, [ok])
  })

  // No town, or an owner whose account isn't approved: no approval either
  const p2 = await uploadVehiclePapers(db, U.pendingOwner, 'apr')
  const pending = await listing(U.pendingOwner, 'APR 3', `cr_url, or_url, town='${p2.cr}', '${p2.or}', 'Lazi'`)
  await addPhoto(pending)
  await assert.rejects(approve(pending), /owner's account is approved/)
  const noTown = await listing(U.owner, 'APR 4', `cr_url, or_url='${papers.cr}', '${papers.or}'`)
  await addPhoto(noTown)
  await assert.rejects(approve(noTown), /its town/)
})

test('listings live without papers are hidden until they are sent with papers and approved again', async () => {
  const db = await fixtureDb()
  const row = async () => (await db.query('SELECT status, admin_notes FROM vehicles WHERE id = $1', [VEHICLE])).rows[0]
  await insertBooking(db, U.renter, { owner_id: U.owner, status: 'accepted_awaiting_payment' })

  // The API can't run it; the migration runs it once
  await as(db, U.owner, () => assert.rejects(db.query('SELECT hide_listings_without_papers()'), /permission denied/))
  // The fixture listing (approved before the CR/OR check, no papers) is hidden at once
  assert.equal((await db.query('SELECT hide_listings_without_papers() AS n')).rows[0].n, 1)
  const hidden = await row()
  assert.equal(hidden.status, 'rejected')
  assert.match(hidden.admin_notes, /CR and latest OR/)
  const alert = (await notificationsFor(db, U.owner)).at(-1)
  assert.equal(alert.title, 'Add the CR and OR for your listings')
  assert.equal(alert.link, '/owner/vehicles')
  assert.equal((await db.query('SELECT hide_listings_without_papers() AS n')).rows[0].n, 0)

  // Gone from search; the renter with a booking still sees the vehicle
  assert.equal((await as(db, U.stranger, () => db.query('SELECT id FROM vehicles WHERE id = $1', [VEHICLE]))).rows.length, 0)
  assert.equal((await as(db, U.renter, () => db.query('SELECT id FROM vehicles WHERE id = $1', [VEHICLE]))).rows.length, 1)

  // The owner can't put it back live themselves
  await as(db, U.owner, () => assert.rejects(db.query(`UPDATE vehicles SET status = 'approved' WHERE id = $1`, [VEHICLE]), /needs an admin/))

  // They add the papers and send it for review; an admin approves it again
  const papers = await uploadVehiclePapers(db, U.owner, 'old')
  await as(db, U.owner, () => db.query(
    `UPDATE vehicles SET cr_url = $2, or_url = $3, town = 'Siquijor', status = 'pending_approval' WHERE id = $1`, [VEHICLE, papers.cr, papers.or]))
  await db.query(`INSERT INTO vehicle_photos (vehicle_id, photo_url) VALUES ($1, 'https://example.com/p.jpg')`, [VEHICLE])
  await as(db, U.admin, () => db.query(`UPDATE vehicles SET status = 'approved' WHERE id = $1`, [VEHICLE]))
  assert.equal((await row()).status, 'approved')
})

// ── Tuktuk rides, paid to the driver (00020) ────────────────

/** A ride request from the renter, as /renter/tuktuk sends it. */
function bookRide(db, uid, days = 0) {
  return as(db, uid, async () => (await db.query(
    `INSERT INTO tuktuk_ride_requests (renter_id, pickup_location, dropoff_location, ride_date, ride_time, passengers)
     VALUES ($1, 'Siquijor pier', 'Salagdoong Beach', $2, '14:30', 2) RETURNING *`, [uid, isoDate(days)])).rows[0])
}
const acceptRide = (db, rideId, fare = 250) =>
  as(db, U.driver, () => db.query(`UPDATE tuktuk_ride_requests SET driver_id = $2, total_amount = $3, status = 'accepted_awaiting_payment' WHERE id = $1`, [rideId, U.driver, fare]))

test('tuktuk drivers hear about new rides, record the fare at the end, and the ride is done', async () => {
  const db = await fixtureDb()
  const ride = await bookRide(db, U.renter)
  // Approved drivers only (not scooter-only owners or unapproved applicants)
  assert.deepEqual((await notificationsFor(db, U.driver)).map((n) => n.title), ['New tuktuk request'])
  assert.deepEqual(await notificationsFor(db, U.owner), [])
  assert.deepEqual(await notificationsFor(db, U.pendingOwner), [])

  await acceptRide(db, ride.id)
  const row = async () => (await db.query('SELECT * FROM tuktuk_ride_requests WHERE id = $1', [ride.id])).rows[0]
  assert.ok((await row()).accepted_at)

  // The passenger sees how to pay; a stranger sees nothing
  const details = (uid) => as(db, uid, async () => (await db.query('SELECT * FROM get_ride_payment_details($1)', [ride.id])).rows)
  assert.equal((await details(U.renter))[0].accepts_cash, true)
  assert.deepEqual(await details(U.stranger), [])

  // Only the driver records the payment; the passenger can't mark it done or stamp columns
  await as(db, U.renter, async () => {
    await assert.rejects(db.query(`SELECT record_ride_payment($1, 'cash')`, [ride.id]), /Ride not found/)
    await db.query(`UPDATE tuktuk_ride_requests SET completed_at = now() WHERE id = $1`, [ride.id])
  })
  assert.equal((await row()).completed_at, null)
  await as(db, U.driver, async () => {
    await assert.rejects(db.query(`SELECT record_ride_payment($1, 'card')`, [ride.id]), /cash, GCash or Maya/)
    await db.query(`SELECT record_ride_payment($1, 'gcash', '1234 5678 90')`, [ride.id])
  })
  assert.deepEqual([(await row()).status, !!(await row()).completed_at], ['completed', true])
  const pay = (await db.query('SELECT amount, method, status, reference_number, payer_id FROM payments WHERE tuktuk_request_id = $1', [ride.id])).rows[0]
  assert.deepEqual({ ...pay, amount: Number(pay.amount) }, { amount: 250, method: 'gcash', status: 'paid', reference_number: '1234567890', payer_id: U.renter })
  assert.deepEqual((await notificationsFor(db, U.renter)).at(-1), { title: 'Thanks for riding!', link: '/renter/tuktuk' })
  await as(db, U.driver, () => assert.rejects(db.query(`SELECT record_ride_payment($1, 'cash')`, [ride.id]), /isn't waiting for payment/))
})

test('rides are paid on the day, either side can call them off, and unanswered requests expire', async () => {
  const db = await fixtureDb()
  const later = await bookRide(db, U.renter, 3)
  await acceptRide(db, later.id)
  await as(db, U.driver, async () => {
    await assert.rejects(db.query(`SELECT record_ride_payment($1, 'cash')`, [later.id]), /on the day of the ride/)
    // The driver has to say why
    await assert.rejects(db.query(`SELECT cancel_ride($1, '')`, [later.id]), /why you're cancelling/)
    await db.query(`SELECT cancel_ride($1, 'Tuktuk broke down')`, [later.id])
  })
  const cancelled = (await db.query('SELECT status, cancelled_by, cancel_reason FROM tuktuk_ride_requests WHERE id = $1', [later.id])).rows[0]
  assert.deepEqual(cancelled, { status: 'cancelled', cancelled_by: 'driver', cancel_reason: 'Tuktuk broke down' })
  assert.match((await db.query(`SELECT body FROM notifications WHERE user_id = $1 AND title = 'Your driver cancelled'`, [U.renter])).rows[0].body, /Tuktuk broke down/)

  // The passenger cancels an accepted ride: the driver is told
  const second = await bookRide(db, U.renter, 1)
  await acceptRide(db, second.id)
  await as(db, U.renter, () => db.query(`SELECT cancel_ride($1, 'Plans changed')`, [second.id]))
  assert.equal((await db.query(`SELECT cancelled_by FROM tuktuk_ride_requests WHERE id = $1`, [second.id])).rows[0].cancelled_by, 'renter')
  assert.equal((await notificationsFor(db, U.driver)).at(-1).title, 'Ride cancelled')
  // A stranger can't cancel someone's ride
  const third = await bookRide(db, U.renter, 1)
  await as(db, U.stranger, () => assert.rejects(db.query(`SELECT cancel_ride($1, 'nope')`, [third.id]), /Ride not found/))

  // Nobody answered in an hour
  assert.equal((await db.query('SELECT expire_tuktuk_requests() AS n')).rows[0].n, 0)
  assert.equal((await db.query(`SELECT expire_tuktuk_requests(now() + interval '61 minutes') AS n`)).rows[0].n, 1)
  assert.equal(await status(db, 'tuktuk_ride_requests', third.id), 'expired')
  assert.equal((await notificationsFor(db, U.renter)).at(-1).title, 'No driver this time')
})

// ── Search by dates (00019) ─────────────────────────────────

test('search hides vehicles booked or blocked for the dates, for guests too', async () => {
  const db = await fixtureDb()
  const taken = async (from, to) =>
    asGuest(db, async () => (await db.query('SELECT v FROM get_unavailable_vehicle_ids($1, $2) v', [isoDate(from), isoDate(to)])).rows.map((r) => r.v))

  // A request the owner hasn't answered doesn't hide it
  const b = await as(db, U.renter, () => insertBooking(db, U.renter, { pickup_date: isoDate(5), return_date: isoDate(8) }))
  assert.deepEqual(await taken(5, 8), [])
  // Once accepted, days 5–7 are taken; the return day (8) is free for the next renter
  await as(db, U.owner, () => db.query(`UPDATE bookings SET status = 'accepted_awaiting_payment' WHERE id = $1`, [b.id]))
  assert.deepEqual(await taken(4, 6), [VEHICLE])
  assert.deepEqual(await taken(7, 9), [VEHICLE])
  assert.deepEqual(await taken(8, 10), [])
  assert.deepEqual(await taken(1, 5), [])
  // An owner block includes its last day
  await as(db, U.owner, () => db.query(`INSERT INTO vehicle_blocks (vehicle_id, owner_id, start_date, end_date, reason) VALUES ($1, $2, $3, $3, 'maintenance')`, [VEHICLE, U.owner, isoDate(12)]))
  assert.deepEqual(await taken(10, 12), [])
  assert.deepEqual(await taken(10, 13), [VEHICLE])
  // Nonsense ranges hide nothing
  assert.deepEqual(await taken(9, 5), [])
})

test('alert emails escape names, link into the app and say how to turn them off', async () => {
  const db = await fixtureDb()
  await db.query(`INSERT INTO app_settings (key, value) VALUES ('app_url', 'https://siqride.app/')`)
  const n = (await db.query(`INSERT INTO notifications (user_id, title, body, link) VALUES ($1, $2, $3, $4) RETURNING id`,
    [U.owner, 'New message from <b>Eve</b>', 'Tom & Jerry "said" hi', '/owner/messages/1'])).rows[0].id
  const m = (await db.query('SELECT * FROM render_alert_email($1)', [n])).rows[0]
  assert.equal(m.subject, 'New message from <b>Eve</b>') // plain text: no escaping needed
  assert.match(m.html, /New message from &lt;b&gt;Eve&lt;\/b&gt;/)
  assert.match(m.html, /Tom &amp; Jerry &quot;said&quot; hi/)
  assert.match(m.html, /href="https:\/\/siqride\.app\/owner\/messages\/1"/)
  assert.match(m.html, /href="https:\/\/siqride\.app\/owner\/profile"/)
  assert.match(m.body_text, /Open SiqRide: https:\/\/siqride\.app\/owner\/messages\/1/)
  // A link that leaves the app goes to the home page instead
  const evil = (await db.query(`INSERT INTO notifications (user_id, title, body, link) VALUES ($1, 'x', 'y', '//evil.example') RETURNING id`, [U.renter])).rows[0].id
  const e = (await db.query('SELECT html FROM render_alert_email($1)', [evil])).rows[0]
  assert.match(e.html, /href="https:\/\/siqride\.app\/"/)
  assert.match(e.html, /href="https:\/\/siqride\.app\/renter\/profile"/)
})
