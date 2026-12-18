import assert from 'node:assert/strict'
import test from 'node:test'
import { GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb'
import { weatherSettings } from '../src/config/weather.js'
import { normalizeWeatherSnapshot } from '../src/engine/weather.js'
import { getRecommendations } from '../src/engine/recommendations.js'
import { createHandler } from './handler.mjs'

const fixedDate = new Date('2026-12-18T00:00:00.000Z')

function makeHandler(send = async () => ({}), options = {}) {
  return createHandler({
    send: (command) => {
      if (
        command instanceof GetCommand &&
        command.input.Key.placeId === weatherSettings.snapshotPlaceId
      ) {
        return Promise.resolve({})
      }

      return send(command)
    },
    tableName: 'CheckIns',
    now: () => new Date(fixedDate),
    makeId: () => 'test-id',
    ...options,
  })
}

function makeWeatherSnapshot() {
  return normalizeWeatherSnapshot(
    {
      current: {
        time: '2026-12-18T00:00',
        temperature_2m: 12,
        weather_code: 3,
        relative_humidity_2m: 58,
        wind_speed_10m: 7,
      },
      hourly: {
        time: ['2026-12-18T00:00'],
        precipitation_probability: [0],
        precipitation: [0],
        weather_code: [3],
      },
    },
    fixedDate.toISOString(),
  )
}

function makeEvent({ method = 'POST', path = '/checkins', ...values } = {}) {
  return {
    requestContext: {
      http: { method },
      requestId: 'test-request-id',
    },
    rawPath: path,
    ...values,
  }
}

test('scheduled weather event writes the validated Open-Meteo snapshot', async () => {
  let writtenItem
  const snapshot = makeWeatherSnapshot()
  const handle = makeHandler(async (command) => {
    if (command instanceof PutCommand) {
      writtenItem = command.input.Item
    }

    return {}
  }, {
    fetchWeather: async () => snapshot,
  })

  const result = await handle({
    source: weatherSettings.schedulerEventSource,
    id: 'weather-test-event',
  })

  assert.deepEqual(result, {
    status: 'success',
    syncedAt: fixedDate.toISOString(),
    provider: 'Open-Meteo',
  })
  assert.equal(writtenItem.placeId, weatherSettings.snapshotPlaceId)
  assert.equal(writtenItem.reportKey, weatherSettings.snapshotReportKey)
  assert.equal(writtenItem.current.temperatureC, 12)
})

test('scheduled weather failure is logged and rethrown for scheduler retry', async () => {
  let writes = 0
  const handle = makeHandler(async (command) => {
    if (command instanceof PutCommand) {
      writes += 1
    }

    return {}
  }, {
    fetchWeather: async () => {
      throw new Error('Open-Meteo is unavailable.')
    },
  })
  const previousError = console.error
  console.error = () => {}

  try {
    await assert.rejects(
      handle({
        source: weatherSettings.schedulerEventSource,
        id: 'weather-failed-event',
      }),
      /Open-Meteo is unavailable/,
    )
  } finally {
    console.error = previousError
  }

  assert.equal(writes, 0)
})

test('returns an uninitialized simulation state without inventing a clock', async () => {
  let command
  const handle = makeHandler(async (request) => {
    command = request
    return {}
  })

  const response = await handle(makeEvent({ method: 'GET', path: '/state' }))
  const body = JSON.parse(response.body)

  assert.equal(response.statusCode, 200)
  assert.ok(command instanceof GetCommand)
  assert.equal(command.input.TableName, 'CheckIns')
  assert.deepEqual(command.input.Key, {
    placeId: '__SIM__',
    reportKey: 'STATE',
  })
  assert.equal(body.initialized, false)
  assert.equal(body.virtualTime, null)
  assert.equal(body.activeScenario, null)
  assert.equal(body.rushDestinationId, null)
  assert.equal(body.label, 'Simulated state')
})

test('includes the latest weather snapshot and freshness in simulation state', async () => {
  const weatherSnapshot = makeWeatherSnapshot()
  const handle = createHandler({
    send: async (command) => {
      if (command.input.Key.placeId === weatherSettings.snapshotPlaceId) {
        return {
          Item: {
            placeId: weatherSettings.snapshotPlaceId,
            reportKey: weatherSettings.snapshotReportKey,
            ...weatherSnapshot,
          },
        }
      }

      return {}
    },
    tableName: 'CheckIns',
    now: () => new Date(fixedDate),
  })

  const response = await handle(makeEvent({ method: 'GET', path: '/state' }))
  const body = JSON.parse(response.body)

  assert.equal(response.statusCode, 200)
  assert.equal(body.weather.provider, 'Open-Meteo')
  assert.equal(body.weather.current.temperatureC, 12)
  assert.equal(body.weather.isFresh, true)
})

test('returns the saved virtual clock and scenario from the shared table', async () => {
  const handle = makeHandler(async () => ({
    Item: {
      virtualTime: '2026-12-22T06:00:00.000Z',
      activeScenario: 'Rush',
      rushDestinationId: 'red-fort',
      updatedAt: '2026-12-22T05:55:00.000Z',
    },
  }))

  const response = await handle(makeEvent({ method: 'GET', path: '/state' }))
  const body = JSON.parse(response.body)

  assert.equal(response.statusCode, 200)
  assert.equal(body.initialized, true)
  assert.equal(body.virtualTime, '2026-12-22T06:00:00.000Z')
  assert.equal(body.activeScenario, 'Rush')
  assert.equal(body.rushDestinationId, 'red-fort')
})

test('advances the saved virtual clock by one simulated hour', async () => {
  const commands = []
  const handle = makeHandler(async (request) => {
    commands.push(request)

    if (request instanceof GetCommand) {
      return {
        Item: {
          virtualTime: '2026-12-22T06:00:00.000Z',
          activeScenario: 'Fog',
          rushDestinationId: null,
          updatedAt: '2026-12-22T05:55:00.000Z',
        },
      }
    }

    return {}
  })
  const response = await handle(
    makeEvent({
      method: 'POST',
      path: '/simulation',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'advance' }),
    }),
  )
  const body = JSON.parse(response.body)
  const write = commands.find((command) => command instanceof PutCommand)

  assert.equal(response.statusCode, 200)
  assert.equal(body.virtualTime, '2026-12-22T07:00:00.000Z')
  assert.equal(body.activeScenario, 'Fog')
  assert.equal(write.input.Item.virtualTime, '2026-12-22T07:00:00.000Z')
})

