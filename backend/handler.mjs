import { randomUUID } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb'

const validPlaceIds = new Set([
  'red-fort',
  'qutub-minar',
  'humayuns-tomb',
  'india-gate',
  'lotus-temple',
  'akshardham',
  'jama-masjid',
  'bangla-sahib',
  'jantar-mantar',
  'raj-ghat',
  'lodhi-gardens',
  'hauz-khas',
  'chandni-chowk',
  'connaught-place',
  'dilli-haat',
  'national-museum',
  'garden-five-senses',
  'rail-museum',
])

const validCrowdLevels = ['Green', 'Yellow', 'Orange', 'Red']
const reportWindowMinutes = 60
const reportTtlSeconds = 24 * 60 * 60
const minimumReportsForSignal = 3
const maximumReportsPerResponse = 100
const maximumBodyBytes = 1024

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
    body: JSON.stringify(body),
  }
}

function getHeader(headers, name) {
  const matchingHeader = Object.entries(headers ?? {}).find(
    ([key]) => key.toLowerCase() === name,
  )

  return typeof matchingHeader?.[1] === 'string' ? matchingHeader[1] : ''
}

function parseCheckInBody(event) {
  const contentType = getHeader(event.headers, 'content-type')

  const mediaType = contentType.split(';', 1)[0].trim().toLowerCase()

  if (mediaType !== 'application/json') {
    return { error: 'Content-Type must be application/json.' }
  }

  let body = event.body ?? ''

  if (typeof body !== 'string') {
    return { error: 'The request body must be text JSON.' }
  }

  if (event.isBase64Encoded) {
    if (Buffer.byteLength(body, 'utf8') > 1372) {
      return { error: 'The request body is too large.' }
    }

    body = Buffer.from(body, 'base64').toString('utf8')
  }

  if (Buffer.byteLength(body, 'utf8') > maximumBodyBytes) {
    return { error: 'The request body is too large.' }
  }

  let data

  try {
    data = JSON.parse(body)
  } catch {
    return { error: 'The request body must be valid JSON.' }
  }

  if (!data || Array.isArray(data) || typeof data !== 'object') {
    return { error: 'The request body must be a JSON object.' }
  }

  const fieldNames = Object.keys(data)
  const hasOnlyExpectedFields =
    fieldNames.length === 2 &&
    fieldNames.includes('placeId') &&
    fieldNames.includes('crowdLevel')

  if (!hasOnlyExpectedFields) {
    return { error: 'Provide only placeId and crowdLevel.' }
  }

  if (typeof data.placeId !== 'string' || !validPlaceIds.has(data.placeId)) {
    return { error: 'placeId must match a supported destination.' }
  }

  if (
    typeof data.crowdLevel !== 'string' ||
    !validCrowdLevels.includes(data.crowdLevel)
  ) {
    return { error: 'crowdLevel must be Green, Yellow, Orange, or Red.' }
  }

  return { data }
}

function summarizeReports(placeId, items, now, reportsCapped) {
  const counts = Object.fromEntries(
    validCrowdLevels.map((level) => [level, 0]),
  )

  for (const item of items) {
    if (validCrowdLevels.includes(item.crowdLevel)) {
      counts[item.crowdLevel] += 1
    }
  }

  const reportCount = items.length
  const orderedLevels = [...validCrowdLevels].sort(
    (first, second) => counts[second] - counts[first],
  )
  const leadingLevel = orderedLevels[0]
  const hasClearMajority =
    counts[leadingLevel] > counts[orderedLevels[1]]
  let signalStatus = 'insufficient_reports'
  let crowdLevel = null

  if (reportCount >= minimumReportsForSignal) {
    if (reportsCapped) {
      signalStatus = 'sampled'
    } else {
      signalStatus = hasClearMajority ? 'reported' : 'mixed_reports'
    }

    if (hasClearMajority) {
      crowdLevel = leadingLevel
    }
  }

  const latestReport = items.reduce((latest, item) => {
    if (!latest || item.reportedAt > latest) {
      return item.reportedAt
    }

    return latest
  }, null)

  return {
    placeId,
    windowMinutes: reportWindowMinutes,
    reportCount,
    reportsCapped,
    counts,
    crowdLevel,
    signalStatus,
    latestReportAt: latestReport,
    generatedAt: now.toISOString(),
    note:
      'Crowdsourced reports, not a measured visitor count; at most 100 recent reports are summarized.',
  }
}

