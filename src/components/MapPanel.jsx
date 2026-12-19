import { useEffect, useMemo, useRef, useState } from 'react'
import { divIcon } from 'leaflet'
import {
  Circle,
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
import crowdInfoIcon from '../assets/info.png'
import chillZones from '../data/chillZones.json'
import chillZoneExclusions from '../data/chillZoneExclusions.json'
import { CHILL_ZONE_RADIUS_M, getNearbyChillZones } from '../utils/chillZones'
import {
  getDelhiHour,
  getHourlyCrowdScore,
} from '../data/hourlyCrowdProfiles'
import { estimateCrowd, getCrowdLevel } from '../engine/crowd'
import { formatReportFreshness } from '../services/checkins'
import { simulationSettings } from '../config/simulation'
import { getRouteVisibleZoom, getVisibleAreaMapCenter } from '../utils/mapCamera'

function measureMapInsets() {
  if (!window.matchMedia('(max-width: 1023px)').matches) return { top: 0, bottom: 0, width: 0, height: 0 }
  const selectors = ['.redesign-topbar .brand-lockup', '.redesign-topbar .weather-pill', '.map-panel-shell > button']
  const top = selectors.flatMap((selector) => [...document.querySelectorAll(selector)])
    .map((element) => element.getBoundingClientRect())
    .filter((rect) => rect.width && rect.height && rect.bottom > 0)
    .reduce((bottom, rect) => Math.max(bottom, rect.bottom), 0)
  const sheet = document.querySelector('.route-panel')?.getBoundingClientRect()
  return {
    top: top ? top + 8 : 0,
    bottom: sheet ? Math.max(0, window.innerHeight - sheet.top + 8) : 0,
    width: window.innerWidth,
    height: window.innerHeight,
  }
}

function centreLatLng(map, latlng, zoom, insets, duration = 0.25) {
  const adjusted = getVisibleAreaMapCenter(map, latlng, zoom, insets)
  map.flyTo(adjusted, zoom, { duration })
}

const destinationPositions = destinations.map(({ lat, lng }) => [lat, lng])
const crowdLevels = ['Green', 'Yellow', 'Orange', 'Red']
const chillZoneKey = (zone) => zone.id ?? zone.osmId ?? `${zone.destinationId}:${zone.name}`
const chillZoneIcon = (number) =>
  divIcon({
    className: 'chill-zone-marker-wrapper',
    html: `<span class="chill-zone-marker"><span>${number}</span></span>`,
    iconSize: [30, 36],
    iconAnchor: [15, 34],
  })

function DestinationFocusControl({ destination, origin, requestId, zoomIn, sheetSnap, insets }) {
  const map = useMap()
  const focusBase = useRef({ destinationId: null, zoom: null })
  const desiredZoom = useRef(null)
  const lastRequestId = useRef(0)
  const sheetSnapRef = useRef(sheetSnap)
  sheetSnapRef.current = sheetSnap

  useEffect(() => {
    if (!destination) return
    const mobile = window.matchMedia('(max-width: 1023px)').matches
    if (mobile && sheetSnapRef.current === 'full') return
    if (focusBase.current.destinationId !== destination.id) {
      focusBase.current = { destinationId: destination.id, zoom: map.getZoom() }
      desiredZoom.current = focusBase.current.zoom
    }
    if (requestId && requestId !== lastRequestId.current) {
      lastRequestId.current = requestId
      desiredZoom.current = zoomIn
        ? Math.min(map.getMaxZoom(), Math.max(focusBase.current.zoom + 2, 13))
        : focusBase.current.zoom
    }
    const frame = requestAnimationFrame(() => {
      map.invalidateSize({ pan: false })
      let zoom = desiredZoom.current ?? map.getZoom()
      if (mobile && origin) {
        zoom = getRouteVisibleZoom(map, destination, origin, zoom, insets)
        desiredZoom.current = zoom
      }
      centreLatLng(map, [destination.lat, destination.lng], zoom, mobile ? insets : { top: 0, bottom: 0 }, mobile ? 0.25 : 0.7)
    })
    return () => cancelAnimationFrame(frame)
  }, [destination, origin, map, requestId, zoomIn, insets])

  return null
}

function DestinationPopupAutoClose() {
  const map = useMap()
  const closeTimer = useRef(null)

  function cancelClose() {
    window.clearTimeout(closeTimer.current)
    closeTimer.current = null
    map
      .getContainer()
      .querySelector('.leaflet-popup.destination-estimate-popup')
      ?.classList.remove('destination-estimate-popup--closing')
  }

  function startClose() {
    const popupElement = map
      .getContainer()
      .querySelector('.leaflet-popup.destination-estimate-popup')
    if (closeTimer.current || !popupElement) return

    popupElement.classList.add('destination-estimate-popup--closing')
    closeTimer.current = window.setTimeout(() => {
      map.closePopup()
      closeTimer.current = null
    }, 450)
  }

  useMapEvents({ mousemove: startClose })

  useEffect(() => {
    const container = map.getContainer()
    map.on('popupopen', cancelClose)
    container.addEventListener('touchstart', startClose, { passive: true })

    return () => {
      window.clearTimeout(closeTimer.current)
      map.off('popupopen', cancelClose)
      container.removeEventListener('touchstart', startClose)
    }
  }, [map])

  return null
}

function ChillZoneMapControl({
  active,
  destination,
  zones,
  selectedZone,
  markerRefs,
  crowdInfoOpen,
  onMapActivity,
  insets,
}) {
  const map = useMap()
  const wasActive = useRef(false)
  useMapEvents({
    mousemove() {
      if (crowdInfoOpen) onMapActivity()
    },
  })
  useEffect(() => {
    if (!active) {
      if (wasActive.current) {
        map.flyToBounds(destinationPositions, {
          padding: [30, 30],
          maxZoom: 12,
          duration: 0.8,
        })
      }
      wasActive.current = false
      return
    }
    if (!destination) return
    wasActive.current = true
    const latitudeOffset = CHILL_ZONE_RADIUS_M / 111_320
    const longitudeOffset =
      CHILL_ZONE_RADIUS_M /
      (111_320 * Math.cos((destination.lat * Math.PI) / 180))
    const circleBounds = [
      [destination.lat - latitudeOffset, destination.lng - longitudeOffset],
      [destination.lat + latitudeOffset, destination.lng + longitudeOffset],
    ]
    const points = [
      ...zones
        .filter(({ lat, lng }) => lat !== null && lng !== null)
        .map(({ lat, lng }) => [lat, lng]),
      [destination.lat, destination.lng],
    ]
    let frame = 0
    const fitAllZones = () => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(() => {
        map.invalidateSize({ pan: false })
        map.flyToBounds([...points, ...circleBounds], {
          padding: [48, 48],
          maxZoom: 17,
          duration: 1.2,
        })
      })
    }

    fitAllZones()
    const observer = new ResizeObserver(fitAllZones)
    observer.observe(map.getContainer())
    return () => {
      observer.disconnect()
      window.cancelAnimationFrame(frame)
    }
  }, [active, destination, map, zones])

  useEffect(() => {
    if (!selectedZone) return
    centreLatLng(map, [selectedZone.lat, selectedZone.lng], Math.max(map.getZoom(), 16), insets, 0.8)
    window.setTimeout(() => markerRefs.current[chillZoneKey(selectedZone)]?.openPopup(), 850)
  }, [map, markerRefs, selectedZone, insets])
  return null
}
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