test('stores a Rush scenario only for a supported destination', async () => {
  let write
  const handle = makeHandler(async (request) => {
    if (request instanceof PutCommand) {
      write = request
    }

    return {}
  })
  const response = await handle(
    makeEvent({
      method: 'POST',
      path: '/simulation',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'rush',
        destinationId: 'red-fort',
      }),
    }),
  )
  const body = JSON.parse(response.body)

  assert.equal(response.statusCode, 200)
  assert.equal(body.activeScenario, 'Rush')
  assert.equal(body.rushDestinationId, 'red-fort')
  assert.equal(write.input.Item.placeId, '__SIM__')
  assert.equal(write.input.Item.reportKey, 'STATE')
  assert.equal(write.input.Item.virtualTime, fixedDate.toISOString())
})

test('stores Fog and resets simulation state to the current time', async () => {
  const writtenItems = []
  const handle = makeHandler(async (request) => {
    if (request instanceof PutCommand) {
      writtenItems.push(request.input.Item)
    }

    return {}
  })
  const fogResponse = await handle(
    makeEvent({
      method: 'POST',
      path: '/simulation',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'fog' }),
    }),
  )
  const resetResponse = await handle(
    makeEvent({
      method: 'POST',
      path: '/simulation',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'reset' }),
    }),
  )

  assert.equal(JSON.parse(fogResponse.body).activeScenario, 'Fog')
  assert.equal(JSON.parse(resetResponse.body).activeScenario, null)
  assert.equal(JSON.parse(resetResponse.body).rushDestinationId, null)
  assert.equal(JSON.parse(resetResponse.body).virtualTime, fixedDate.toISOString())
  assert.equal(writtenItems.length, 2)
})

