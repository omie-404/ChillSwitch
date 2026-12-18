import assert from 'node:assert/strict'
import test from 'node:test'
import { destinations } from '../data/destinations.js'
import { recommendationWeights } from '../config/weights.js'
import { getRecommendations } from './recommendations.js'

const departureTime = new Date('2026-12-22T06:00:00.000Z')

function getRecommendationOptions(overrides = {}) {
  return {
    departureTime,
    origin: { lat: 28.6139, lng: 77.209 },
    ...overrides,
  }
}

test('ranks up to three recommendations with the configured 40/60 formula', () => {
  const options = getRecommendationOptions({
    destinations: [
      destinations.find((destination) => destination.id === 'red-fort'),
      destinations.find((destination) => destination.id === 'qutub-minar'),
      destinations.find((destination) => destination.id === 'humayuns-tomb'),
      destinations.find((destination) => destination.id === 'jantar-mantar'),
    ],
    crowdScores: {
      'red-fort': 80,
      'qutub-minar': 20,
      'humayuns-tomb': 40,
      'jantar-mantar': 10,
    },
    travelMinutesByDestination: {
      'red-fort': 10,
      'qutub-minar': 20,
      'humayuns-tomb': 15,
      'jantar-mantar': 5,
    },
    intent: 'historical',
  })
  const results = getRecommendations(options)

  assert.equal(results.length, 3)
  assert.deepEqual(
    results.map(({ destination }) => destination.id),
    ['jantar-mantar', 'qutub-minar', 'humayuns-tomb'],
  )
  assert.deepEqual(
    results.map(({ rank }) => rank),
    [1, 2, 3],
  )

  const qutubResult = results[1]
  const expectedScore =
    recommendationWeights.crowd * (100 - qutubResult.crowdScore) +
    recommendationWeights.suitability * qutubResult.suitability.score

  assert.equal(qutubResult.score, Math.round(expectedScore))
  assert.equal(qutubResult.crowdScore, 20)
  assert.equal(qutubResult.travelMinutes, 20)
  assert.ok(qutubResult.reasons.some((reason) => reason.includes('Low estimated crowd on arrival')))
  assert.ok(qutubResult.reasons.some((reason) => reason.includes('20 min away')))
})

test('filters destinations that do not match the selected intent', () => {
  const results = getRecommendations(
    getRecommendationOptions({
      intent: 'peaceful',
      destinations: [
        destinations.find((destination) => destination.id === 'red-fort'),
        destinations.find((destination) => destination.id === 'lodhi-gardens'),
        destinations.find((destination) => destination.id === 'akshardham'),
      ],
      crowdScores: {
        'lodhi-gardens': 0,
        akshardham: 100,
      },
      travelMinutesByDestination: {
        'lodhi-gardens': 10,
        akshardham: 15,
      },
    }),
  )

  assert.deepEqual(
    results.map(({ destination }) => destination.id),
    ['lodhi-gardens', 'akshardham'],
  )
})

test('does not call unverified hours go now', () => {
  const result = getRecommendations(
    getRecommendationOptions({
      destinations: [destinations.find((destination) => destination.id === 'red-fort')],
      travelMinutesByDestination: { 'red-fort': 10 },
    }),
  )[0]

  assert.equal(result.status, 'hours_unverified')
  assert.ok(result.reasons.includes('Hours not verified; open status is unknown.'))
})

test('marks a verified destination that opens later as go later', () => {
  const result = getRecommendations(
    getRecommendationOptions({
      departureTime: new Date('2026-12-22T03:30:00.000Z'),
      destinations: [destinations.find((destination) => destination.id === 'akshardham')],
      travelMinutesByDestination: { akshardham: 10 },
    }),
  )[0]

  assert.equal(result.status, 'go_later')
  assert.ok(
    result.reasons.some((reason) => reason.includes('Opens after your estimated arrival')),
  )
})

test('excludes closed destinations and the current destination', () => {
  const results = getRecommendations(
    getRecommendationOptions({
      destinations: [
        destinations.find((destination) => destination.id === 'akshardham'),
        destinations.find((destination) => destination.id === 'national-museum'),
        destinations.find((destination) => destination.id === 'red-fort'),
      ],
      departureTime: new Date('2026-12-22T12:45:00.000Z'),
      travelMinutesByDestination: {
        akshardham: 10,
        'national-museum': 15,
        'red-fort': 20,
      },
      excludeDestinationId: 'red-fort',
    }),
  )

  assert.equal(results.some(({ destination }) => destination.id === 'red-fort'), false)
  assert.equal(
    results.some(({ destination }) => destination.id === 'national-museum'),
    false,
  )
})

