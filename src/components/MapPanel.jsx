import { useEffect, useState } from 'react'
import { divIcon } from 'leaflet'
import {
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  ZoomControl,
  useMap,
} from 'react-leaflet'
import { destinations } from '../data/destinations'

const destinationPositions = destinations.map(({ lat, lng }) => [lat, lng])
const destinationIcon = divIcon({
  className: 'destination-marker-wrapper',
  html: '<span class="destination-marker"></span>',
  iconSize: [22, 22],
  iconAnchor: [11, 11],
})

function MapSetup() {
  const map = useMap()

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      map.invalidateSize()
      map.fitBounds(destinationPositions, { padding: [30, 30] })
    })

    return () => cancelAnimationFrame(frame)
  }, [map])

  return null
}

function MapPanel({ onSelect }) {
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
        className="h-full w-full"
      >
        <MapSetup />
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{
            tileerror: () => setTileError(true),
            tileload: () => setTileError(false),
          }}
        />
        <ZoomControl position="topright" />
        {destinations.map((destination) => (
          <Marker
            key={destination.id}
            position={[destination.lat, destination.lng]}
            title={destination.name}
            alt={destination.name}
            riseOnHover
            icon={destinationIcon}
            eventHandlers={{
              click: () => handleMarkerClick(destination),
            }}
          >
            <Popup closeButton={false}>
              <div className="destination-popup">
                <p className="destination-popup-name">{destination.name}</p>
                <p className="destination-popup-details">
                  {destination.type} · Capacity{' '}
                  {destination.capacity.toLocaleString('en-IN')}
                </p>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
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