test('rejects invalid simulation actions without reading or writing state', async () => {
  let sendCount = 0
  const handle = makeHandler(async () => {
    sendCount += 1
    return {}
  })
  const invalidActions = [
    { action: 'unknown' },
    { action: 'rush', destinationId: 'not-a-place' },
    { action: 'fog', extra: true },
  ]

  for (const body of invalidActions) {
    const response = await handle(
      makeEvent({
        method: 'POST',
        path: '/simulation',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    )

    assert.equal(response.statusCode, 400)
  }

  assert.equal(sendCount, 0)
})

test('returns recommendations using validated origin and hourly estimate data', async () => {
  let command
  const handle = makeHandler(async (request) => {
    command = request
    return {}
  })

  const response = await handle(
    makeEvent({
      method: 'GET',
      path: '/recommend',
      queryStringParameters: {
        originLat: '28.6139',
        originLng: '77.209',
        intent: 'historical',
        departureTime: '2026-12-22T06:00:00.000Z',
        excludeDestinationId: 'red-fort',
      },
    }),
  )
  const body = JSON.parse(response.body)

  assert.equal(response.statusCode, 200)
  assert.ok(command instanceof GetCommand)
  assert.equal(body.clockSource, 'request')
  assert.equal(body.departureTime, '2026-12-22T06:00:00.000Z')
  assert.equal(body.recommendations.length, 3)
  assert.equal(
    body.recommendations.some(
      ({ destination }) => destination.id === 'red-fort',
    ),
    false,
  )
  assert.ok(
    body.recommendations.every(
      ({ crowdScoreSource }) =>
        crowdScoreSource === 'user_provided_hourly_profile',
    ),
  )
  assert.match(body.dataNote, /not live occupancy measurements/)
})

test('uses saved simulation time for recommendations when no time is supplied', async () => {
  const handle = makeHandler(async () => ({
    Item: {
      virtualTime: '2026-12-22T06:00:00.000Z',
      activeScenario: null,
      updatedAt: '2026-12-22T05:55:00.000Z',
    },
  }))

  const response = await handle(
    makeEvent({
      method: 'GET',
      path: '/recommend',
      queryStringParameters: {
        originLat: '28.6139',
        originLng: '77.209',
      },
    }),
  )
  const body = JSON.parse(response.body)

  assert.equal(response.statusCode, 200)
  assert.equal(body.clockSource, 'simulation')
  assert.equal(body.departureTime, '2026-12-22T06:00:00.000Z')
})

test('applies Rush spillover to the current top alternative and reranks', async () => {
  const departureTime = new Date('2026-12-22T06:00:00.000Z')
  const origin = { lat: 28.6139, lng: 77.209 }
  const baselineRecommendations = getRecommendations({
    departureTime,
    origin,
    excludeDestinationId: 'red-fort',
  })
  const handle = makeHandler(async () => ({
    Item: {
      virtualTime: fixedDate.toISOString(),
      activeScenario: 'Rush',
      rushDestinationId: 'red-fort',
      updatedAt: fixedDate.toISOString(),
    },
  }))

  const response = await handle(
    makeEvent({
      method: 'GET',
      path: '/recommend',
      queryStringParameters: {
        originLat: '28.6139',
        originLng: '77.209',
        departureTime: '2026-12-22T06:00:00.000Z',
        excludeDestinationId: 'red-fort',
      },
    }),
  )
  const body = JSON.parse(response.body)

  assert.equal(response.statusCode, 200)
  assert.match(
    body.dataNote,
    /Rush spillover adds 15 crowd points to .+; alternatives were re-ranked\./,
  )
  assert.notEqual(
    body.recommendations[0].destination.id,
    baselineRecommendations[0].destination.id,
  )
  assert.deepEqual(
    body.recommendations.map(({ rank }) => rank),
    [1, 2, 3],
  )
})

test('filters outdoor recommendations using forecast rain at estimated arrival', async () => {
  const weatherSnapshot = normalizeWeatherSnapshot(
    {
      current: {
        time: '2026-12-18T00:00',
        temperature_2m: 12,
        weather_code: 61,
        relative_humidity_2m: 85,
        wind_speed_10m: 7,
      },
      hourly: {
        time: ['2026-12-18T00:00'],
        precipitation_probability: [70],
        precipitation: [0.5],
        weather_code: [61],
      },
    },
    fixedDate.toISOString(),
  )
  const handle = createHandler({
    send: async (command) => {
      if (command.input.Key.placeId === weatherSettings.snapshotPlaceId) {
        return {
          Item: {
            placeId: weatherSettings.snapshotPlaceId,
            reportKey: weatherSettings.snapshotReportKey,
            ...weatherSnapshot,
          },
        }
      }

      return {}
    },
    tableName: 'CheckIns',
    now: () => new Date(fixedDate),
  })

  const response = await handle(
    makeEvent({
      method: 'GET',
      path: '/recommend',
      queryStringParameters: {
        originLat: '28.6562',
        originLng: '77.241',
        excludeDestinationId: 'red-fort',
      },
    }),
  )
  const body = JSON.parse(response.body)

  assert.equal(response.statusCode, 200)
  assert.ok(body.weatherExclusions.length > 0)
  assert.ok(
    body.recommendations.every(
      ({ destination }) => destination.weatherSensitive !== true,
    ),
  )
  assert.match(body.dataNote, /places with rain forecast were excluded/i)
})

test('rejects invalid recommendation query parameters before reading state', async () => {
  let sendCount = 0
  const handle = makeHandler(async () => {
    sendCount += 1
    return {}
  })
  const invalidCases = [
    { originLat: '91', originLng: '77' },
    { originLat: '', originLng: '77' },
    { originLat: '28', originLng: '77', intent: 'unverified' },
    { originLat: '28', originLng: '77', extra: 'field' },
    { originLat: '28', originLng: '77', excludeDestinationId: 'unknown' },
    { originLat: '28', originLng: '77', departureTime: 'not-a-date' },
    { originLat: '28', originLng: '77', departureTime: '2026-12-22' },
  ]

  for (const queryStringParameters of invalidCases) {
    const response = await handle(
      makeEvent({
        method: 'GET',
        path: '/recommend',
        queryStringParameters,
      }),
    )

    assert.equal(response.statusCode, 400)
  }

  assert.equal(sendCount, 0)
})

test('returns explicit server errors when simulation state cannot be read', async () => {
  const previousError = console.error
  console.error = () => {}

  try {
    const handle = makeHandler(async () => {
      throw new Error('private database detail')
    })
    const response = await handle(makeEvent({ method: 'GET', path: '/state' }))

    assert.equal(response.statusCode, 500)
    assert.equal(response.body.includes('private database detail'), false)
  } finally {
    console.error = previousError
  }
})

test('stores a valid check-in with a bounded expiry and no user identity', async () => {
  let command
  const handle = makeHandler(async (request) => {
    command = request
    return {}
  })

  const response = await handle(
    makeEvent({
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        placeId: 'red-fort',
        crowdLevel: 'Orange',
      }),
    }),
  )
  const body = JSON.parse(response.body)

  assert.equal(response.statusCode, 201)
  assert.equal(body.placeId, 'red-fort')
  assert.equal(body.crowdLevel, 'Orange')
  assert.equal(command.input.TableName, 'CheckIns')
  assert.equal(command.input.Item.placeId, 'red-fort')
  assert.equal(command.input.Item.crowdLevel, 'Orange')
  assert.equal(command.input.Item.reportKey, `${fixedDate.toISOString()}#test-id`)
  assert.equal(command.input.Item.expiresAt, 1797638400)
  assert.equal('userId' in command.input.Item, false)
  assert.equal('location' in command.input.Item, false)
})

