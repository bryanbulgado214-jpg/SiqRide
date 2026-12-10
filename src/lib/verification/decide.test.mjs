// Unit tests for the automatic license decision (npm run test:unit).
// The model only reports what it sees; these rules decide.
import test from 'node:test'
import assert from 'node:assert/strict'
import { decide } from './auto-check.ts'

const TODAY = '2026-12-10'
const typed = { licenseNumber: 'n01-23-456789', licenseExpiry: '2029-05-31' }
const good = {
  is_drivers_license: true,
  photos_readable: true,
  name_on_license: 'KERWIN NOJA',
  license_number_on_license: 'N01-23-456789',
  expiry_on_license: '2029-05-31',
  name_matches: true,
  signs_of_tampering: false,
  message_for_renter: null,
  notes_for_admin: 'Philippine license, clear photos.',
}
const run = (overrides) => decide({ ...good, ...overrides }, typed, TODAY)

test('a clear, matching, valid license is approved', () => {
  assert.equal(run({}).decision, 'approve')
  // Typed number with different dashes/case still matches.
  assert.equal(decide(good, { ...typed, licenseNumber: 'N0123456789' }, TODAY).decision, 'approve')
})

test('unreadable photos or the wrong document: the renter retakes them, with the model’s tip', () => {
  const r = run({ photos_readable: false, message_for_renter: 'The back photo has glare. Retake it away from the light.' })
  assert.deepEqual([r.decision, r.reason], ['retry', 'The back photo has glare. Retake it away from the light.'])
  assert.equal(run({ is_drivers_license: false }).decision, 'retry')
})

test('an expired license, or a typo in the name, number or expiry: retry', () => {
  assert.match(run({ expiry_on_license: '2026-12-10' }).reason, /expired/)
  assert.equal(
    run({ license_number_on_license: 'X99-99-999999' }).reason,
    "These don't match your driver's license: the license number. Type it exactly as shown on the license and send again."
  )
  assert.match(run({ expiry_on_license: '2030-01-01' }).reason, /: the expiry date\./)
  const name = run({ name_matches: false })
  assert.deepEqual([name.decision, /: your full name\./.test(name.reason)], ['retry', true])
})

test('every typo is listed at once, without revealing what the license says', () => {
  const r = run({ name_matches: false, license_number_on_license: 'X99-99-999999', expiry_on_license: '2030-01-01' })
  assert.equal(r.decision, 'retry')
  assert.equal(
    r.reason,
    "These don't match your driver's license: your full name, the license number and the expiry date. Type them exactly as shown on the license and send again."
  )
  assert.doesNotMatch(r.reason, /X99|2030|KERWIN/)
})

test('possible tampering or missing details: an admin decides', () => {
  assert.equal(run({ signs_of_tampering: true }).decision, 'review')
  // Tampering wins over typos: don't coach someone into matching an edited card.
  assert.equal(run({ signs_of_tampering: true, name_matches: false }).decision, 'review')
  assert.equal(run({ license_number_on_license: null }).decision, 'review')
})
