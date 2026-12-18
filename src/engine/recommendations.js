import {
  recommendationSettings,
  recommendationWeights,
  intentCategories,
} from '../config/weights.js'
import { destinations as destinationData } from '../data/destinations.js'
import {
  getDelhiHour,
  getHourlyCrowdScore,
} from '../data/hourlyCrowdProfiles.js'
import {
  getWeatherForecastAtEta,
  isRainForecast,
  validateWeatherSnapshot,
} from './weather.js'
import { evaluateSuitability, getArrivalTime } from './suitability.js'
import { estimateDrivingMinutes } from '../utils/destinationMetrics.js'

function validateCrowdScore(score, destinationName) {
  if (!Number.isFinite(score) || score < 0 || score > 100) {
    throw new RangeError(
      `Crowd score for ${destinationName} must be between 0 and 100.`,
    )
  }
}

function getTravelMinutes(destination, origin, travelMinutesByDestination) {
  const hasSuppliedMinutes = Object.hasOwn(
    travelMinutesByDestination,
    destination.id,
  )

  if (hasSuppliedMinutes) {
    const suppliedMinutes = travelMinutesByDestination[destination.id]

    if (!Number.isFinite(suppliedMinutes) || suppliedMinutes < 0) {
      throw new RangeError(
        `Travel time for ${destination.name} must be non-negative.`,
      )
    }

    return {
      minutes: suppliedMinutes,
      source: 'provided_route_estimate',
    }
  }

  if (!origin) {
    throw new TypeError(
      `Provide an origin or travel-time estimate for ${destination.name}.`,
    )
  }

  return {
    minutes: estimateDrivingMinutes(origin, destination),
    source: 'distance_based_estimate',
  }
}

function getCandidateStatus(suitability) {
  if (suitability.availability === 'not_open_yet') {
    return 'go_later'
  }

  if (suitability.canVisitNow) {
    return 'go_now'
  }

  return 'hours_unverified'
}

function getTravelReason(travel) {
  if (!Number.isFinite(travel.minutes)) {
    return null
  }

  if (travel.source === 'distance_based_estimate') {
    return `Roughly ${travel.minutes} min away by distance-based estimate.`
  }

  return `About ${travel.minutes} min away by provided route estimate.`
}

function getReasons(candidate) {
  const reasons = []

  if (candidate.status === 'go_later') {
    reasons.push('Opens after your estimated arrival; consider going later.')
  }

  if (candidate.crowdScore < recommendationSettings.lowCrowdThreshold) {
    reasons.push(
      `Low estimated crowd on arrival (${candidate.crowdScore}/100).`,
    )
  } else {
    reasons.push(
      `Estimated crowd on arrival: ${candidate.crowdScore}/100.`,
    )
  }

  const travelReason = getTravelReason(candidate.travel)

  if (travelReason) {
    reasons.push(travelReason)
  }

  if (candidate.crowdAdjustment > 0) {
    reasons.push(
      `Rush simulation adds ${candidate.crowdAdjustment} crowd points at this place.`,
    )
  }

  if (candidate.status === 'hours_unverified') {
    reasons.push('Hours not verified; open status is unknown.')
  }

  reasons.push(...candidate.suitability.reasons)

  if (candidate.suitabilityAdjustment > 0) {
    reasons.push(
      `Fog simulation lowers park suitability by ${candidate.suitabilityAdjustment} points.`,
    )
  }

  return reasons
}

function validateAdjustments(adjustments, name) {
  if (
    !adjustments ||
    typeof adjustments !== 'object' ||
    Array.isArray(adjustments)
  ) {
    throw new TypeError(`${name} must be provided as an object.`)
  }

  for (const [destinationId, value] of Object.entries(adjustments)) {
    if (
      !destinationData.some((destination) => destination.id === destinationId) ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > 100
    ) {
      throw new RangeError(`${name} contains an invalid destination adjustment.`)
    }
  }
}

function compareCandidates(left, right) {
  if (left.score !== right.score) {
    return right.score - left.score
  }

  if (left.crowdScore !== right.crowdScore) {
    return left.crowdScore - right.crowdScore
  }

  if (left.travel.minutes !== right.travel.minutes) {
    return left.travel.minutes - right.travel.minutes
  }

  return left.destination.name.localeCompare(right.destination.name)
}

