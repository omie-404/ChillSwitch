import assert from 'node:assert/strict'
import test from 'node:test'
import { destinations } from '../data/destinations.js'
import { getRecommendations } from './recommendations.js'

const originalFetch = globalThis.fetch

function makeRecommendation(overrides = {}) {
  return {
    rank: 1,
    destination: destinations[0],
    score: 82,
    crowdScore: 20,
    travelMinutes: 18,
    arrivalTime: '2026-12-19T03:00:00.000Z',
    status: 'hours_unverified',
    reasons: ['Low estimated crowd on arrival (20/100).'],
    ...overrides,
  }
}

function makeResponse(overrides = {}) {
  return {
    recommendations: [makeRecommendation()],
    generatedAt: '2026-12-19T02:00:00.000Z',
    departureTime: '2026-12-19T02:00:00.000Z',
    clockSource: 'wall_clock',
    dataNote: 'User-provided hourly estimates.',
    ...overrides,
  }
}

function mockFetch(data, status = 200) {
  globalThis.fetch = async (url, options) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    requestUrl: url,
    requestOptions: options,
  })
}

test.afterEach(() => {
  globalThis.fetch = originalFetch
})

test('requests recommendations and maps known place IDs to local destination data', async () => {
  mockFetch(makeResponse())
  let requestedUrl

  globalThis.fetch = async (url) => {
    requestedUrl = new URL(url)
    return {
      ok: true,
      json: async () => makeResponse(),
    }
  }

  const result = await getRecommendations({
    origin: { lat: 28.6139, lng: 77.209 },
    intent: 'historical',
    excludeDestinationId: 'india-gate',
  })

  assert.equal(requestedUrl.pathname, '/recommend')
  assert.equal(requestedUrl.searchParams.get('originLat'), '28.6139')
  assert.equal(requestedUrl.searchParams.get('originLng'), '77.209')
  assert.equal(requestedUrl.searchParams.get('intent'), 'historical')
  assert.equal(
    requestedUrl.searchParams.get('excludeDestinationId'),
    'india-gate',
  )
  assert.equal(result.recommendations[0].destination, destinations[0])
})

test('omits optional filters when no intent or destination exclusion is selected', async () => {
  let requestedUrl
  mockFetch(makeResponse())
  const originalMockFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    requestedUrl = new URL(url)
    return originalMockFetch(url)
  }

  await getRecommendations({ origin: { lat: 28.6, lng: 77.2 } })

  assert.equal(requestedUrl.searchParams.has('intent'), false)
  assert.equal(requestedUrl.searchParams.has('excludeDestinationId'), false)
})

test('rejects invalid origin and intent before making a request', async () => {
  globalThis.fetch = async () => {
    throw new Error('fetch should not be called')
  }

  await assert.rejects(
    getRecommendations({ origin: { lat: 91, lng: 77 } }),
    /valid starting point/,
  )
  await assert.rejects(
    getRecommendations({
      origin: { lat: 28, lng: 77 },
      intent: 'unknown',
    }),
    /available travel interests/,
  )
})

test('reports API errors clearly', async () => {
  mockFetch({ error: 'Origin coordinates are required.' }, 400)

  await assert.rejects(
    getRecommendations({ origin: { lat: 28, lng: 77 } }),
    /Origin coordinates are required/,
  )
})

test('rejects malformed or unknown recommendations', async () => {
  mockFetch(makeResponse({
    recommendations: [makeRecommendation({
      destination: { id: 'unknown-place' },
    })],
  }))

  await assert.rejects(
    getRecommendations({ origin: { lat: 28, lng: 77 } }),
    /invalid recommendations/,
  )

  mockFetch(makeResponse({
    recommendations: [makeRecommendation({ score: 101 })],
  }))

  await assert.rejects(
    getRecommendations({ origin: { lat: 28, lng: 77 } }),
    /invalid recommendations/,
  )
})

test('hides unknown daylight and opening status from recommendation reasons', async () => {
  mockFetch(makeResponse({
    recommendations: [makeRecommendation({
      reasons: [
        'Low estimated crowd on arrival (20/100).',
        'Daylight requirement not verified.',
        'Hours not verified; open status is unknown.',
      ],
    })],
  }))

  const result = await getRecommendations({
    origin: { lat: 28, lng: 77 },
  })

  assert.deepEqual(result.recommendations[0].reasons, [
    'Low estimated crowd on arrival (20/100).',
  ])
})

test('preserves destinations excluded by the ETA rain forecast', async () => {
  mockFetch(
    makeResponse({
      weatherExclusions: [
        {
          destinationId: 'red-fort',
          name: 'Red Fort',
          arrivalTime: '2026-12-19T03:00:00.000Z',
          precipitationProbability: 70,
          weatherCode: 61,
        },
      ],
      weatherForecastSyncedAt: '2026-12-19T02:00:00.000Z',
    }),
  )

  const result = await getRecommendations({
    origin: { lat: 28, lng: 77 },
  })

  assert.equal(result.weatherExclusions[0].name, 'Red Fort')
  assert.equal(result.weatherForecastSyncedAt, '2026-12-19T02:00:00.000Z')
})
