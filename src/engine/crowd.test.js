import assert from 'node:assert/strict'
import test from 'node:test'
import { crowdScoreThresholds, crowdWeights } from '../config/weights.js'
import { estimateCrowd, getCrowdLevel } from './crowd.js'

test('initial crowd weights add up to one', () => {
  const totalWeight = Object.values(crowdWeights).reduce(
    (total, weight) => total + weight,
    0,
  )

  assert.ok(Math.abs(totalWeight - 1) < Number.EPSILON)
})

test('maps estimated scores to the configured crowd levels', () => {
  assert.equal(getCrowdLevel(0), 'Green')
  assert.equal(getCrowdLevel(crowdScoreThresholds.yellow - 1), 'Green')
  assert.equal(getCrowdLevel(crowdScoreThresholds.yellow), 'Yellow')
  assert.equal(getCrowdLevel(crowdScoreThresholds.orange), 'Orange')
  assert.equal(getCrowdLevel(crowdScoreThresholds.red), 'Red')
  assert.equal(getCrowdLevel(100), 'Red')
  assert.throws(() => getCrowdLevel(101), { name: 'RangeError' })
})

test('uses the estimated profile alone when no supporting signals exist', () => {
  assert.deepEqual(
    estimateCrowd({
      historicalScore: 48,
    }),
    {
      score: 48,
      confidence: {
        level: 'low',
        reason: 'Only an estimated demand profile is available.',
      },
      reasons: ['Estimated demand profile: 48/100.'],
    },
  )
})

test('combines report observations using their crowd-level distribution', () => {
  const result = estimateCrowd({
    historicalScore: 40,
    reportSummary: {
      reportCount: 10,
      counts: { Green: 1, Yellow: 1, Orange: 2, Red: 6 },
      signalStatus: 'reported',
      reportsCapped: false,
    },
  })

  assert.equal(result.score, 50)
  assert.deepEqual(result.reasons, [
    'Estimated demand profile: 40/100.',
    'Recent visitor reports: 10 reports, estimated score 70/100.',
  ])
  assert.equal(result.confidence.level, 'medium')
})

test('includes an external signal when provided and rebalances absent inputs', () => {
  const result = estimateCrowd({
    historicalScore: 40,
    externalScore: 80,
  })

  assert.equal(result.score, 46)
  assert.deepEqual(result.reasons, [
    'Estimated demand profile: 40/100.',
    'External signals: estimated crowd score 80/100.',
  ])
  assert.equal(
    result.confidence.reason,
    'No recent visitor reports; supporting estimates are not validated.',
  )
})

test('uses agreement and report volume to set confidence', () => {
  const highConfidence = estimateCrowd({
    historicalScore: 30,
    reportSummary: {
      reportCount: 10,
      counts: { Green: 8, Yellow: 1, Orange: 1, Red: 0 },
      signalStatus: 'reported',
      reportsCapped: false,
    },
  })
  const mixedReports = estimateCrowd({
    historicalScore: 30,
    reportSummary: {
      reportCount: 3,
      counts: { Green: 1, Yellow: 1, Orange: 1, Red: 0 },
      signalStatus: 'mixed_reports',
      reportsCapped: false,
    },
  })

  assert.equal(highConfidence.confidence.level, 'high')
  assert.match(highConfidence.confidence.reason, /10 recent reports/)
  assert.equal(mixedReports.confidence.level, 'low')
})

test('keeps low-volume visitor reports from overstating confidence', () => {
  const result = estimateCrowd({
    historicalScore: 35,
    reportSummary: {
      reportCount: 2,
      counts: { Green: 0, Yellow: 2, Orange: 0, Red: 0 },
      signalStatus: 'insufficient_reports',
      reportsCapped: false,
    },
  })

  assert.equal(result.confidence.level, 'low')
  assert.match(result.confidence.reason, /2 recent reports/)
})

test('is deterministic for identical inputs', () => {
  const input = {
    historicalScore: 45,
    externalScore: 55,
    reportSummary: {
      reportCount: 4,
      counts: { Green: 0, Yellow: 1, Orange: 3, Red: 0 },
      signalStatus: 'reported',
      reportsCapped: false,
    },
  }

  assert.deepEqual(estimateCrowd(input), estimateCrowd(input))
})

test('rejects invalid scores and report distributions', () => {
  assert.throws(() => estimateCrowd({ historicalScore: -1 }), {
    name: 'RangeError',
  })
  assert.throws(
    () => estimateCrowd({ historicalScore: 40, externalScore: 101 }),
    { name: 'RangeError' },
  )
  assert.throws(
    () =>
      estimateCrowd({
        historicalScore: 40,
        reportSummary: {
          reportCount: 3,
          counts: { Green: 1, Yellow: 0, Orange: 0, Red: 0 },
        },
      }),
    { name: 'TypeError' },
  )
})
