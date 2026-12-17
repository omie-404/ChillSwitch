import assert from 'node:assert/strict'
import test from 'node:test'
import { destinations } from '../data/destinations.js'
import {
  estimateDrivingMinutes,
  getCrowdMetrics,
} from './destinationMetrics.js'

test('calculates the expected crowd level at each threshold', () => {
  assert.deepEqual(getCrowdMetrics({ baseLoad: 39, capacity: 100 }), {
    percentage: 39,
    level: 'Green',
  })
  assert.deepEqual(getCrowdMetrics({ baseLoad: 40, capacity: 100 }), {
    percentage: 40,
    level: 'Yellow',
  })
  assert.deepEqual(getCrowdMetrics({ baseLoad: 59, capacity: 100 }), {
    percentage: 59,
    level: 'Yellow',
  })
  assert.deepEqual(getCrowdMetrics({ baseLoad: 60, capacity: 100 }), {
    percentage: 60,
    level: 'Orange',
  })
  assert.deepEqual(getCrowdMetrics({ baseLoad: 79, capacity: 100 }), {
    percentage: 79,
    level: 'Orange',
  })
  assert.deepEqual(getCrowdMetrics({ baseLoad: 80, capacity: 100 }), {
    percentage: 80,
    level: 'Red',
  })
})

test('does not cap percentages when baseline load exceeds capacity', () => {
  assert.deepEqual(getCrowdMetrics({ baseLoad: 12, capacity: 10 }), {
    percentage: 120,
    level: 'Red',
  })
})

test('rejects invalid crowd loads and capacities', () => {
  assert.throws(() => getCrowdMetrics({ baseLoad: -1, capacity: 10 }), {
    name: 'RangeError',
  })
  assert.throws(() => getCrowdMetrics({ baseLoad: 1, capacity: 0 }), {
    name: 'RangeError',
  })
})

test('uses the supplied reference loads to calculate the Red Fort baseline', () => {
  const redFort = destinations.find(
    (destination) => destination.id === 'red-fort',
  )

  assert.deepEqual(getCrowdMetrics(redFort), {
    percentage: 60,
    level: 'Orange',
  })
})

test('estimates driving minutes using the shortest distance and traffic factor', () => {
  assert.equal(
    estimateDrivingMinutes(
      { lat: 28.6139, lng: 77.209 },
      { lat: 28.6339, lng: 77.209 },
    ),
    7,
  )
})

test('applies the minimum time between distinct nearby places', () => {
  assert.equal(
    estimateDrivingMinutes(
      { lat: 28.6139, lng: 77.209 },
      { lat: 28.614, lng: 77.209 },
    ),
    5,
  )
})

test('returns zero for the same coordinates and rejects invalid locations', () => {
  const location = { lat: 28.6139, lng: 77.209 }

  assert.equal(estimateDrivingMinutes(location, location), 0)
  assert.throws(
    () => estimateDrivingMinutes(location, { lat: 91, lng: 0 }),
    { name: 'RangeError' },
  )
})
