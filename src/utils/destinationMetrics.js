const EARTH_RADIUS_KM = 6371
const MINIMUM_DRIVING_MINUTES = 5
const MINUTES_PER_KM = 3

export function getCrowdMetrics(destination) {
  const { baseLoad, capacity } = destination

  if (!Number.isFinite(baseLoad) || baseLoad < 0) {
    throw new RangeError('Base load must be a non-negative number.')
  }

  if (!Number.isFinite(capacity) || capacity <= 0) {
    throw new RangeError('Capacity must be a positive number.')
  }

  const exactPercentage = (baseLoad / capacity) * 100
  let level = 'Green'

  if (exactPercentage >= 80) {
    level = 'Red'
  } else if (exactPercentage >= 60) {
    level = 'Orange'
  } else if (exactPercentage >= 40) {
    level = 'Yellow'
  }

  return {
    percentage: Math.round(exactPercentage),
    level,
  }
}

function toRadians(degrees) {
  return (degrees * Math.PI) / 180
}

function validateCoordinates(location) {
  if (
    !location ||
    !Number.isFinite(location.lat) ||
    !Number.isFinite(location.lng) ||
    Math.abs(location.lat) > 90 ||
    Math.abs(location.lng) > 180
  ) {
    throw new RangeError('Location must have valid latitude and longitude.')
  }
}

export function estimateDrivingMinutes(origin, destination) {
  validateCoordinates(origin)
  validateCoordinates(destination)

  const latitudeDifference = toRadians(destination.lat - origin.lat)
  const longitudeDifference = toRadians(destination.lng - origin.lng)
  const originLatitude = toRadians(origin.lat)
  const destinationLatitude = toRadians(destination.lat)

  const haversineValue =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(originLatitude) *
      Math.cos(destinationLatitude) *
      Math.sin(longitudeDifference / 2) ** 2
  const distanceKm =
    2 *
    EARTH_RADIUS_KM *
    Math.asin(Math.sqrt(Math.min(1, haversineValue)))

  if (distanceKm === 0) {
    return 0
  }

  return Math.max(
    MINIMUM_DRIVING_MINUTES,
    Math.ceil(distanceKm * MINUTES_PER_KM),
  )
}