function getCrowdReportNote(destinationId, reportSummary, reportStatus, now) {
  if (!reportSummary || reportSummary.placeId !== destinationId) {
    if (reportStatus === 'loading' && !reportSummary) {
      return 'Loading reports; currently using the estimated profile only.'
    }

    if (reportStatus === 'error' && !reportSummary) {
      return 'Reports unavailable; using the estimated profile only.'
    }

    return 'Recent reports are not loaded for this place.'
  }

  if (reportSummary.crowdLevel) {
    const freshness = formatReportFreshness(
      reportSummary.latestReportAt,
      now,
    )
    return `${reportSummary.reportCount} recent reports · ${freshness}`
  }

  const freshness = reportSummary.latestReportAt
    ? ` · ${formatReportFreshness(reportSummary.latestReportAt, now)}`
    : ''

  if (reportSummary.signalStatus === 'mixed_reports') {
    return `Recent reports are mixed (${reportSummary.reportCount} reports)${freshness}`
  }

  return `Not enough recent reports (${reportSummary.reportCount} in ${reportSummary.windowMinutes} min)${freshness}`
}

function MapSetup({ origin, route, choosingOrigin, onOriginSelect, selectedDestination, sheetSnap, onCollapseSheet }) {
  const map = useMap()

  useMapEvents({
    click(event) {
      if (choosingOrigin) {
        onOriginSelect({
          lat: event.latlng.lat,
          lng: event.latlng.lng,
          label: 'Map pin',
        })
      } else if (window.matchMedia('(max-width: 1023px)').matches && sheetSnap !== 'peek') {
        onCollapseSheet?.()
      }
    },
  })

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      map.invalidateSize()

      if (window.matchMedia('(max-width: 1023px)').matches && selectedDestination) return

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
  }, [map, origin, route, selectedDestination])

  return null
}

