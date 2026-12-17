function validateLocation(location) {
  if (
    !location ||
    !Number.isFinite(location.lat) ||
    !Number.isFinite(location.lng) ||
    Math.abs(location.lat) > 90 ||
    Math.abs(location.lng) > 180
  ) {
    throw new RangeError('Route locations must have valid coordinates.')
  }
}

export function parseDrivingRoute(data) {
  const route = data?.routes?.[0]
  const coordinates = route?.geometry?.coordinates
  const validCoordinates =
    Array.isArray(coordinates) &&
    coordinates.length >= 2 &&
    coordinates.every(
      (coordinate) =>
        Array.isArray(coordinate) &&
        Number.isFinite(coordinate[0]) &&
        Number.isFinite(coordinate[1]) &&
        Math.abs(coordinate[0]) <= 180 &&
        Math.abs(coordinate[1]) <= 90,
    )

  if (
    data?.code !== 'Ok' ||
    !validCoordinates ||
    !Number.isFinite(route.distance) ||
    route.distance < 0 ||
    !Number.isFinite(route.duration) ||
    route.duration < 0
  ) {
    throw new Error('The route service could not find a driving route.')
  }

  return {
    coordinates: coordinates.map(([longitude, latitude]) => [
      latitude,
      longitude,
    ]),
    distanceKm: route.distance / 1000,
    durationMinutes: Math.ceil(route.duration / 60),
  }
}

export async function fetchDrivingRoute(origin, destination, signal) {
  validateLocation(origin)
  validateLocation(destination)

  const coordinates = [
    `${origin.lng},${origin.lat}`,
    `${destination.lng},${destination.lat}`,
  ].join(';')
  const url =
    `https://router.project-osrm.org/route/v1/driving/${coordinates}` +
    '?overview=full&geometries=geojson&steps=false'

  const response = await fetch(url, { signal })

  if (!response.ok) {
    throw new Error('The route service is temporarily unavailable.')
  }

  let data

  try {
    data = await response.json()
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('The route service returned an invalid response.')
    }

    throw error
  }

  return parseDrivingRoute(data)
}
