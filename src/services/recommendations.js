import { destinations } from '../data/destinations.js'

const apiBaseUrl =
  'https://3njt0g1045.execute-api.ap-south-1.amazonaws.com'
const validIntents = ['peaceful', 'historical', 'shopping', 'evening']
const validStatuses = ['go_now', 'go_later', 'hours_unverified']
const hiddenRecommendationReasons = [
  'Daylight requirement not verified.',
  'Hours not verified; open status is unknown.',
]
const destinationsById = new Map(
  destinations.map((destination) => [destination.id, destination]),
)

function isValidRecommendation(recommendation) {
  return (
    recommendation &&
    typeof recommendation === 'object' &&
    destinationsById.has(recommendation.destination?.id) &&
    Number.isInteger(recommendation.rank) &&
    recommendation.rank > 0 &&
    recommendation.rank <= 3 &&
    Number.isFinite(recommendation.score) &&
    recommendation.score >= 0 &&
    recommendation.score <= 100 &&
    Number.isFinite(recommendation.crowdScore) &&
    recommendation.crowdScore >= 0 &&
    recommendation.crowdScore <= 100 &&
    Number.isFinite(recommendation.travelMinutes) &&
    recommendation.travelMinutes >= 0 &&
    typeof recommendation.arrivalTime === 'string' &&
    Number.isFinite(Date.parse(recommendation.arrivalTime)) &&
    validStatuses.includes(recommendation.status) &&
    Array.isArray(recommendation.reasons) &&
    recommendation.reasons.every((reason) => typeof reason === 'string')
  )
}

function getErrorMessage(data) {
  return typeof data?.error === 'string'
    ? data.error
    : 'The recommendation service could not complete the request.'
}

export async function getRecommendations({
  origin,
  intent = '',
  excludeDestinationId = '',
  signal,
} = {}) {
  if (
    !origin ||
    !Number.isFinite(origin.lat) ||
    !Number.isFinite(origin.lng) ||
    Math.abs(origin.lat) > 90 ||
    Math.abs(origin.lng) > 180
  ) {
    throw new TypeError('Choose a valid starting point before requesting recommendations.')
  }

  if (intent && !validIntents.includes(intent)) {
    throw new TypeError('Choose one of the available travel interests.')
  }

  const url = new URL(`${apiBaseUrl}/recommend`)
  url.searchParams.set('originLat', String(origin.lat))
  url.searchParams.set('originLng', String(origin.lng))

  if (intent) {
    url.searchParams.set('intent', intent)
  }

  if (excludeDestinationId) {
    url.searchParams.set('excludeDestinationId', excludeDestinationId)
  }

  const response = await fetch(url, { signal })
  let data

  try {
    data = await response.json()
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('The recommendation service returned an invalid response.')
    }

    throw error
  }

  if (!response.ok) {
    throw new Error(getErrorMessage(data))
  }

  if (
    !Array.isArray(data?.recommendations) ||
    data.recommendations.length > 3 ||
    !data.recommendations.every(isValidRecommendation) ||
    (data.weatherExclusions !== undefined &&
      (!Array.isArray(data.weatherExclusions) ||
        data.weatherExclusions.length > destinations.length ||
        !data.weatherExclusions.every(
          (exclusion) =>
            exclusion &&
            destinationsById.has(exclusion.destinationId) &&
            typeof exclusion.name === 'string' &&
            typeof exclusion.arrivalTime === 'string' &&
            Number.isFinite(Date.parse(exclusion.arrivalTime)) &&
            Number.isFinite(exclusion.precipitationProbability) &&
            exclusion.precipitationProbability >= 0 &&
            exclusion.precipitationProbability <= 100 &&
            Number.isInteger(exclusion.weatherCode),
        ))) ||
    (data.weatherForecastSyncedAt !== undefined &&
      data.weatherForecastSyncedAt !== null &&
      (typeof data.weatherForecastSyncedAt !== 'string' ||
        !Number.isFinite(Date.parse(data.weatherForecastSyncedAt)))) ||
    (data.weatherEtaForecastCount !== undefined &&
      (!Number.isInteger(data.weatherEtaForecastCount) ||
        data.weatherEtaForecastCount < 0 ||
        data.weatherEtaForecastCount > destinations.length)) ||
    typeof data.generatedAt !== 'string' ||
    !Number.isFinite(Date.parse(data.generatedAt)) ||
    typeof data.departureTime !== 'string' ||
    !Number.isFinite(Date.parse(data.departureTime)) ||
    !['request', 'simulation', 'wall_clock'].includes(data.clockSource) ||
    typeof data.dataNote !== 'string'
  ) {
    throw new Error('The recommendation service returned invalid recommendations.')
  }

  return {
    ...data,
    weatherExclusions: data.weatherExclusions ?? [],
    weatherEtaForecastCount: data.weatherEtaForecastCount ?? 0,
    weatherForecastSyncedAt: data.weatherForecastSyncedAt ?? null,
    recommendations: data.recommendations.map((recommendation) => ({
      ...recommendation,
      destination: destinationsById.get(recommendation.destination.id),
      reasons: recommendation.reasons.filter(
        (reason) => !hiddenRecommendationReasons.includes(reason),
      ),
    })),
  }
}