test('rejects unknown places, invalid levels, extra fields, and oversized bodies', async () => {
  const handle = makeHandler()
  const headers = { 'content-type': 'application/json' }

  const unknownPlace = await handle(
    makeEvent({
      headers,
      body: JSON.stringify({ placeId: 'unknown', crowdLevel: 'Green' }),
    }),
  )
  const badLevel = await handle(
    makeEvent({
      headers,
      body: JSON.stringify({ placeId: 'red-fort', crowdLevel: 'Packed' }),
    }),
  )
  const extraField = await handle(
    makeEvent({
      headers,
      body: JSON.stringify({
        placeId: 'red-fort',
        crowdLevel: 'Green',
        userId: 'visitor',
      }),
    }),
  )
  const tooLarge = await handle(
    makeEvent({
      headers,
      body: ' '.repeat(1025),
    }),
  )

  assert.equal(unknownPlace.statusCode, 400)
  assert.equal(badLevel.statusCode, 400)
  assert.equal(extraField.statusCode, 400)
  assert.equal(tooLarge.statusCode, 400)
})

test('rejects invalid JSON and missing JSON content type', async () => {
  const handle = makeHandler()
  const malformedJson = await handle(
    makeEvent({
      headers: { 'content-type': 'application/json' },
      body: '{',
    }),
  )
  const missingType = await handle(
    makeEvent({
      headers: {},
      body: JSON.stringify({ placeId: 'red-fort', crowdLevel: 'Green' }),
    }),
  )

  assert.equal(malformedJson.statusCode, 400)
  assert.equal(missingType.statusCode, 400)
})

