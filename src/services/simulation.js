import { destinations } from '../data/destinations.js'

const apiBaseUrl =
  'https://3njt0g1045.execute-api.ap-south-1.amazonaws.com'
const actions = ['advance', 'rush', 'fog', 'reset']
const destinationIds = new Set(destinations.map(({ id }) => id))

async function requestJson(url, options) {
  const response = await fetch(url, options)
  let data

  try {
    data = await response.json()
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('The simulation service returned an invalid response.')
    }

    throw error
  }

  if (!response.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : 'The simulation request could not be completed.',
    )
  }

  return data
}

function isValidState(state) {
  const isValidWeatherSummary =
    state?.weather === undefined ||
    state.weather === null ||
    (typeof state.weather === 'object' &&
      typeof state.weather.provider === 'string' &&
      typeof state.weather.location === 'string' &&
      typeof state.weather.syncedAt === 'string' &&
      Number.isFinite(Date.parse(state.weather.syncedAt)) &&
      typeof state.weather.isFresh === 'boolean' &&
      state.weather.current &&
      typeof state.weather.current.time === 'string' &&
      Number.isFinite(Date.parse(state.weather.current.time)) &&
      Number.isFinite(state.weather.current.temperatureC) &&
      Number.isInteger(state.weather.current.weatherCode))

  const stateIsValid =
    state &&
    typeof state === 'object' &&
    isValidWeatherSummary &&
    typeof state.initialized === 'boolean' &&
    (state.virtualTime === null ||
      (typeof state.virtualTime === 'string' &&
        Number.isFinite(Date.parse(state.virtualTime)))) &&
    [null, 'Rush', 'Fog'].includes(state.activeScenario) &&
    (state.rushDestinationId === null ||
      destinationIds.has(state.rushDestinationId)) &&
    (state.updatedAt === null ||
      (typeof state.updatedAt === 'string' &&
        Number.isFinite(Date.parse(state.updatedAt))))

  if (!stateIsValid) {
    return false
  }

  if (!state.initialized) {
    return (
      state.virtualTime === null &&
      state.activeScenario === null &&
      state.rushDestinationId === null &&
      state.updatedAt === null
    )
  }

  return (
    state.virtualTime !== null &&
    state.updatedAt !== null &&
    (state.activeScenario === 'Rush'
      ? state.rushDestinationId !== null
      : state.rushDestinationId === null)
  )
}

async function validateStateResponse(promise) {
  let state = await promise

  if (
    state &&
    state.initialized === false &&
    !Object.hasOwn(state, 'rushDestinationId')
  ) {
    state = { ...state, rushDestinationId: null }
  }

  if (!isValidState(state)) {
    throw new Error('The simulation service returned invalid state.')
  }

  return state
}

export async function getSimulationState(signal) {
  return validateStateResponse(
    requestJson(`${apiBaseUrl}/state`, { signal }),
  )
}

export async function updateSimulation(action, destinationId) {
  if (!actions.includes(action)) {
    throw new TypeError('Choose a supported simulation action.')
  }

  const body = { action }

  if (action === 'rush') {
    if (!destinationIds.has(destinationId)) {
      throw new TypeError('Choose a destination before starting Rush.')
    }

    body.destinationId = destinationId
  } else if (destinationId !== undefined) {
    throw new TypeError('This simulation action does not use a destination.')
  }

  return validateStateResponse(
    requestJson(`${apiBaseUrl}/simulation`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
}
