import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatReportFreshness,
  getCrowdReportSummary,
  submitCrowdReport,
} from './checkins.js'

const apiBaseUrl = 'https://3njt0g1045.execute-api.ap-south-1.amazonaws.com'

test('loads a summary for the selected destination', async () => {
  const originalFetch = globalThis.fetch
  let requestUrl
  let requestOptions

  globalThis.fetch = async (url, options) => {
    requestUrl = url.toString()
    requestOptions = options

    return {
      ok: true,
      json: async () => ({
        placeId: 'red-fort',
        windowMinutes: 60,
        reportCount: 0,
        reportsCapped: false,
        counts: { Green: 0, Yellow: 0, Orange: 0, Red: 0 },
        signalStatus: 'insufficient_reports',
        crowdLevel: null,
        latestReportAt: null,
      }),
    }
  }

  try {
    const summary = await getCrowdReportSummary('red-fort')

    assert.equal(
      requestUrl,
      `${apiBaseUrl}/checkins?placeId=red-fort`,
    )
    assert.equal(requestOptions.method, undefined)
    assert.equal(summary.signalStatus, 'insufficient_reports')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('rejects report counts that do not match the summary total', async () => {
  const originalFetch = globalThis.fetch

  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      placeId: 'red-fort',
      windowMinutes: 60,
      reportCount: 1,
      reportsCapped: false,
      counts: { Green: 0, Yellow: 0, Orange: 0, Red: 0 },
      signalStatus: 'insufficient_reports',
      crowdLevel: null,
      latestReportAt: null,
    }),
  })

  try {
    await assert.rejects(getCrowdReportSummary('red-fort'), /invalid summary/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('submits only the selected destination and crowd level', async () => {
  const originalFetch = globalThis.fetch
  let requestUrl
  let requestOptions

  globalThis.fetch = async (url, options) => {
    requestUrl = url
    requestOptions = options

    return {
      ok: true,
      json: async () => ({
        placeId: 'red-fort',
        crowdLevel: 'Orange',
        reportedAt: '2026-12-18T00:00:00.000Z',
      }),
    }
  }

  try {
    const result = await submitCrowdReport('red-fort', 'Orange')

    assert.equal(requestUrl, `${apiBaseUrl}/checkins`)
    assert.equal(requestOptions.method, 'POST')
    assert.deepEqual(JSON.parse(requestOptions.body), {
      placeId: 'red-fort',
      crowdLevel: 'Orange',
    })
    assert.equal(result.crowdLevel, 'Orange')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('rejects invalid summaries and crowd levels', async () => {
  const originalFetch = globalThis.fetch

  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ placeId: 'another-place' }),
  })

  try {
    await assert.rejects(getCrowdReportSummary('red-fort'), /invalid summary/)
    await assert.rejects(
      submitCrowdReport('red-fort', 'Busy'),
      /available crowd levels/,
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('formats recent report freshness in minutes and hours', () => {
  const now = Date.parse('2026-12-18T01:00:00.000Z')

  assert.equal(
    formatReportFreshness('2026-12-18T00:59:30.000Z', now),
    'Just reported',
  )
  assert.equal(
    formatReportFreshness('2026-12-18T00:42:00.000Z', now),
    'Latest report 18 min ago',
  )
  assert.equal(
    formatReportFreshness('2026-12-17T22:00:00.000Z', now),
    'Latest report 3 hr ago',
  )
})
