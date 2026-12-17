import assert from 'node:assert/strict'
import test from 'node:test'
import { parseDrivingRoute } from './routing.js'

test('converts an OSRM route into map coordinates and readable estimates', () => {
  const route = parseDrivingRoute({
    code: 'Ok',
    routes: [
      {
        distance: 8861,
        duration: 712.2,
        geometry: {
          coordinates: [
            [77.208782, 28.610011],
            [77.238301, 28.655243],
          ],
        },
      },
    ],
  })

  assert.deepEqual(route, {
    coordinates: [
      [28.610011, 77.208782],
      [28.655243, 77.238301],
    ],
    distanceKm: 8.861,
    durationMinutes: 12,
  })
})

test('reports when OSRM cannot provide a valid driving route', () => {
  assert.throws(
    () => parseDrivingRoute({ code: 'NoRoute', routes: [] }),
    /could not find a driving route/,
  )
  assert.throws(
    () =>
      parseDrivingRoute({
        code: 'Ok',
        routes: [
          {
            distance: 100,
            duration: 60,
            geometry: { coordinates: [[181, 28], [77, 29]] },
          },
        ],
      }),
    /could not find a driving route/,
  )
})
