import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getDelhiHour,
  getHourlyCrowdScore,
  hourlyCrowdProfiles,
  validateHourlyCrowdProfiles,
} from './hourlyCrowdProfiles.js'
import { estimateCrowd } from '../engine/crowd.js'

test('hourly profiles cover all destinations with 24 valid scores', () => {
  assert.doesNotThrow(validateHourlyCrowdProfiles)
})

test('returns the profile score for the requested destination and hour', () => {
  assert.equal(getHourlyCrowdScore('red-fort', 12), 94)
  assert.equal(getHourlyCrowdScore('india-gate', 19), 100)
  assert.equal(getHourlyCrowdScore('hauz-khas', 0), 7)
})

test('feeds the selected hour profile into the crowd engine with reports', () => {
  const result = estimateCrowd({
    historicalScore: getHourlyCrowdScore('red-fort', 12),
    reportSummary: {
      reportCount: 3,
      counts: { Green: 0, Yellow: 0, Orange: 0, Red: 3 },
      signalStatus: 'reported',
      reportsCapped: false,
    },
  })

  assert.equal(result.score, 92)
  assert.deepEqual(result.reasons, [
    'Estimated demand profile: 94/100.',
    'Recent visitor reports: 3 reports, estimated score 87.5/100.',
  ])
})

test('rejects unknown destinations and invalid hours', () => {
  assert.throws(() => getHourlyCrowdScore('unknown-place', 12), {
    name: 'RangeError',
  })
  assert.throws(() => getHourlyCrowdScore('red-fort', 24), {
    name: 'RangeError',
  })
})

test('gets the hour in Delhi time regardless of the computer timezone', () => {
  assert.equal(getDelhiHour(new Date('2026-12-19T00:00:00.000Z')), 5)
  assert.equal(getDelhiHour(new Date('2026-12-19T18:45:00.000Z')), 0)
  assert.throws(() => getDelhiHour(new Date('invalid')), {
    name: 'TypeError',
  })
})

test('profiles are arrays of scores rather than counts of visitors', () => {
  assert.ok(Object.values(hourlyCrowdProfiles).every((scores) => scores.length === 24))
})
