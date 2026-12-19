import { useEffect, useState } from 'react'
import { getDelhiHour, getHourlyCrowdScore } from '../data/hourlyCrowdProfiles'
import { estimateCrowd, getCrowdLevel } from '../engine/crowd'
import { simulationSettings } from '../config/simulation'

const crowdLabels = {
  Green: 'Quiet',
  Yellow: 'Moderate',
  Orange: 'Busy',
  Red: 'Packed',
}

function arrivalLabel(value) {
  return new Intl.DateTimeFormat('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(value)
}

export default function RoutePanel({
  selected,
  origin,
  route,
  routeStatus,
  routeError,
  isLocating,
  currentTime,
  reportSummary,
  simulationState,
  onUseCurrentLocation,
  onChooseOrigin,
  recommendationPanel,
  crowdReportPanel,
  onClearOrigin,
  onClearDestination,
  onClearAll,
  onRetryRoute,
  onSnapChange,
  snap = 'peek',
}) {
  const [tab, setTab] = useState('route')
  const [pointerY, setPointerY] = useState(null)
  const setSnap = (next) => onSnapChange?.(next)
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setSnap('peek')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
  const arrival = route ? new Date(currentTime + route.durationMinutes * 60_000) : null
  const report = reportSummary?.placeId === selected?.id ? reportSummary : null
  const crowdScore = selected && arrival
    ? estimateCrowd({ historicalScore: getHourlyCrowdScore(selected.id, getDelhiHour(arrival)), reportSummary: report }).score
    : null
  const shownCrowdScore = crowdScore !== null && simulationState?.activeScenario === 'Rush' && simulationState?.rushDestinationId === selected?.id
    ? Math.min(100, crowdScore + simulationSettings.rushCrowdIncrease)
    : crowdScore
  const crowdLevel = shownCrowdScore === null ? null : getCrowdLevel(shownCrowdScore)

  function setSnapBy(direction) {
    const snaps = ['peek', 'half', 'full']
    setSnap(snaps[Math.max(0, Math.min(2, snaps.indexOf(snap) + direction))])
  }

  function handleTabKeyDown(event) {
    const tabs = ['route', 'ideas', 'report']
    const index = tabs.indexOf(tab)
    const next = event.key === 'ArrowRight'
      ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft'
        ? (index + tabs.length - 1) % tabs.length
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? tabs.length - 1
            : -1
    if (next >= 0) {
      event.preventDefault()
      setTab(tabs[next])
      document.getElementById(`place-tab-${tabs[next]}`)?.focus()
    }
  }

  return (
    <aside className="route-panel" aria-label="Place details" data-mobile-tab={tab} data-sheet-snap={snap}>
      <div className="route-panel-intro">
        <p>Travel at your own pace</p>
        <h1>Make room for a better day.</h1>
      </div>

      <button
        className="mobile-sheet-handle"
        type="button"
        aria-label={snap === 'full' ? 'Collapse place details' : 'Expand place details'}
        onClick={() => setSnapBy(snap === 'full' ? -1 : 1)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp') { event.preventDefault(); setSnapBy(1) }
          if (event.key === 'ArrowDown') { event.preventDefault(); setSnapBy(-1) }
        }}
        onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setPointerY(event.clientY) }}
        onPointerUp={(event) => {
          if (pointerY === null) return
          const delta = pointerY - event.clientY
          if (Math.abs(delta) > 35) setSnapBy(delta > 0 ? 1 : -1)
          setPointerY(null)
        }}
      ><span aria-hidden="true" /></button>
      {snap !== 'peek' && <button type="button" className="mobile-sheet-collapse" onClick={() => setSnap('peek')}>Collapse</button>}

      <nav className="mobile-sheet-tabs" role="tablist" aria-label="Place details">
        {['route', 'ideas', 'report'].map((value) => (
          <button key={value} id={`place-tab-${value}`} type="button" role="tab" aria-selected={tab === value} aria-controls="place-tabpanel" tabIndex={tab === value ? 0 : -1} onClick={() => setTab(value)} onKeyDown={handleTabKeyDown}>
            {value[0].toUpperCase() + value.slice(1)}
          </button>
        ))}
      </nav>

      <div className="route-panel-scroll" id="place-tabpanel" role="tabpanel" aria-labelledby={`place-tab-${tab}`} tabIndex={0}>
        <section className="route-card" aria-label="Your route">
          <div className="route-card-heading"><h2>Your route</h2>{(origin || selected) && <button type="button" onClick={onClearAll}>Clear all</button>}</div>
          <div className="route-locations">
            <div className="route-location"><i aria-hidden="true" /><div><span>Starting point</span><strong>{origin?.label ?? 'Choose on map'}</strong></div>{origin && <button type="button" aria-label="Clear starting point" onClick={onClearOrigin}>×</button>}</div>
            <div className="route-location route-location--destination"><i aria-hidden="true" /><div><span>Destination</span><strong>{selected?.name ?? 'Choose a place'}</strong></div>{selected && <button type="button" aria-label="Clear destination" onClick={onClearDestination}>×</button>}</div>
          </div>
          {routeStatus === 'loading' && <p role="status" className="route-status">Finding a driving route…</p>}
          {route && routeStatus === 'success' && (
            <div className="route-summary">
              <div><strong>About {route.durationMinutes} min</strong><span>{route.distanceKm.toFixed(1)} km by road{arrival ? ` · arrive ${arrivalLabel(arrival)}` : ''}</span></div>
              {crowdLevel && <span className={`crowd-badge crowd-badge--${crowdLevel.toLowerCase()}`}><i />{crowdLabels[crowdLevel]} · {shownCrowdScore}/100</span>}
            </div>
          )}
          <p className="route-estimate-note">OSRM estimate from mapped roads. Not live traffic or navigation.</p>
          <div className="route-actions">
            <button type="button" onClick={onUseCurrentLocation} disabled={isLocating}>{isLocating ? 'Finding your location…' : 'Use my location'}</button>
            <button type="button" onClick={onChooseOrigin}>Pick on map</button>
          </div>
          <p className="route-privacy-note">Your location is sent to OSRM to estimate a route and is not saved by ChillSwitch.</p>
          {routeError && <div role="alert" className="route-error"><p>{routeError}</p>{routeStatus === 'error' && <button type="button" onClick={onRetryRoute}>Try again</button>}</div>}
        </section>

        <div className="mobile-route-recap"><strong>{origin?.label ?? 'Map pin'} → {selected?.name ?? 'Choose a destination'}</strong><span>{route ? `${route.durationMinutes} min` : 'Route estimate pending'}{crowdLevel ? ` · ${crowdLabels[crowdLevel]}` : ''}</span></div>

        <div className="ideas-content">{recommendationPanel}</div>

        <details className="report-content" open={tab === 'report'}><summary>Report how crowded it feels</summary>{crowdReportPanel ?? <p>Select a destination first to send a report.</p>}</details>
        <p className="sidebar-footer-note">Crowd estimates are planning guidance, not live headcounts. Check official site information before visiting.</p>
      </div>
    </aside>
  )
}