export function getRecommendationAnalysis({
  destinations = destinationData,
  departureTime,
  origin = null,
  travelMinutesByDestination = {},
  crowdScores = {},
  crowdAdjustments = {},
  suitabilityAdjustments = {},
  weatherForecast = null,
  intent = null,
  excludeDestinationId = null,
} = {}) {
  if (!(departureTime instanceof Date) || !Number.isFinite(departureTime.getTime())) {
    throw new TypeError('Provide a valid departure time.')
  }

  if (!Array.isArray(destinations)) {
    throw new TypeError('Destinations must be provided as an array.')
  }

  if (
    !travelMinutesByDestination ||
    typeof travelMinutesByDestination !== 'object' ||
    Array.isArray(travelMinutesByDestination)
  ) {
    throw new TypeError('Travel-time estimates must be provided as an object.')
  }

  if (!crowdScores || typeof crowdScores !== 'object' || Array.isArray(crowdScores)) {
    throw new TypeError('Crowd scores must be provided as an object.')
  }

  validateAdjustments(crowdAdjustments, 'Crowd adjustments')
  validateAdjustments(suitabilityAdjustments, 'Suitability adjustments')

  if (weatherForecast !== null) {
    validateWeatherSnapshot(weatherForecast)
  }

  if (intent !== null && !intentCategories[intent]) {
    throw new TypeError(`Unsupported visit intent: ${intent}.`)
  }

  const candidates = []
  const weatherExclusions = []
  let weatherEtaForecastCount = 0

  for (const destination of destinations) {
    if (destination.id === excludeDestinationId) {
      continue
    }

    if (
      intent !== null &&
      !intentCategories[intent].includes(destination.type)
    ) {
      continue
    }

    const travel = getTravelMinutes(
      destination,
      origin,
      travelMinutesByDestination,
    )
    const arrivalTime = getArrivalTime(departureTime, travel.minutes)
    const arrivalWeather = getWeatherForecastAtEta(
      weatherForecast,
      arrivalTime,
    )

    if (destination.weatherSensitive === true && arrivalWeather) {
      weatherEtaForecastCount += 1
    }

    if (
      destination.weatherSensitive === true &&
      isRainForecast(arrivalWeather)
    ) {
      weatherExclusions.push({
        destinationId: destination.id,
        name: destination.name,
        arrivalTime: arrivalTime.toISOString(),
        precipitationProbability: arrivalWeather.precipitationProbability,
        weatherCode: arrivalWeather.weatherCode,
      })
      continue
    }

    const baseSuitability = evaluateSuitability(destination, {
      arrivalTime,
      intent,
    })

    if (baseSuitability.availability === 'closed') {
      continue
    }

    const arrivalHour = getDelhiHour(arrivalTime)
    const hasProvidedCrowdScore = Object.hasOwn(crowdScores, destination.id)
    const baseCrowdScore = hasProvidedCrowdScore
      ? crowdScores[destination.id]
      : getHourlyCrowdScore(destination.id, arrivalHour)
    validateCrowdScore(baseCrowdScore, destination.name)
    const crowdAdjustment = crowdAdjustments[destination.id] ?? 0
    const crowdScore = Math.min(100, baseCrowdScore + crowdAdjustment)
    const suitabilityAdjustment =
      suitabilityAdjustments[destination.id] ?? 0
    const suitability = {
      ...baseSuitability,
      score: Math.max(0, baseSuitability.score - suitabilityAdjustment),
    }

    const score = Math.round(
      (recommendationWeights.crowd * (100 - crowdScore)) +
        (recommendationWeights.suitability * suitability.score),
    )

    candidates.push({
      destination,
      arrivalTime,
      crowdScore,
      crowdAdjustment,
      crowdScoreSource:
        hasProvidedCrowdScore ? 'provided_estimate' : 'user_provided_hourly_profile',
      travel,
      suitability,
      suitabilityAdjustment,
      status: getCandidateStatus(suitability),
      score,
    })
  }

  const recommendations = candidates
    .sort(compareCandidates)
    .slice(0, recommendationSettings.resultLimit)
    .map((candidate, index) => ({
      rank: index + 1,
      destination: candidate.destination,
      score: candidate.score,
      crowdScore: candidate.crowdScore,
      crowdAdjustment: candidate.crowdAdjustment,
      crowdScoreSource: candidate.crowdScoreSource,
      travelMinutes: candidate.travel.minutes,
      travelTimeSource: candidate.travel.source,
      arrivalTime: candidate.arrivalTime,
      status: candidate.status,
      suitability: candidate.suitability,
      suitabilityAdjustment: candidate.suitabilityAdjustment,
      reasons: getReasons(candidate),
    }))

  return {
    recommendations,
    weatherExclusions,
    weatherEtaForecastCount,
    weatherForecastSyncedAt: weatherForecast?.syncedAt ?? null,
  }
}

export function getRecommendations(options) {
  return getRecommendationAnalysis(options).recommendations
}
