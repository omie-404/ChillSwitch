import { getTimes } from 'suncalc'
import {
  categoryFitScores,
  intentCategories,
  suitabilityWeights,
} from '../config/weights.js'

const timezone = 'Asia/Kolkata'
const dayNames = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]
const timePattern = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i

function getArrivalParts(arrivalTime) {
  if (!(arrivalTime instanceof Date) || !Number.isFinite(arrivalTime.getTime())) {
    throw new TypeError('Provide a valid arrival time.')
  }

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(arrivalTime)
  const values = Object.fromEntries(
    parts.map(({ type, value }) => [type, value]),
  )

  return {
    day: values.weekday,
    minutes:
      Number(values.hour) * 60 +
      Number(values.minute) +
      Number(values.second) / 60,
  }
}

function parseTime(value, fieldName) {
  const match = timePattern.exec(value ?? '')

  if (!match) {
    throw new TypeError(`${fieldName} must use a time such as "10:00 AM".`)
  }

  const hour = Number(match[1])
  const minute = Number(match[2])
  const period = match[3].toUpperCase()

  if (hour < 1 || hour > 12 || minute > 59) {
    throw new RangeError(`${fieldName} is not a valid time.`)
  }

  return (hour % 12) * 60 + minute + (period === 'PM' ? 12 * 60 : 0)
}

function getDaylightStatus(destination, arrivalTime) {
  const { lat, lng } = destination

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180
  ) {
    throw new RangeError('Destination must have valid coordinates.')
  }

  const solarTimes = getTimes(arrivalTime, lat, lng, 0, 330)
  const sunset = solarTimes.sunset
  const sunrise = solarTimes.sunrise

  if (
    !(sunset instanceof Date) ||
    !Number.isFinite(sunset.getTime()) ||
    !(sunrise instanceof Date) ||
    !Number.isFinite(sunrise.getTime())
  ) {
    throw new Error('Daylight times could not be calculated for this destination.')
  }

  return {
    isOutsideDaylight: arrivalTime < sunrise || arrivalTime >= sunset,
    sunrise,
    sunset,
  }
}

function getCategoryFit(destination, intent) {
  if (intent === null) {
    return {
      score: categoryFitScores.noIntent,
      reason: 'No visit intent selected; category fit is neutral.',
    }
  }

  const categories = intentCategories[intent]

  if (!categories) {
    throw new TypeError(`Unsupported visit intent: ${intent}.`)
  }

  if (categories.includes(destination.type)) {
    return {
      score: categoryFitScores.match,
      reason: `${destination.type} fits the ${intent} visit intent.`,
    }
  }

  return {
    score: categoryFitScores.neutral,
    reason: `${destination.type} may not fit the ${intent} visit intent.`,
  }
}

function getVerifiedHoursStatus(destination, arrivalTime, arrival) {
  const visitingHours = destination.visitingHours

  if (visitingHours?.status !== 'verified') {
    return {
      availability: 'hours_unverified',
      hardGates: [],
      reasons: ['Hours not verified; open status is unknown.'],
    }
  }

  const hardGates = []
  const reasons = []
  const closedDays = visitingHours.closedDays ?? []

  if (closedDays.includes(arrival.day)) {
    hardGates.push(`${destination.name} is closed on ${arrival.day}.`)
    return { availability: 'closed', hardGates, reasons }
  }

  if (closedDays.some((day) => !dayNames.includes(day))) {
    reasons.push('Special holiday closures cannot be checked with current data.')
  }

  if (!visitingHours.opensAt || !visitingHours.closesAt) {
    return {
      availability: 'hours_unverified',
      hardGates,
      reasons: [...reasons, 'Hours not verified; open status is unknown.'],
    }
  }

  const opensAt = parseTime(visitingHours.opensAt, 'opensAt')
  const closesAt = parseTime(visitingHours.closesAt, 'closesAt')

  if (arrival.minutes < opensAt) {
    hardGates.push(`${destination.name} opens after the arrival time.`)
    return { availability: 'not_open_yet', hardGates, reasons }
  }

  if (arrival.minutes >= closesAt) {
    hardGates.push(`${destination.name} closes before or at the arrival time.`)
    return { availability: 'closed', hardGates, reasons }
  }

  if (
    visitingHours.lastEntry &&
    arrival.minutes > parseTime(visitingHours.lastEntry, 'lastEntry')
  ) {
    hardGates.push(`${destination.name} last-entry time has passed.`)
    return { availability: 'closed', hardGates, reasons }
  }

  return { availability: 'open', hardGates, reasons }
}

export function getArrivalTime(departureTime, travelMinutes) {
  if (
    !(departureTime instanceof Date) ||
    !Number.isFinite(departureTime.getTime())
  ) {
    throw new TypeError('Provide a valid departure time.')
  }

  if (!Number.isFinite(travelMinutes) || travelMinutes < 0) {
    throw new RangeError('Travel time must be a non-negative number of minutes.')
  }

  return new Date(departureTime.getTime() + travelMinutes * 60_000)
}

export function evaluateSuitability(
  destination,
  { arrivalTime, intent = null } = {},
) {
  const arrival = getArrivalParts(arrivalTime)
  const daylight = getDaylightStatus(destination, arrivalTime)
  const categoryFit = getCategoryFit(destination, intent)
  const availability = getVerifiedHoursStatus(
    destination,
    arrivalTime,
    arrival,
  )
  const hardGates = [...availability.hardGates]
  const reasons = [...availability.reasons, categoryFit.reason]
  const daylightRequirement =
    destination.daylightRequirement ?? 'unknown'
  let daylightHardGate = false

  if (!['required', 'not_required', 'unknown'].includes(daylightRequirement)) {
    throw new TypeError('daylightRequirement must be required, not_required, or unknown.')
  }

  if (daylightRequirement === 'required' && daylight.isOutsideDaylight) {
    const reason =
      arrivalTime < daylight.sunrise
        ? 'sunrise is after arrival'
        : 'sunset is before arrival'
    hardGates.push(`${destination.name} requires daylight; ${reason}.`)
    daylightHardGate = true
  } else if (daylightRequirement === 'unknown') {
    reasons.push('Daylight requirement not verified.')
  }

  return {
    score: Math.round(
      categoryFit.score * suitabilityWeights.categoryFit,
    ),
    categoryFit,
    availability: daylightHardGate ? 'closed' : availability.availability,
    canVisitNow:
      hardGates.length === 0 && availability.availability === 'open',
    hardGates,
    reasons,
    sunset: daylight.sunset,
  }
}
