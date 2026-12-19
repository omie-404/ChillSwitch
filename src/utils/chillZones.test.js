import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CHILL_ZONE_RADIUS_M,
  distanceBetweenMeters,
  getNearbyChillZones,
} from './chillZones.js'

test('distanceBetweenMeters computes a straight-line distance', () => {
  assert.ok(Math.abs(distanceBetweenMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }) - 111_195) < 100)
})

test('getNearbyChillZones returns only found venues within the radius, sorted by distance', () => {
  const zones = [
    { destinationId: 'a', lat: 1, lng: 1, distanceM: 1000, name: 'Farther' },
    { destinationId: 'a', lat: 1, lng: 1, distanceM: CHILL_ZONE_RADIUS_M + 1, name: 'Outside' },
    { destinationId: 'b', lat: 1, lng: 1, distanceM: 1, name: 'Other place' },
    { destinationId: 'a', lat: 1, lng: 1, distanceM: 100, name: 'Nearest' },
    { destinationId: 'a', lat: null, lng: null, distanceM: null, name: 'Not found' },
    { destinationId: 'a', lat: 1, lng: 1, distanceM: CHILL_ZONE_RADIUS_M, name: 'On boundary' },
  ]

  assert.deepEqual(getNearbyChillZones(zones, 'a').map(({ name }) => name), [
    'Nearest',
    'Farther',
    'On boundary',
  ])
})
