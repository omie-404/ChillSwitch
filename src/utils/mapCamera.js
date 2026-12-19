export function getVisibleAreaMapCenter(map, latlng, zoom, insets) {
  const point = map.project(latlng, zoom)
  return map.unproject(
    [point.x, point.y + (insets.bottom - insets.top) / 2],
    zoom,
  )
}

export function getRouteVisibleZoom(map, destination, origin, zoom, insets) {
  let nextZoom = Math.max(zoom, 12)
  const size = map.getSize()
  const visibleWidth = size.x
  const visibleHeight = size.y - insets.top - insets.bottom

  while (nextZoom >= 12) {
    const destinationPoint = map.project([destination.lat, destination.lng], nextZoom)
    const originPoint = map.project([origin.lat, origin.lng], nextZoom)
    const fits = Math.abs(originPoint.x - destinationPoint.x) <= visibleWidth / 2 - 24 &&
      Math.abs(originPoint.y - destinationPoint.y) <= visibleHeight / 2 - 24
    if (fits) break
    nextZoom -= 1
  }

  return 12
}