test('rejects non-text request bodies and unexpected summary filters', async () => {
  const handle = makeHandler()
  const nonTextBody = await handle(
    makeEvent({
      headers: { 'content-type': 'application/json' },
      body: { placeId: 'red-fort', crowdLevel: 'Green' },
    }),
  )
  const extraFilter = await handle(
    makeEvent({
      method: 'GET',
      queryStringParameters: { placeId: 'red-fort', limit: '1000' },
    }),
  )

  assert.equal(nonTextBody.statusCode, 400)
  assert.equal(extraFilter.statusCode, 400)
})

test('queries only recent reports and returns an insufficient signal when sparse', async () => {
  let command
  const handle = makeHandler(async (request) => {
    command = request
    return {
      Items: [
        {
          crowdLevel: 'Yellow',
          reportedAt: '2026-12-17T23:30:00.000Z',
        },
      ],
    }
  })

  const response = await handle(
    makeEvent({
      method: 'GET',
      queryStringParameters: { placeId: 'red-fort' },
    }),
  )
  const body = JSON.parse(response.body)

  assert.equal(response.statusCode, 200)
  assert.equal(command.input.TableName, 'CheckIns')
  assert.equal(command.input.ExpressionAttributeValues[':placeId'], 'red-fort')
  assert.equal(
    command.input.ExpressionAttributeValues[':cutoff'],
    '2026-12-17T23:00:00.000Z',
  )
  assert.equal(body.reportCount, 1)
  assert.equal(body.reportsCapped, false)
  assert.equal(body.crowdLevel, null)
  assert.equal(body.signalStatus, 'insufficient_reports')
})

test('summarizes a clear majority while flagging tied reports as mixed', async () => {
  const summaries = [
    [
      { crowdLevel: 'Orange', reportedAt: '2026-12-17T23:59:00.000Z' },
      { crowdLevel: 'Orange', reportedAt: '2026-12-17T23:58:00.000Z' },
      { crowdLevel: 'Yellow', reportedAt: '2026-12-17T23:57:00.000Z' },
    ],
    [
      { crowdLevel: 'Orange', reportedAt: '2026-12-17T23:59:00.000Z' },
      { crowdLevel: 'Yellow', reportedAt: '2026-12-17T23:58:00.000Z' },
      { crowdLevel: 'Green', reportedAt: '2026-12-17T23:57:00.000Z' },
    ],
  ]
  let responseIndex = 0
  const handle = makeHandler(async () => ({
    Items: summaries[responseIndex++],
  }))

  const majority = await handle(
    makeEvent({
      method: 'GET',
      queryStringParameters: { placeId: 'red-fort' },
    }),
  )
  const mixed = await handle(
    makeEvent({
      method: 'GET',
      queryStringParameters: { placeId: 'red-fort' },
    }),
  )

  assert.equal(JSON.parse(majority.body).crowdLevel, 'Orange')
  assert.equal(JSON.parse(majority.body).signalStatus, 'reported')
  assert.equal(JSON.parse(mixed.body).crowdLevel, null)
  assert.equal(JSON.parse(mixed.body).signalStatus, 'mixed_reports')
})

test('labels a capped report sample instead of implying a complete count', async () => {
  const handle = makeHandler(async () => ({
    Items: [
      { crowdLevel: 'Orange', reportedAt: '2026-12-17T23:59:00.000Z' },
      { crowdLevel: 'Orange', reportedAt: '2026-12-17T23:58:00.000Z' },
      { crowdLevel: 'Yellow', reportedAt: '2026-12-17T23:57:00.000Z' },
    ],
    LastEvaluatedKey: { placeId: 'red-fort', reportKey: 'next-page' },
  }))

  const response = await handle(
    makeEvent({
      method: 'GET',
      queryStringParameters: { placeId: 'red-fort' },
    }),
  )
  const body = JSON.parse(response.body)

  assert.equal(body.reportsCapped, true)
  assert.equal(body.signalStatus, 'sampled')
  assert.equal(body.crowdLevel, 'Orange')
})

test('returns a generic server error when DynamoDB fails', async () => {
  const previousError = console.error
  console.error = () => {}

  try {
    const handle = makeHandler(async () => {
      throw new Error('private database detail')
    })
    const response = await handle(
      makeEvent({
        method: 'GET',
        queryStringParameters: { placeId: 'red-fort' },
      }),
    )

    assert.equal(response.statusCode, 500)
    assert.equal(response.body.includes('private database detail'), false)
  } finally {
    console.error = previousError
  }
})