function validatePlaceId(placeId) {
  return typeof placeId === 'string' && validPlaceIds.has(placeId)
}

export function createHandler({
  send,
  tableName,
  now = () => new Date(),
  makeId = randomUUID,
}) {
  if (typeof send !== 'function') {
    throw new TypeError('A DynamoDB send function is required.')
  }

  if (!tableName) {
    throw new TypeError('The CheckIns table name is required.')
  }

  return async function handleRequest(event) {
    if (!event || typeof event !== 'object' || Array.isArray(event)) {
      return jsonResponse(400, { error: 'The request is invalid.' })
    }

    const method = event.requestContext?.http?.method ?? ''
    const path = event.rawPath ?? ''

    if (path !== '/checkins') {
      return jsonResponse(404, { error: 'Route not found.' })
    }

    if (method === 'POST') {
      const { data, error } = parseCheckInBody(event)

      if (error) {
        return jsonResponse(400, { error })
      }

      const currentTime = now()
      const reportedAt = currentTime.toISOString()
      const reportKey = `${reportedAt}#${makeId()}`
      const expiresAt =
        Math.floor(currentTime.getTime() / 1000) + reportTtlSeconds

      try {
        await send(
          new PutCommand({
            TableName: tableName,
            Item: {
              placeId: data.placeId,
              reportKey,
              crowdLevel: data.crowdLevel,
              reportedAt,
              expiresAt,
            },
            ConditionExpression:
              'attribute_not_exists(placeId) AND attribute_not_exists(reportKey)',
          }),
        )
      } catch (requestError) {
        console.error('Could not save visitor report', {
          errorName: requestError.name,
          requestId: event.requestContext?.requestId,
        })

        return jsonResponse(500, {
          error: 'The report could not be saved. Please try again later.',
        })
      }

      return jsonResponse(201, {
        placeId: data.placeId,
        crowdLevel: data.crowdLevel,
        reportedAt,
        note: 'Your report is crowdsourced, not a measured visitor count.',
      })
    }

    if (method === 'GET') {
      const queryParameters = event.queryStringParameters ?? {}
      const queryKeys = Object.keys(queryParameters)
      const placeId = queryParameters.placeId

      if (
        queryKeys.length !== 1 ||
        queryKeys[0] !== 'placeId' ||
        !validatePlaceId(placeId)
      ) {
        return jsonResponse(400, {
          error: 'Provide only a supported placeId query parameter.',
        })
      }

      const currentTime = now()
      const cutoff = new Date(
        currentTime.getTime() - reportWindowMinutes * 60 * 1000,
      ).toISOString()

      try {
        const result = await send(
          new QueryCommand({
            TableName: tableName,
            KeyConditionExpression:
              '#placeId = :placeId AND #reportKey >= :cutoff',
            ExpressionAttributeNames: {
              '#placeId': 'placeId',
              '#reportKey': 'reportKey',
            },
            ExpressionAttributeValues: {
              ':placeId': placeId,
              ':cutoff': cutoff,
            },
            ScanIndexForward: false,
            Limit: maximumReportsPerResponse,
            ConsistentRead: true,
          }),
        )

        return jsonResponse(
          200,
          summarizeReports(
            placeId,
            result.Items ?? [],
            currentTime,
            Boolean(result.LastEvaluatedKey),
          ),
        )
      } catch (requestError) {
        console.error('Could not load visitor reports', {
          errorName: requestError.name,
          requestId: event.requestContext?.requestId,
        })

        return jsonResponse(500, {
          error: 'Visitor reports are temporarily unavailable.',
        })
      }
    }

    const response = jsonResponse(405, { error: 'Method not allowed.' })
    response.headers.allow = 'GET, POST'
    return response
  }
}

const documentClient = DynamoDBDocumentClient.from(new DynamoDBClient({}))
let handleRequest

export async function handler(event) {
  if (!process.env.CHECKINS_TABLE) {
    console.error('CHECKINS_TABLE is not configured.')
    return jsonResponse(500, {
      error: 'The check-in service is not configured.',
    })
  }

  if (!handleRequest) {
    handleRequest = createHandler({
      send: (command) => documentClient.send(command),
      tableName: process.env.CHECKINS_TABLE,
    })
  }

  return handleRequest(event)
}