function CrowdEstimateLegend({ simulatedTime, hourLabel, open, id }) {
  return (
    <div
      id={id}
      role="note"
      aria-hidden={!open}
      className={`pointer-events-auto w-[min(260px,calc(100vw-56px))] rounded-xl border border-white/80 bg-white/95 px-3 py-2.5 shadow-lg backdrop-blur-sm transition-[max-height,opacity,transform] duration-400 ease-in-out max-[899px]:w-full ${open ? 'max-h-40 translate-y-0 scale-100 opacity-100' : 'pointer-events-none max-h-0 translate-y-1 scale-[0.98] overflow-hidden opacity-0'}`}
    >
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[#748078]">
        {simulatedTime ? 'Simulated hourly crowd estimate' : 'Hourly crowd estimate'}{' '}
        · {hourLabel} Delhi time
      </p>
      <p className="mb-1.5 text-[9px] leading-3 text-[#829087]">
        User-provided hourly estimates, not live headcounts. Recent reports load
        for the selected place.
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
  )
}

function MapPanel({
  onSelect,
  origin,
  route,
  choosingOrigin,
  reportSummary,
  reportStatus,
  selectedDestinationId,
  selectedDestination,
  currentTime,
  simulationState,
  onOriginSelect,
  onCancelOriginSelection,
  sheetSnap,
  onCollapseSheet,
}) {
  const [tileError, setTileError] = useState(false)
  const [crowdInfoOpen, setCrowdInfoOpen] = useState(true)
  const crowdInfoTimer = useRef(null)
  const [destinationFocus, setDestinationFocus] = useState(null)
  const [destinationFocusRequestId, setDestinationFocusRequestId] = useState(0)
  const [destinationFocusZoomIn, setDestinationFocusZoomIn] = useState(false)
  const previousDestinationClick = useRef(null)
  const [chillDestinationId, setChillDestinationId] = useState(null)
  const chillMode = selectedDestination?.id === chillDestinationId
  const [selectedZone, setSelectedZone] = useState(null)
  const [mapInsets, setMapInsets] = useState(() => measureMapInsets())
  const markerRefs = useRef({})
  useEffect(() => {
    const update = () => setMapInsets((current) => {
      const next = measureMapInsets()
      return current.top === next.top && current.bottom === next.bottom &&
        current.width === next.width && current.height === next.height ? current : next
    })
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    const sheet = document.querySelector('.route-panel')
    sheet?.addEventListener('transitionend', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
      sheet?.removeEventListener('transitionend', update)
    }
  }, [])
  useEffect(() => {
    crowdInfoTimer.current = window.setTimeout(() => {
      setCrowdInfoOpen(false)
      crowdInfoTimer.current = null
    }, 2000)

    return () => window.clearTimeout(crowdInfoTimer.current)
  }, [])
  const nearbyZones = useMemo(
    () =>
      selectedDestination
        ? getNearbyChillZones(
            chillZones.filter(
              (zone) =>
                !chillZoneExclusions.some(
                  (pair) =>
                    pair.destinationId === zone.destinationId &&
                    pair.name === zone.name,
                ),
            ),
            selectedDestination.id,
          )
        : [],
    [selectedDestination],
  )
  const activeZone =
    selectedZone?.destinationId === selectedDestination?.id ? selectedZone : null
  const simulatedTime = simulationState?.virtualTime
  const currentHour = getDelhiHour(
    simulatedTime ? new Date(simulatedTime) : new Date(currentTime),
  )
  const nextHour = (currentHour + 1) % 24
  const hourLabel = `${String(currentHour).padStart(2, '0')}:00–${String(nextHour).padStart(2, '0')}:00`

  function cancelCrowdInfoClose() {
    window.clearTimeout(crowdInfoTimer.current)
    crowdInfoTimer.current = null
  }

  function scheduleCrowdInfoClose(delayMs = 500) {
    cancelCrowdInfoClose()
    crowdInfoTimer.current = window.setTimeout(() => {
      setCrowdInfoOpen(false)
      crowdInfoTimer.current = null
    }, delayMs)
  }

  function showCrowdInfo() {
    cancelCrowdInfoClose()
    setCrowdInfoOpen(true)
  }

  function handleMarkerClick(destination) {
    const clickCount =
      previousDestinationClick.current?.id === destination.id
        ? previousDestinationClick.current.count + 1
        : 1
    previousDestinationClick.current = { id: destination.id, count: clickCount }
    setDestinationFocusZoomIn(clickCount % 2 === 0)
    setDestinationFocus(destination)
    setDestinationFocusRequestId((requestId) => requestId + 1)
    onCollapseSheet?.()
    if (onSelect) {
      onSelect(destination)
    }
  }

  return (
    <div className={`map-panel-shell${chillMode ? ' map-panel-shell--chill' : ''}`}>
      {selectedDestination && !chillMode && (
        <button
          type="button"
          onClick={() => {
            setChillDestinationId(selectedDestination.id)
            setSelectedZone(null)
            requestAnimationFrame(() =>
              document
                .getElementById('interactive-delhi-map')
                ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
            )
          }}
          className="self-start rounded-xl bg-[#163d38] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#24534b]"
        >
          Check nearby ChillZones for {selectedDestination.name}
        </button>
      )}
      {chillMode && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-medium text-[#18332e]">
            ChillZones near {selectedDestination?.name}
          </p>
          <button
            type="button"
            onClick={() => {
              setChillDestinationId(null)
              setSelectedZone(null)
            }}
            className="rounded-lg border border-[#dfe6dc] px-3 py-2 text-sm font-semibold text-[#18332e]"
          >
            Back to all places
          </button>
        </div>
      )}
    <section
      id="interactive-delhi-map"
      aria-label="Interactive Delhi map"
      onTouchStart={() => {
        if (crowdInfoOpen) scheduleCrowdInfoClose()
      }}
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
          selectedDestination={selectedDestination}
          sheetSnap={sheetSnap}
          onCollapseSheet={onCollapseSheet}
        />
        <DestinationFocusControl
          destination={window.matchMedia('(max-width: 1023px)').matches ? selectedDestination : destinationFocus}
          requestId={destinationFocusRequestId}
          zoomIn={destinationFocusZoomIn}
          origin={origin}
          sheetSnap={sheetSnap}
          insets={mapInsets}
        />
        <DestinationPopupAutoClose />
        <ChillZoneMapControl
          active={chillMode}
          destination={selectedDestination}
          zones={nearbyZones}
          selectedZone={activeZone}
          markerRefs={markerRefs}
          crowdInfoOpen={crowdInfoOpen}
          onMapActivity={scheduleCrowdInfoClose}
          insets={mapInsets}
        />
        <TileLayer
          attribution="Place data &copy; OpenStreetMap contributors"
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
          const historicalScore = getHourlyCrowdScore(
            destination.id,
            currentHour,
          )
          const placeReportSummary =
            reportSummary?.placeId === destination.id ? reportSummary : null
          const estimate = estimateCrowd({
            historicalScore,
            reportSummary: placeReportSummary,
          })
          const isRushTarget =
            simulationState?.activeScenario === 'Rush' &&
            simulationState.rushDestinationId === destination.id
          const shownScore = isRushTarget
            ? Math.min(100, estimate.score + simulationSettings.rushCrowdIncrease)
            : estimate.score
          const shownLevel = getCrowdLevel(shownScore)
          const levelClass = shownLevel.toLowerCase()
          const isSelected = selectedDestinationId === destination.id
          const reportSource =
            placeReportSummary?.reportCount > 0
              ? 'Profile and recent reports'
              : 'Estimated profile'

          return (
            <Marker
              key={destination.id}
              position={[destination.lat, destination.lng]}
              title={destination.name}
              alt={destination.name}
              riseOnHover
              icon={destinationIcons[shownLevel]}
              opacity={chillMode && destination.id !== selectedDestination?.id ? 0.22 : 1}
              eventHandlers={{
                click: () => { if (!chillMode || destination.id === selectedDestination?.id) handleMarkerClick(destination) },
              }}
              interactive={!chillMode || destination.id === selectedDestination?.id}
            >
              <Popup
                closeButton={false}
                className="destination-estimate-popup"
                minWidth={160}
                maxWidth={window.matchMedia('(max-width: 1023px)').matches ? 240 : 220}
                autoPan
                keepInView
                autoPanPaddingTopLeft={[16, mapInsets.top + 12]}
                autoPanPaddingBottomRight={[16, mapInsets.bottom + 12]}
              >
                <div className="destination-popup">
                  <p className="destination-popup-name">{destination.name}</p>
                  <p className="destination-popup-details">
                    {destination.type} · Reference capacity{' '}
                    {destination.capacity.toLocaleString('en-IN')}
                    {' '}(assumption)
                  </p>
                  <p className="destination-popup-note">
                    Prototype planning value; no published site capacity source.
                  </p>
                  <p className="destination-popup-crowd">
                    <span
                      className={`crowd-level-text crowd-level--${levelClass}`}
                    >
                      {shownLevel} · {shownScore}/100
                    </span>
                  </p>
                  <div className={`destination-popup-crowd-bar crowd-level--${levelClass}`} aria-label={`Estimated crowd ${shownScore} out of 100`}><span style={{ width: `${shownScore}%` }} /></div>
                  {isRushTarget && (
                    <p className="destination-popup-note">
                      Rush simulation adds {simulationSettings.rushCrowdIncrease}{' '}
                      crowd points here.
                    </p>
                  )}
                  <p className="destination-popup-note">
                    {estimate.confidence.level} confidence · {reportSource}
                  </p>
                  <p className="destination-popup-note">
                    {estimate.confidence.reason}
                  </p>
                  <p className="destination-popup-note">
                    User-provided hourly profile · {hourLabel} Delhi time:{' '}
                    {historicalScore}/100.
                  </p>
                  {estimate.reasons.map((reason) => (
                    <p className="destination-popup-note" key={reason}>
                      {reason}
                    </p>
                  ))}
                  <p className="destination-popup-note">
                    {getCrowdReportNote(
                      destination.id,
                      placeReportSummary,
                      isSelected ? reportStatus : 'idle',
                      currentTime,
                    )}
                  </p>
                </div>
              </Popup>
            </Marker>
          )
        })}
        {chillMode && selectedDestination && (
          <>
            <Circle
              center={[selectedDestination.lat, selectedDestination.lng]}
              radius={CHILL_ZONE_RADIUS_M}
              pathOptions={{
                color: '#d47739',
                weight: 2,
                fillColor: '#f2bd75',
                fillOpacity: 0.13,
              }}
            />
            {nearbyZones.map((zone, index) =>
              zone.lat !== null && zone.lng !== null ? (
              <Marker
                key={chillZoneKey(zone)}
                ref={(marker) => {
                  markerRefs.current[chillZoneKey(zone)] = marker
                }}
                position={[zone.lat, zone.lng]}
                icon={chillZoneIcon(index + 1)}
                zIndexOffset={1000}
              >
                <Popup>
                  <div className="destination-popup">
                    <p className="destination-popup-name">{zone.name}</p>
                    <p className="destination-popup-details">
                      {zone.type.replaceAll('_', ' ')} · {zone.distanceM} m away
                    </p>
                  </div>
                </Popup>
              </Marker>
              ) : null,
            )}
          </>
        )}
      </MapContainer>
      <div
        className="pointer-events-none absolute bottom-3 left-3 z-[450]"
        onMouseEnter={showCrowdInfo}
        onMouseLeave={scheduleCrowdInfoClose}
        onFocusCapture={showCrowdInfo}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            scheduleCrowdInfoClose()
          }
        }}
      >
        <div
          className="absolute bottom-14 left-0 max-[899px]:hidden"
        >
          <CrowdEstimateLegend
            id="hourly-crowd-estimate-info-desktop"
            simulatedTime={simulatedTime}
            hourLabel={hourLabel}
            open={crowdInfoOpen}
          />
        </div>
        <button
          type="button"
          aria-label="Show hourly crowd estimate"
          aria-expanded={crowdInfoOpen}
          aria-controls="hourly-crowd-estimate-info-desktop hourly-crowd-estimate-info-mobile"
          onClick={() => setCrowdInfoOpen(true)}
          onPointerUp={(event) => {
            if (event.pointerType === 'touch') {
              window.setTimeout(scheduleCrowdInfoClose, 0)
            }
          }}
          className="pointer-events-auto flex size-11 items-center justify-center rounded-full border border-[#dfe6dc] bg-white/95 shadow-md transition hover:scale-105 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#478174]"
        >
          <img src={crowdInfoIcon} alt="" className="size-7 opacity-80" />
        </button>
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
      <div className="map-mobile-legend hidden max-[899px]:block">
        <CrowdEstimateLegend
          id="hourly-crowd-estimate-info-mobile"
          simulatedTime={simulatedTime}
          hourLabel={hourLabel}
          open={crowdInfoOpen}
        />
      </div>
      {chillMode && (
        <div className="rounded-2xl border border-[#e5e9e2] bg-white p-4 sm:p-5">
          <h3 className="font-semibold text-[#18332e]">
            ChillZones within 2.5 km{' '}
            <span className="font-normal text-[#758078]">
              ({nearbyZones.length})
            </span>
          </h3>
          <p className="mt-1 text-xs leading-5 text-[#758078]">
            Suggestions, hours not verified, straight-line distance
          </p>
          {nearbyZones.length ? (
            <ol className="mt-3 divide-y divide-[#edf0eb]">
              {nearbyZones.map((zone, index) => (
                <li key={chillZoneKey(zone)}>
                  <button
                    type="button"
                    onClick={() => setSelectedZone(zone)}
                    disabled={zone.lat === null || zone.lng === null}
                    className="flex w-full items-center gap-3 py-3 text-left"
                  >
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#d47739] text-sm font-bold text-white">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-[#18332e]">
                        {zone.name}
                      </span>
                      <span className="text-xs capitalize text-[#758078]">
                        {zone.lat === null
                          ? 'Location not found'
                          : zone.availabilityStatus === 'permanently closed'
                            ? 'Permanently closed'
                            : zone.type.replaceAll('_', ' ')}
                      </span>
                    </span>
                    <span className="text-sm tabular-nums text-[#526158]">
                      {zone.distanceM === null ? '—' : `${zone.distanceM} m`}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-sm text-[#758078]">
              No ChillZones listed for this place.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export default MapPanel
