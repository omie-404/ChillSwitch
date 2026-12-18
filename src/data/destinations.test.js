import assert from 'node:assert/strict'
import test from 'node:test'
import { destinations } from './destinations.js'

test('all 18 destinations have sourced or explicitly unknown visiting hours', () => {
  assert.equal(destinations.length, 18)
  assert.equal(new Set(destinations.map(({ id }) => id)).size, 18)

  for (const destination of destinations) {
    const visitingHours = destination.visitingHours

    assert.ok(visitingHours)
    assert.ok(
      ['verified', 'source_listed', 'unverified', 'varies'].includes(
        visitingHours.status,
      ),
      `${destination.name} must have a recognized visiting-hours status`,
    )
    assert.ok(visitingHours.sourceUrl?.startsWith('https://'))
    assert.match(visitingHours.checkedAt, /^\d{4}-\d{2}-\d{2}$/)
    assert.ok(typeof visitingHours.notes === 'string')

    if (visitingHours.status === 'verified') {
      assert.ok(visitingHours.hours)
    }

    if (
      visitingHours.status === 'unverified' ||
      visitingHours.status === 'varies'
    ) {
      assert.equal(visitingHours.hours, null)
    }

    assert.notEqual(
      visitingHours.sourceUrl,
      'https://banglasahib.org/',
      'Do not use the compromised Bangla Sahib domain as a source',
    )
  }
})

test('operator-verified schedules include the published closure and entry times', () => {
  const akshardham = destinations.find(({ id }) => id === 'akshardham')
  const nationalMuseum = destinations.find(
    ({ id }) => id === 'national-museum',
  )

  assert.equal(akshardham.visitingHours.status, 'verified')
  assert.equal(akshardham.visitingHours.opensAt, '10:00 AM')
  assert.equal(akshardham.visitingHours.closesAt, '6:30 PM')
  assert.equal(akshardham.visitingHours.lastEntry, '6:30 PM')
  assert.deepEqual(akshardham.visitingHours.closedDays, ['Monday'])

  assert.equal(nationalMuseum.visitingHours.status, 'verified')
  assert.equal(nationalMuseum.visitingHours.opensAt, '10:00 AM')
  assert.equal(nationalMuseum.visitingHours.closesAt, '6:00 PM')
  assert.equal(nationalMuseum.visitingHours.hours, '10:00 AM to 6:00 PM')
  assert.deepEqual(nationalMuseum.visitingHours.closedDays, [
    'Monday',
    'National holidays',
  ])
})