test('uses the hourly profile at each candidate arrival hour by default', () => {
  const candidate = destinations.find(
    (destination) => destination.id === 'red-fort',
  )
  const result = getRecommendations(
    getRecommendationOptions({
      destinations: [candidate],
      travelMinutesByDestination: { 'red-fort': 60 },
    }),
  )[0]

  assert.equal(result.crowdScore, 94)
  assert.equal(result.crowdScoreSource, 'user_provided_hourly_profile')
})

test('uses a deterministic distance-based travel estimate when only origin is given', () => {
  const result = getRecommendations(
    getRecommendationOptions({
      destinations: [destinations.find((destination) => destination.id === 'red-fort')],
    }),
  )[0]

  assert.equal(result.travelTimeSource, 'distance_based_estimate')
  assert.ok(
    result.reasons.some((reason) =>
      reason.includes('distance-based estimate'),
    ),
  )
})

test('adds simulated rush points and caps the crowd score at 100', () => {
  const redFort = destinations.find(
    (destination) => destination.id === 'red-fort',
  )
  const result = getRecommendations(
    getRecommendationOptions({
      destinations: [redFort],
      departureTime: new Date('2026-12-22T00:00:00.000Z'),
      travelMinutesByDestination: { 'red-fort': 5 },
      crowdAdjustments: { 'red-fort': 35 },
    }),
  )[0]

  assert.equal(result.crowdScore, 35)
  assert.equal(result.crowdAdjustment, 35)
  assert.ok(result.reasons.some((reason) => reason.includes('Rush simulation')))

  const cappedResult = getRecommendations(
    getRecommendationOptions({
      destinations: [redFort],
      departureTime: new Date('2026-12-22T00:00:00.000Z'),
      travelMinutesByDestination: { 'red-fort': 5 },
      crowdScores: { 'red-fort': 90 },
      crowdAdjustments: { 'red-fort': 35 },
    }),
  )[0]

  assert.equal(cappedResult.crowdScore, 100)
})

test('applies simulated fog suitability penalties without changing park status', () => {
  const park = destinations.find(
    (destination) => destination.id === 'lodhi-gardens',
  )
  const result = getRecommendations(
    getRecommendationOptions({
      destinations: [park],
      travelMinutesByDestination: { 'lodhi-gardens': 10 },
      suitabilityAdjustments: { 'lodhi-gardens': 25 },
    }),
  )[0]

  assert.equal(result.suitability.score, 25)
  assert.equal(result.suitabilityAdjustment, 25)
  assert.equal(result.status, 'hours_unverified')
  assert.ok(result.reasons.some((reason) => reason.includes('Fog simulation')))
})

test('validates required time, travel-time, intent, and crowd-score inputs', () => {
  const redFort = destinations.find(
    (destination) => destination.id === 'red-fort',
  )

  assert.throws(
    () => getRecommendations({ origin: { lat: 28, lng: 77 } }),
    { name: 'TypeError' },
  )
  assert.throws(
    () =>
      getRecommendations({
        departureTime,
        destinations: [redFort],
        intent: 'unknown',
        origin: { lat: 28, lng: 77 },
      }),
    { name: 'TypeError' },
  )
  assert.throws(
    () =>
      getRecommendations({
        ...getRecommendationOptions({
          destinations: [redFort],
          travelMinutesByDestination: { 'red-fort': -1 },
        }),
      }),
    { name: 'RangeError' },
  )
  assert.throws(
    () =>
      getRecommendations({
        ...getRecommendationOptions({
          destinations: [redFort],
          travelMinutesByDestination: { 'red-fort': 10 },
          crowdScores: { 'red-fort': 101 },
        }),
      }),
    { name: 'RangeError' },
  )
  assert.throws(
    () =>
      getRecommendations({
        departureTime,
        destinations: [redFort],
      }),
    /Provide an origin or travel-time estimate/,
  )
})
