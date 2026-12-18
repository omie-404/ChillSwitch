import assert from 'node:assert/strict'
import test from 'node:test'
import { getSimulationState, updateSimulation } from './simulation.js'

const originalFetch = globalThis.fetch

function mockResponse(data, status = 200) {
  globalThis.fetch = async (url, options) => ({
    ok: status >= 200 && status < 300,
    json: async () => data,
    requestUrl: url,
    requestOptions: options,
  })
}

test.afterEach(() => {
  globalThis.fetch = originalFetch
})

test('loads an uninitialized state without inventing a clock', async () => {
  let requestUrl
  mockResponse({
    initialized: false,
    virtualTime: null,
    activeScenario: null,
    rushDestinationId: null,
    updatedAt: null,
    label: 'Simulated state',
    note: 'No simulation state is stored yet.',
  })
  const savedFetch = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    requestUrl = new URL(url)
    return savedFetch(url, options)
  }

  const state = await getSimulationState()

  assert.equal(requestUrl.pathname, '/state')
  assert.equal(state.initialized, false)
  assert.equal(state.virtualTime, null)
})

test('accepts the older uninitialized state response without a rush target', async () => {
  mockResponse({
    initialized: false,
    virtualTime: null,
    activeScenario: null,
    updatedAt: null,
  })

  const state = await getSimulationState()

  assert.equal(state.initialized, false)
  assert.equal(state.rushDestinationId, null)
})

test('loads and validates the weather status with the simulation state', async () => {
  const weather = {
    provider: 'Open-Meteo',
    location: 'Delhi, India',
    syncedAt: '2026-12-19T02:00:00.000Z',
    current: {
      time: '2026-12-19T02:00:00.000Z',
      temperatureC: 12,
      weatherCode: 3,
      relativeHumidity: 58,
      windSpeedKmh: 7,
    },
    isFresh: true,
  }
  mockResponse({
    initialized: false,
    virtualTime: null,
    activeScenario: null,
    rushDestinationId: null,
    updatedAt: null,
    weather,
  })

  const state = await getSimulationState()

  assert.equal(state.weather.provider, 'Open-Meteo')
  assert.equal(state.weather.isFresh, true)
})

test('sends Rush with the selected destination', async () => {
  let requestOptions
  mockResponse({
    initialized: true,
    virtualTime: '2026-12-19T02:00:00.000Z',
    activeScenario: 'Rush',
    rushDestinationId: 'red-fort',
    updatedAt: '2026-12-19T02:00:00.000Z',
  })
  const savedFetch = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    requestOptions = options
    return savedFetch(url, options)
  }

  const state = await updateSimulation('rush', 'red-fort')

  assert.equal(requestOptions.method, 'POST')
  assert.deepEqual(JSON.parse(requestOptions.body), {
    action: 'rush',
    destinationId: 'red-fort',
  })
  assert.equal(state.activeScenario, 'Rush')
})

test('rejects invalid actions and rush destinations before making a request', async () => {
  globalThis.fetch = async () => {
    throw new Error('fetch should not be called')
  }

  await assert.rejects(updateSimulation('unknown'), /supported simulation action/)
  await assert.rejects(updateSimulation('rush'), /Choose a destination/)
  await assert.rejects(
    updateSimulation('rush', 'not-a-place'),
    /Choose a destination/,
  )
})

test('rejects invalid simulation state returned by the API', async () => {
  mockResponse({
    initialized: true,
    virtualTime: null,
    activeScenario: 'Rush',
    rushDestinationId: null,
    updatedAt: null,
  })

  await assert.rejects(
    getSimulationState(),
    /returned invalid state/,
  )
})
