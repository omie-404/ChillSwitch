import { randomUUID } from 'node:crypto'
import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  intentCategories,
} from '../src/config/weights.js'
import { simulationSettings } from '../src/config/simulation.js'
import { weatherSettings } from '../src/config/weather.js'
import { destinations } from '../src/data/destinations.js'
import {
  GetCommand,
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb'
import { getRecommendationAnalysis } from '../src/engine/recommendations.js'
import {
  isWeatherSnapshotFresh,
  validateWeatherSnapshot,
} from '../src/engine/weather.js'
import { createWeatherFetcher } from './weather.mjs'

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
const simulationStateKey = {
  placeId: '__SIM__',
  reportKey: 'STATE',
}
const allowedRecommendationParameters = new Set([
  'originLat',
  'originLng',
  'intent',
  'departureTime',
  'excludeDestinationId',
])
const isoDateTimePattern =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/i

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

function getStoredWeatherSnapshot(item) {
  if (!item) {
    return null
  }

  const snapshot = { ...item }
  delete snapshot.placeId
  delete snapshot.reportKey
  return validateWeatherSnapshot(snapshot)
}

function getWeatherSummary(snapshot, currentTime) {
  if (!snapshot) {
    return null
  }

  return {
    provider: snapshot.provider,
    location: snapshot.location,
    syncedAt: snapshot.syncedAt,
    current: snapshot.current,
    isFresh: isWeatherSnapshotFresh(snapshot, currentTime),
  }
}

function getSimulationState(item) {
  if (!item) {
    return {
      initialized: false,
      virtualTime: null,
      activeScenario: null,
      rushDestinationId: null,
      updatedAt: null,
    }
  }

  if (
    typeof item.virtualTime !== 'string' ||
    !Number.isFinite(new Date(item.virtualTime).getTime()) ||
    (item.activeScenario !== undefined &&
      item.activeScenario !== null &&
      !['Rush', 'Fog'].includes(item.activeScenario)) ||
    typeof item.updatedAt !== 'string'
  ) {
    throw new TypeError('The stored simulation state is invalid.')
  }

  const activeScenario = item.activeScenario ?? null
  const rushDestinationId = item.rushDestinationId ?? null

  if (
    (activeScenario === 'Rush' && !validatePlaceId(rushDestinationId)) ||
    (activeScenario !== 'Rush' && rushDestinationId !== null)
  ) {
    throw new TypeError('The stored simulation scenario is invalid.')
  }

  return {
    initialized: true,
    virtualTime: new Date(item.virtualTime).toISOString(),
    activeScenario,
    rushDestinationId,
    updatedAt: item.updatedAt,
  }
}

function parseRecommendationParameters(queryParameters) {
  const parameters = queryParameters ?? {}

  if (!parameters || typeof parameters !== 'object' || Array.isArray(parameters)) {
    return { error: 'Recommendation parameters are invalid.' }
  }

  if (
    Object.keys(parameters).some(
      (key) => !allowedRecommendationParameters.has(key),
    )
  ) {
    return {
      error:
        'Use only originLat, originLng, intent, departureTime, and excludeDestinationId.',
    }
  }

  const originLat =
    typeof parameters.originLat === 'string' &&
    parameters.originLat.trim() !== ''
      ? Number(parameters.originLat)
      : Number.NaN
  const originLng =
    typeof parameters.originLng === 'string' &&
    parameters.originLng.trim() !== ''
      ? Number(parameters.originLng)
      : Number.NaN

  if (
    parameters.originLat === undefined ||
    parameters.originLng === undefined ||
    !Number.isFinite(originLat) ||
    !Number.isFinite(originLng) ||
    Math.abs(originLat) > 90 ||
    Math.abs(originLng) > 180
  ) {
    return {
      error: 'Provide valid originLat and originLng coordinates.',
    }
  }

  if (
    parameters.departureTime !== undefined &&
    (typeof parameters.departureTime !== 'string' ||
      !isoDateTimePattern.test(parameters.departureTime) ||
      !Number.isFinite(new Date(parameters.departureTime).getTime()))
  ) {
    return { error: 'departureTime must be a valid ISO date-time.' }
  }

  if (
    parameters.intent !== undefined &&
    !Object.hasOwn(intentCategories, parameters.intent)
  ) {
    return {
      error: 'intent must be peaceful, historical, shopping, or evening.',
    }
  }

  if (
    parameters.excludeDestinationId !== undefined &&
    !validatePlaceId(parameters.excludeDestinationId)
  ) {
    return {
      error: 'excludeDestinationId must match a supported destination.',
    }
  }

  return {
    data: {
      origin: { lat: originLat, lng: originLng },
      intent: parameters.intent ?? null,
      departureTime: parameters.departureTime
        ? new Date(parameters.departureTime)
        : null,
      excludeDestinationId: parameters.excludeDestinationId ?? null,
    },
  }
}

function parseSimulationAction(event) {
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

  if (!['advance', 'rush', 'fog', 'reset'].includes(data.action)) {
    return { error: 'action must be advance, rush, fog, or reset.' }
  }

  const expectedFields =
    data.action === 'rush' ? ['action', 'destinationId'] : ['action']

  if (
    Object.keys(data).length !== expectedFields.length ||
    expectedFields.some((field) => !Object.hasOwn(data, field))
  ) {
    return {
      error:
        data.action === 'rush'
          ? 'Rush requires only action and destinationId.'
          : 'This action accepts only the action field.',
    }
  }

  if (data.action === 'rush' && !validatePlaceId(data.destinationId)) {
    return { error: 'destinationId must match a supported destination.' }
  }

  return { data }
}

function getSimulationAdjustments(state) {
  if (state.activeScenario === 'Rush') {
    return {
      crowdAdjustments: {
        [state.rushDestinationId]: simulationSettings.rushCrowdIncrease,
      },
    }
  }

  if (state.activeScenario === 'Fog') {
    return {
      suitabilityAdjustments: Object.fromEntries(
        destinations
          .filter((destination) => destination.type === 'Park')
          .map((destination) => [
            destination.id,
            simulationSettings.fogParkSuitabilityPenalty,
          ]),
      ),
    }
  }

  return {}
}

function getRecommendationsForSimulation(
  data,
  departureTime,
  state,
  weatherForecast,
) {
  const simulationAdjustments = getSimulationAdjustments(state)
  const recommendationInput = {
    departureTime,
    origin: data.origin,
    intent: data.intent,
    excludeDestinationId: data.excludeDestinationId,
    weatherForecast,
    ...simulationAdjustments,
  }
  const analysis = getRecommendationAnalysis(recommendationInput)
  const rushTargetIsExcluded =
    state.activeScenario === 'Rush' &&
    state.rushDestinationId === data.excludeDestinationId

  if (!rushTargetIsExcluded || analysis.recommendations.length === 0) {
    return {
      ...analysis,
      simulationNote: null,
    }
  }

  const topAlternative = analysis.recommendations[0]
  const crowdAdjustments = {
    ...simulationAdjustments.crowdAdjustments,
    [topAlternative.destination.id]: simulationSettings.rushSpilloverIncrease,
  }

  return {
    ...getRecommendationAnalysis({
      ...recommendationInput,
      crowdAdjustments,
    }),
    simulationNote: `Rush spillover adds ${simulationSettings.rushSpilloverIncrease} crowd points to ${topAlternative.destination.name}; alternatives were re-ranked.`,
  }
}

export function createHandler({
  send,
  tableName,
  fetchWeather = createWeatherFetcher(),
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

    if (event.source === weatherSettings.schedulerEventSource) {
      try {
        const snapshot = validateWeatherSnapshot(await fetchWeather())
        await send(
          new PutCommand({
            TableName: tableName,
            Item: {
              placeId: weatherSettings.snapshotPlaceId,
              reportKey: weatherSettings.snapshotReportKey,
              ...snapshot,
            },
          }),
        )

        return {
          status: 'success',
          syncedAt: snapshot.syncedAt,
          provider: snapshot.provider,
        }
      } catch (requestError) {
        console.error('Could not sync weather forecast', {
          errorName: requestError.name,
          eventId: event.id,
        })

        throw requestError
      }
    }

    const method = event.requestContext?.http?.method ?? ''
    const path = event.rawPath ?? ''

    if (method === 'GET' && path === '/state') {
      try {
        const [simulationResult, weatherResult] = await Promise.all([
          send(
            new GetCommand({
              TableName: tableName,
              Key: simulationStateKey,
            }),
          ),
          send(
            new GetCommand({
              TableName: tableName,
              Key: {
                placeId: weatherSettings.snapshotPlaceId,
                reportKey: weatherSettings.snapshotReportKey,
              },
            }),
          ),
        ])
        const state = getSimulationState(simulationResult.Item)
        const weatherSnapshot = getStoredWeatherSnapshot(weatherResult.Item)

        return jsonResponse(200, {
          ...state,
          weather: getWeatherSummary(weatherSnapshot, now()),
          label: 'Simulated state',
          note: state.initialized
            ? 'The virtual clock and scenario are stored in DynamoDB.'
            : 'No simulation state is stored yet.',
        })
      } catch (requestError) {
        console.error('Could not load simulation state', {
          errorName: requestError.name,
          requestId: event.requestContext?.requestId,
        })

        return jsonResponse(500, {
          error: 'Simulation state is temporarily unavailable.',
        })
      }
    }

    if (method === 'GET' && path === '/recommend') {
      const { data, error } = parseRecommendationParameters(
        event.queryStringParameters,
      )

      if (error) {
        return jsonResponse(400, { error })
      }

      try {
        const [simulationResult, weatherResult] = await Promise.all([
          send(
            new GetCommand({
              TableName: tableName,
              Key: simulationStateKey,
            }),
          ),
          send(
            new GetCommand({
              TableName: tableName,
              Key: {
                placeId: weatherSettings.snapshotPlaceId,
                reportKey: weatherSettings.snapshotReportKey,
              },
            }),
          ),
        ])
        const state = getSimulationState(simulationResult.Item)
        const storedWeatherSnapshot = getStoredWeatherSnapshot(
          weatherResult.Item,
        )
        const weatherSnapshot =
          storedWeatherSnapshot &&
          isWeatherSnapshotFresh(storedWeatherSnapshot, now())
            ? storedWeatherSnapshot
            : null
        const departureTime =
          data.departureTime ??
          (state.virtualTime ? new Date(state.virtualTime) : now())
        const recommendationResult = getRecommendationsForSimulation(
          data,
          departureTime,
          state,
          weatherSnapshot,
        )
        let weatherNote =
          'No fresh weather forecast is available; outdoor places were not filtered by weather.'

        if (
          weatherSnapshot &&
          recommendationResult.weatherEtaForecastCount === 0
        ) {
          weatherNote =
            'The fresh weather snapshot does not cover the estimated arrival hours; outdoor places were not filtered by weather.'
        } else if (weatherSnapshot) {
          weatherNote =
            'Open-Meteo rain forecasts were checked for covered outdoor arrival hours; places with rain forecast were excluded.'
        }

        return jsonResponse(200, {
          recommendations: recommendationResult.recommendations,
          weatherExclusions: recommendationResult.weatherExclusions,
          weatherEtaForecastCount:
            recommendationResult.weatherEtaForecastCount,
          weatherForecastSyncedAt:
            recommendationResult.weatherForecastSyncedAt,
          generatedAt: now().toISOString(),
          departureTime: departureTime.toISOString(),
          clockSource: data.departureTime
            ? 'request'
            : state.initialized
              ? 'simulation'
              : 'wall_clock',
          dataNote: [
            'Crowd values use user-provided hourly estimates for the expected arrival hour; they are not live occupancy measurements.',
            recommendationResult.simulationNote,
            weatherNote,
          ]
            .filter(Boolean)
            .join(' '),
        })
      } catch (requestError) {
        console.error('Could not create recommendations', {
          errorName: requestError.name,
          requestId: event.requestContext?.requestId,
        })

        return jsonResponse(500, {
          error: 'Recommendations are temporarily unavailable.',
        })
      }
    }

    if (method === 'POST' && path === '/simulation') {
      const { data, error } = parseSimulationAction(event)

      if (error) {
        return jsonResponse(400, { error })
      }

      try {
        const result = await send(
          new GetCommand({
            TableName: tableName,
            Key: simulationStateKey,
          }),
        )
        const previousState = getSimulationState(result.Item)
        const currentTime = now()
        const baseTime = previousState.initialized
          ? new Date(previousState.virtualTime)
          : currentTime
        let nextState = {
          virtualTime: baseTime.toISOString(),
          activeScenario: previousState.activeScenario,
          rushDestinationId: previousState.rushDestinationId,
        }

        if (data.action === 'advance') {
          nextState.virtualTime = new Date(
            baseTime.getTime() +
              simulationSettings.clockAdvanceMinutes * 60_000,
          ).toISOString()
        }

        if (data.action === 'rush') {
          nextState.activeScenario = 'Rush'
          nextState.rushDestinationId = data.destinationId
        }

        if (data.action === 'fog') {
          nextState.activeScenario = 'Fog'
          nextState.rushDestinationId = null
        }

        if (data.action === 'reset') {
          nextState = {
            virtualTime: currentTime.toISOString(),
            activeScenario: null,
            rushDestinationId: null,
          }
        }

        const updatedState = {
          ...simulationStateKey,
          ...nextState,
          updatedAt: currentTime.toISOString(),
        }

        await send(
          new PutCommand({
            TableName: tableName,
            Item: updatedState,
          }),
        )

        return jsonResponse(200, {
          ...getSimulationState(updatedState),
          label: 'Simulated state',
          note: 'Scenario effects are simulated for this demonstration.',
        })
      } catch (requestError) {
        console.error('Could not update simulation state', {
          errorName: requestError.name,
          requestId: event.requestContext?.requestId,
        })

        return jsonResponse(500, {
          error: 'Simulation controls are temporarily unavailable.',
        })
      }
    }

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
