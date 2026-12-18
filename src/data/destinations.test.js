import assert from 'node:assert/strict'
import test from 'node:test'
import { destinations } from './destinations.js'

test('all 18 destinations have explicit visiting-hours provenance', () => {
  assert.equal(destinations.length, 18)
  assert.equal(new Set(destinations.map(({ id }) => id)).size, 18)

  for (const destination of destinations) {
    assert.ok(destination.visitingHours)
    assert.ok(
      destination.visitingHours.status === 'unverified' ||
        (destination.visitingHours.status === 'verified' &&
          typeof destination.visitingHours.sourceUrl === 'string' &&
          destination.visitingHours.sourceUrl.startsWith('https://')),
      `${destination.name} must have verified hours with a source or be marked unverified`,
    )
  }
})
