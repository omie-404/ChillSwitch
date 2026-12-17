import assert from 'node:assert/strict'
import test from 'node:test'
import { createHandler } from './handler.mjs'

const fixedDate = new Date('2026-12-18T00:00:00.000Z')

function makeHandler(send = async () => ({})) {
  return createHandler({
    send,
    tableName: 'CheckIns',
    now: () => new Date(fixedDate),
    makeId: () => 'test-id',
  })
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
