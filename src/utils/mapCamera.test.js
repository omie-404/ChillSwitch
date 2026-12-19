import test from 'node:test'
import assert from 'node:assert/strict'
import { getRouteVisibleZoom, getVisibleAreaMapCenter } from './mapCamera.js'

function fakeMap(size = { x: 360, y: 640 }) {
  return {
    getSize: () => size,
    project: ([lat, lng], zoom) => ({ x: lng * 2 ** zoom, y: lat * 2 ** zoom }),
    unproject: ([x, y], zoom) => [y / 2 ** zoom, x / 2 ** zoom],
  }
}

test('visible map centring offsets the map centre by half the inset difference', () => {
  const map = fakeMap()
  assert.deepEqual(
    getVisibleAreaMapCenter(map, [20, 30], 4, { top: 180, bottom: 300 }),
    [23.75, 30],
  )
})

test('route zoom chooses the closest fitting zoom down to 12, then falls back to 12', () => {
  const map = fakeMap({ x: 400, y: 800 })
  const destination = { lat: 0, lng: 0 }
  const nearbyOrigin = { lat: 0, lng: 0.03 }
  assert.equal(getRouteVisibleZoom(map, destination, nearbyOrigin, 14, { top: 120, bottom: 180 }), 12)

  const farOrigin = { lat: 0, lng: 100 }
  assert.equal(getRouteVisibleZoom(map, destination, farOrigin, 14, { top: 120, bottom: 180 }), 12)
})
