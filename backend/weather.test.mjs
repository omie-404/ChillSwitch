import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getWeatherForecastAtEta,
  isRainForecast,
  isWeatherSnapshotFresh,
  normalizeWeatherSnapshot,
  validateWeatherSnapshot,
} from '../src/engine/weather.js'
import { createWeatherFetcher } from './weather.mjs'

const syncedAt = '2026-12-19T00:00:00.000Z'
const response = {
  current: {
    time: '2026-12-19T00:00',
    temperature_2m: 12.5,
    weather_code: 3,
    relative_humidity_2m: 58,
    wind_speed_10m: 7.2,
  },
  hourly: {
    time: ['2026-12-19T00:00', '2026-12-19T01:00'],
    precipitation_probability: [10, 70],
    precipitation: [0, 0.4],
    weather_code: [3, 61],
  },
}

test('normalizes Open-Meteo data into a small UTC forecast snapshot', () => {
  const snapshot = normalizeWeatherSnapshot(response, syncedAt)

  assert.equal(snapshot.provider, 'Open-Meteo')
  assert.equal(snapshot.location, 'Delhi, India')
  assert.equal(snapshot.current.time, syncedAt)
  assert.equal(snapshot.hourly[1].time, '2026-12-19T01:00:00.000Z')
  assert.equal(snapshot.hourly[1].precipitationProbability, 70)
  assert.equal(validateWeatherSnapshot(snapshot), snapshot)
})

test('rejects missing and malformed provider data', () => {
  assert.throws(
    () => normalizeWeatherSnapshot({}, syncedAt),
    /incomplete forecast/,
  )
  assert.throws(
    () =>
      normalizeWeatherSnapshot(
        {
          ...response,
          hourly: {
            ...response.hourly,
            precipitation: [0],
          },
        },
        syncedAt,
      ),
    /invalid weather values/,
  )
})

test('reads the forecast hour containing ETA and detects rain', () => {
  const snapshot = normalizeWeatherSnapshot(response, syncedAt)
  const forecast = getWeatherForecastAtEta(
    snapshot,
    new Date('2026-12-19T01:34:00.000Z'),
  )

  assert.equal(forecast.precipitationProbability, 70)
  assert.equal(isRainForecast(forecast), true)
  assert.equal(isRainForecast(snapshot.hourly[0]), false)
  assert.equal(getWeatherForecastAtEta(snapshot, new Date('2026-12-19T03:00:00Z')), null)
})

test('treats a 50-percent rain chance as rain for the outdoor hard gate', () => {
  assert.equal(
    isRainForecast({
      precipitationProbability: 50,
      weatherCode: 3,
    }),
    true,
  )
})

test('marks snapshots stale after three hours', () => {
  const snapshot = normalizeWeatherSnapshot(response, syncedAt)

  assert.equal(
    isWeatherSnapshotFresh(snapshot, new Date('2026-12-19T02:59:00.000Z')),
    true,
  )
  assert.equal(
    isWeatherSnapshotFresh(snapshot, new Date('2026-12-19T03:01:00.000Z')),
    false,
  )
})

test('fetches the hourly Delhi forecast from Open-Meteo without an API key', async () => {
  let requestUrl
  const fetchWeather = createWeatherFetcher({
    fetchImpl: async (url) => {
      requestUrl = new URL(url)
      return {
        ok: true,
        json: async () => response,
      }
    },
    now: () => new Date(syncedAt),
  })

  const snapshot = await fetchWeather()

  assert.equal(requestUrl.hostname, 'api.open-meteo.com')
  assert.equal(requestUrl.searchParams.get('latitude'), '28.6139')
  assert.equal(requestUrl.searchParams.get('longitude'), '77.209')
  assert.equal(requestUrl.searchParams.get('timezone'), 'UTC')
  assert.equal(requestUrl.searchParams.has('hourly'), true)
  assert.equal(snapshot.syncedAt, syncedAt)
})

test('reports provider HTTP and network failures instead of returning fake weather', async () => {
  const failedFetcher = createWeatherFetcher({
    fetchImpl: async () => ({ ok: false, status: 503 }),
  })
  const unavailableFetcher = createWeatherFetcher({
    fetchImpl: async () => {
      throw new TypeError('network unavailable')
    },
  })

  await assert.rejects(failedFetcher(), /status 503/)
  await assert.rejects(unavailableFetcher(), /network unavailable/)
})
