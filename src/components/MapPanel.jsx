import { useEffect, useState } from 'react'
import { divIcon } from 'leaflet'
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  ZoomControl,
  useMap,
  useMapEvents,
} from 'react-leaflet'
import { destinations } from '../data/destinations'
import { getCrowdMetrics } from '../utils/destinationMetrics'

const destinationPositions = destinations.map(({ lat, lng }) => [lat, lng])
const crowdLevels = ['Green', 'Yellow', 'Orange', 'Red']
const destinationIcons = Object.fromEntries(
  crowdLevels.map((level) => [
    level,
    divIcon({
      className: 'destination-marker-wrapper',
      html: `<span class="destination-marker destination-marker--${level.toLowerCase()}"></span>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    }),
  ]),
)

function MapSetup({ origin, route, choosingOrigin, onOriginSelect }) {
  const map = useMap()

  useMapEvents({
    click(event) {
      if (choosingOrigin) {
        onOriginSelect({
          lat: event.latlng.lat,
          lng: event.latlng.lng,
          label: 'Map pin',
        })
      }
    },
  })

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      map.invalidateSize()

      if (route) {
        map.fitBounds(route.coordinates, { padding: [40, 40], maxZoom: 12 })
        return
      }

      if (origin) {
        map.fitBounds(
          [...destinationPositions, [origin.lat, origin.lng]],
          { padding: [30, 30], maxZoom: 12 },
        )
        return
      }

      map.fitBounds(destinationPositions, { padding: [30, 30] })
    })

    return () => cancelAnimationFrame(frame)
  }, [map, origin, route])

  return null
}

function MapPanel({
  onSelect,
  origin,
  route,
  choosingOrigin,
  onOriginSelect,
  onCancelOriginSelection,
}) {
  const [tileError, setTileError] = useState(false)

  function handleMarkerClick(destination) {
    if (onSelect) {
      onSelect(destination)
    }
  }

  return (
    <section
      aria-label="Interactive Delhi map"
      className="relative h-[55vh] min-h-[300px] max-h-[55vh] overflow-hidden rounded-xl border border-[#e5e9e2] bg-[#f2f5ef] max-[899px]:h-[min(400px,55vh)] max-[899px]:max-h-[400px]"
    >
      <MapContainer
        center={[28.61, 77.23]}
        zoom={11}
        scrollWheelZoom={false}
        zoomControl={false}
        className={`h-full w-full${choosingOrigin ? ' leaflet-container--choosing-origin' : ''}`}
      >
        <MapSetup
          origin={origin}
          route={route}
          choosingOrigin={choosingOrigin}
          onOriginSelect={onOriginSelect}
        />
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{
            tileerror: () => setTileError(true),
            tileload: () => setTileError(false),
          }}
        />
        <ZoomControl position="topright" />
        {route && (
          <Polyline
            positions={route.coordinates}
            pathOptions={{ color: '#0d7d8c', weight: 5, opacity: 0.85 }}
          />
        )}
        {origin && (
          <CircleMarker
            center={[origin.lat, origin.lng]}
            radius={8}
            pathOptions={{
              color: '#ffffff',
              weight: 3,
              fillColor: '#163d38',
              fillOpacity: 1,
            }}
          />
        )}
        {destinations.map((destination) => {
          const crowd = getCrowdMetrics(destination)
          const levelClass = crowd.level.toLowerCase()

          return (
            <Marker
              key={destination.id}
              position={[destination.lat, destination.lng]}
              title={`${destination.name}: example ${crowd.level} level`}
              alt={destination.name}
              riseOnHover
              icon={destinationIcons[crowd.level]}
              eventHandlers={{
                click: () => handleMarkerClick(destination),
              }}
            >
              <Popup closeButton={false}>
                <div className="destination-popup">
                  <p className="destination-popup-name">{destination.name}</p>
                  <p className="destination-popup-details">
                    {destination.type} · Reference capacity{' '}
                    {destination.capacity.toLocaleString('en-IN')}
                  </p>
                  <p className="destination-popup-crowd">
                    Example level ·{' '}
                    <span className={`crowd-level-text crowd-level--${levelClass}`}>
                      {crowd.level}
                    </span>
                  </p>
                  <p className="destination-popup-note">
                    Uses unverified demo inputs; not live occupancy
                  </p>
                </div>
              </Popup>
            </Marker>
          )
        })}
      </MapContainer>
      <div
        aria-label="Example crowd level colours"
        className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-xl border border-white/80 bg-white/95 px-3 py-2 shadow-sm backdrop-blur-sm"
      >
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#748078]">
          Example levels · not live
        </p>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {crowdLevels.map((level) => (
            <span
              key={level}
              className="flex items-center gap-1.5 text-[10px] text-[#526158]"
            >
              <span
                aria-hidden="true"
                className={`size-2 rounded-full crowd-level--${level.toLowerCase()}`}
              />
              {level}
            </span>
          ))}
        </div>
      </div>
      {choosingOrigin && (
        <div
          role="status"
          className="pointer-events-none absolute left-1/2 top-3 z-[450] -translate-x-1/2 rounded-xl border border-[#e5e9e2] bg-white/95 px-4 py-2 text-center text-xs font-medium text-[#18332e] shadow-sm"
        >
          Click the map to set your starting point
          <button
            type="button"
            className="pointer-events-auto ml-2 font-semibold text-[#478174] underline underline-offset-2"
            onClick={onCancelOriginSelection}
          >
            Cancel
          </button>
        </div>
      )}
      {tileError && (
        <div
          role="status"
          className="pointer-events-none absolute inset-0 z-[500] flex items-center justify-center bg-[#f8faf6]/90 px-6 text-center text-sm text-[#748078]"
        >
          Map tiles could not load — check your connection.
        </div>
      )}
    </section>
  )
}

export default MapPanel
