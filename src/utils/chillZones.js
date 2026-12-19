export const CHILL_ZONE_RADIUS_M = 2500

export function distanceBetweenMeters(first, second) {
  const radians = (degrees) => (degrees * Math.PI) / 180
  const earthRadiusMeters = 6_371_000
  const latitudeDelta = radians(second.lat - first.lat)
  const longitudeDelta = radians(second.lng - first.lng)
  const firstLatitude = radians(first.lat)
  const secondLatitude = radians(second.lat)
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(firstLatitude) *
      Math.cos(secondLatitude) *
      Math.sin(longitudeDelta / 2) ** 2

  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}

export function getNearbyChillZones(zones, destinationId) {
  return zones
    .filter(
      (zone) =>
        zone.destinationId === destinationId &&
        Number.isFinite(zone.distanceM) &&
        zone.distanceM <= CHILL_ZONE_RADIUS_M &&
        Number.isFinite(zone.lat) &&
        Number.isFinite(zone.lng),
    )
    .sort((first, second) => {
      return first.distanceM - second.distanceM
    })
}
