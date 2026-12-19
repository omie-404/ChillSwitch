import { useCallback, useEffect, useRef, useState } from 'react'
import MapPanel from './components/MapPanel'
import SplashIntro from './components/SplashIntro'
import { isFloatingPillHidden, nextFloatingPillVisibility, scrollPageToTop } from './utils/splashLifecycle'
import RecommendationPanel from './components/RecommendationPanel'
import SimulationPanel from './components/SimulationPanel'
import WeatherPanel from './components/WeatherPanel'
import RoutePanel from './components/RoutePanel'
import { getWeatherCondition } from './engine/weather'
import {
  formatReportFreshness,
  getCrowdReportSummary,
  submitCrowdReport,
} from './services/checkins'
import { getRecommendations } from './services/recommendations'
import { fetchDrivingRoute } from './services/routing'
import {
  getSimulationState,
  updateSimulation,
} from './services/simulation'

const crowdLevels = ['Green', 'Yellow', 'Orange', 'Red']
export const REVEAL_MODE = 'fade'

function FloatingPill({ splashMounted }) {
  const [visible, setVisible] = useState(false)
  const visibleRef = useRef(false)

  useEffect(() => {
    if (splashMounted) {
      visibleRef.current = false
      setVisible(false)
      return undefined
    }

    let frame = 0
    const update = () => {
      frame = 0
      const next = nextFloatingPillVisibility(window.scrollY, visibleRef.current)
      if (next !== visibleRef.current) {
        visibleRef.current = next
        setVisible(next)
      }
    }
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [splashMounted])

  const hidden = isFloatingPillHidden(visible, splashMounted)
  return (
    <button
      type="button"
      aria-label="ChillSwitch, back to top"
      aria-hidden={hidden}
      tabIndex={hidden ? -1 : 0}
      className={`floating-brand-pill${visible && !splashMounted ? ' floating-brand-pill--visible' : ''}`}
      onClick={() => scrollPageToTop(window, window.matchMedia('(prefers-reduced-motion: reduce)').matches)}
    >
      <img src="/brand/chillswitch-star.svg" alt="" />
      <span>ChillSwitch</span>
    </button>
  )
}

function RouteInspector({
  selected,
  origin,
  route,
  routeStatus,
  routeError,
  isLocating,
  onUseCurrentLocation,
  onChooseOrigin,
  crowdReportPanel,
  recommendationPanel,
  simulationPanel,
  weatherPanel,
  onClearOrigin,
  onClearDestination,
  onRetryRoute,
}) {
  return (
    <aside
      aria-label="Route planner"
      className="flex min-h-[300px] flex-col overflow-hidden rounded-[26px] border border-[#e5e9e2] bg-white shadow-[0_12px_36px_-28px_rgba(22,61,56,0.28)] sm:min-h-[440px]"
    >
      <div className="border-b border-[#edf0eb] px-5 py-4 sm:px-7">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#75827a]">
          Plan your visit
        </p>
        <h2 className="mt-1 text-base font-semibold tracking-tight text-[#18332e]">
          Your route
        </h2>
      </div>

      <div className="flex flex-1 flex-col gap-5 px-5 py-5 sm:px-7">
        <div>
          <p className="text-sm leading-6 text-[#748078]">
            Choose a starting point, then tap a destination marker on the map.
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              onClick={onUseCurrentLocation}
              disabled={isLocating}
              className="rounded-xl bg-[#163d38] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#24534b] disabled:cursor-wait disabled:opacity-70"
            >
              {isLocating ? 'Finding your location…' : 'Use my current location'}
            </button>
            <button
              type="button"
              onClick={onChooseOrigin}
              className="rounded-xl border border-[#dfe6dc] bg-white px-4 py-3 text-sm font-semibold text-[#18332e] transition hover:bg-[#f5f7f2]"
            >
              Choose a start point on the map
            </button>
          </div>
          <p className="mt-3 text-xs leading-5 text-[#758078]">
            When you request a route, your starting coordinates are sent to the
            public OSRM routing service. ChillSwitch does not save your location.
          </p>
        </div>

        {recommendationPanel}

        {weatherPanel}

        {simulationPanel}

        {(origin || selected) && (
          <div className="space-y-3 border-t border-[#edf0eb] pt-4">
            {origin && (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#75827a]">
                    Starting point
                  </p>
                  <p className="mt-1 text-sm font-medium text-[#18332e]">
                    {origin.label}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClearOrigin}
                  className="text-xs font-semibold text-[#478174] underline underline-offset-2"
                >
                  Clear
                </button>
              </div>
            )}
            {selected && (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#75827a]">
                    Destination
                  </p>
                  <p className="mt-1 text-sm font-medium text-[#18332e]">
                    {selected.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClearDestination}
                  className="text-xs font-semibold text-[#478174] underline underline-offset-2"
                >
                  Clear
                </button>
              </div>
            )}
          </div>
        )}

        {crowdReportPanel}

        {routeStatus === 'loading' && (
          <p role="status" className="text-sm text-[#526158]">
            Finding a driving route…
          </p>
        )}

        {route && routeStatus === 'success' && (
          <div className="rounded-2xl bg-[#f2f5ef] px-4 py-3">
            <p className="text-lg font-semibold tracking-tight text-[#18332e]">
              About {route.durationMinutes} min
            </p>
            <p className="mt-1 text-sm text-[#526158]">
              {route.distanceKm.toFixed(1)} km by road
            </p>
            <p className="mt-2 text-xs leading-5 text-[#758078]">
              OSRM estimate from mapped roads; not live traffic or navigation.
            </p>
          </div>
        )}

        {routeError && (
          <div
            role="alert"
            className="rounded-xl border border-[#f0d7cf] bg-[#fff7f4] px-4 py-3 text-sm leading-5 text-[#8b3b2c]"
          >
            <p>{routeError}</p>
            {routeStatus === 'error' && (
              <button
                type="button"
                onClick={onRetryRoute}
                className="mt-2 font-semibold underline underline-offset-2"
              >
                Try again
              </button>
            )}
          </div>
        )}

        {!selected && (
          <p className="mt-auto rounded-xl bg-[#f8faf6] px-4 py-3 text-xs leading-5 text-[#758078]">
            Routes are approximate and may not reflect current road conditions.
            The public routing demo can occasionally be unavailable.
          </p>
        )}
      </div>
    </aside>
  )
}

function CrowdReportPanel({
  destination,
  summary,
  status,
  error,
  message,
  selectedLevel,
  isSubmitting,
  currentTime,
  onSelectLevel,
  onSubmit,
}) {
  return (
    <section
      aria-label={`Crowd reports for ${destination.name}`}
      className="space-y-4 border-t border-[#edf0eb] pt-4"
    >
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#75827a]">
          Recent visitor reports
        </p>
        {status === 'loading' && (
          <p role="status" className="mt-2 text-sm text-[#526158]">
            Checking reports from the last hour…
          </p>
        )}
        {status === 'error' && (
          <p role="alert" className="mt-2 text-sm leading-5 text-[#8b3b2c]">
            {error}
          </p>
        )}
        {summary?.signalStatus === 'insufficient_reports' && (
          <div className="mt-2 rounded-xl bg-[#f8faf6] px-3 py-3">
            <p className="text-sm font-semibold text-[#18332e]">
              Not enough recent reports
            </p>
            <p className="mt-1 text-xs leading-5 text-[#758078]">
              {summary.reportCount} report
              {summary.reportCount === 1 ? '' : 's'} in the last{' '}
              {summary.windowMinutes} minutes. The map keeps its example
              baseline color until there is a clear signal.
            </p>
          </div>
        )}
        {summary?.signalStatus === 'mixed_reports' && (
          <div className="mt-2 rounded-xl bg-[#f8faf6] px-3 py-3">
            <p className="text-sm font-semibold text-[#18332e]">
              Recent reports are mixed
            </p>
            <p className="mt-1 text-xs leading-5 text-[#758078]">
              {summary.reportCount} reports in the last{' '}
              {summary.windowMinutes} minutes; no crowd level is shown.
            </p>
          </div>
        )}
        {(summary?.signalStatus === 'reported' ||
          summary?.signalStatus === 'sampled') && (
          <div className="mt-2 rounded-xl bg-[#f2f5ef] px-3 py-3">
            <p className="text-sm font-semibold text-[#18332e]">
              Recent reports suggest {summary.crowdLevel.toLowerCase()} crowds
            </p>
            <p className="mt-1 text-xs leading-5 text-[#758078]">
              {summary.reportCount} reports ·{' '}
              {formatReportFreshness(summary.latestReportAt, currentTime)}
              {summary.reportsCapped
                ? ' · based on a sample of recent reports'
                : ''}
              . Crowdsourced, not a measured visitor count.
            </p>
          </div>
        )}
      </div>

      <form className="space-y-3" onSubmit={onSubmit}>
        <fieldset disabled={isSubmitting}>
          <legend className="text-xs font-medium text-[#526158]">
            How crowded does it feel right now?
          </legend>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {crowdLevels.map((level) => (
              <button
                key={level}
                type="button"
                aria-pressed={selectedLevel === level}
                onClick={() => onSelectLevel(level)}
                className={`rounded-lg border px-1 py-2 text-[11px] font-semibold transition ${
                  selectedLevel === level
                    ? 'border-[#163d38] bg-[#edf4ec] text-[#163d38]'
                    : 'border-[#dfe6dc] bg-white text-[#526158] hover:bg-[#f8faf6]'
                }`}
              >
                {level}
              </button>
            ))}
          </div>
        </fieldset>
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-xl border border-[#dfe6dc] bg-white px-4 py-2.5 text-sm font-semibold text-[#18332e] transition hover:bg-[#f5f7f2] disabled:cursor-wait disabled:opacity-60"
        >
          {isSubmitting ? 'Sending report…' : 'Submit crowd report'}
        </button>
        {message && (
          <p role="status" className="text-xs leading-5 text-[#36745f]">
            {message}
          </p>
        )}
        <p className="text-[11px] leading-5 text-[#758078]">
          Optional and anonymous: we save the place, crowd level, and time, not
          your name or location. Reports are estimates from visitors.
        </p>
      </form>
    </section>
  )
}

function App() {
  const headerLogoRef = useRef(null)
  const [splashMounted, setSplashMounted] = useState(true)
  const [splashFinished, setSplashFinished] = useState(false)
  const handleSplashUnmount = useCallback(() => {
    setSplashMounted(false)
    setSplashFinished(true)
  }, [])
  const [selected, setSelected] = useState(null)
  const selectedDestinationId = useRef(null)
  const [reportSummary, setReportSummary] = useState(null)
  const [reportStatus, setReportStatus] = useState('idle')
  const [reportError, setReportError] = useState('')
  const [reportMessage, setReportMessage] = useState('')
  const [selectedCrowdLevel, setSelectedCrowdLevel] = useState('Yellow')
  const [isSubmittingReport, setIsSubmittingReport] = useState(false)
  const [reportRefreshCount, setReportRefreshCount] = useState(0)
  const [currentTime, setCurrentTime] = useState(() => Date.now())
  const [origin, setOrigin] = useState(null)
  const [route, setRoute] = useState(null)
  const [routeStatus, setRouteStatus] = useState('idle')
  const [routeError, setRouteError] = useState('')
  const [isLocating, setIsLocating] = useState(false)
  const [choosingOrigin, setChoosingOrigin] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const [recommendationIntent, setRecommendationIntent] = useState('')
  const [recommendationData, setRecommendationData] = useState(null)
  const [recommendationStatus, setRecommendationStatus] = useState('idle')
  const [recommendationError, setRecommendationError] = useState('')
  const [recommendationRefreshCount, setRecommendationRefreshCount] =
    useState(0)
  const [simulationState, setSimulationState] = useState(null)
  const [simulationStatus, setSimulationStatus] = useState('loading')
  const [simulationError, setSimulationError] = useState('')
  const [weatherOpen, setWeatherOpen] = useState(false)
  const [demoOpen, setDemoOpen] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    async function loadSimulationState() {
      try {
        const state = await getSimulationState(controller.signal)
        setSimulationState(state)
        setSimulationStatus('idle')
      } catch (error) {
        if (error.name === 'AbortError') {
          return
        }

        setSimulationError(
          error instanceof TypeError
            ? 'Could not reach the simulation service.'
            : error.message,
        )
        setSimulationStatus('error')
      }
    }

    loadSimulationState()
    const refreshInterval = window.setInterval(
      loadSimulationState,
      5 * 60 * 1000,
    )

    return () => {
      window.clearInterval(refreshInterval)
      controller.abort()
    }
  }, [])

  useEffect(() => {
    if (!origin) {
      return
    }

    const controller = new AbortController()

    async function loadRecommendations() {
      setRecommendationStatus('loading')
      setRecommendationError('')

      try {
        const result = await getRecommendations({
          origin,
          intent: recommendationIntent,
          excludeDestinationId: selected?.id,
          signal: controller.signal,
        })
        setRecommendationData(result)
        setRecommendationStatus('success')
      } catch (error) {
        if (error.name === 'AbortError') {
          return
        }

        setRecommendationError(
          error instanceof TypeError
            ? 'Could not reach the recommendation service. Check your connection.'
            : error.message,
        )
        setRecommendationStatus('error')
      }
    }

    loadRecommendations()

    return () => controller.abort()
  }, [
    origin,
    recommendationIntent,
    recommendationRefreshCount,
    simulationState?.activeScenario,
    simulationState?.rushDestinationId,
    simulationState?.virtualTime,
    simulationState?.weather?.syncedAt,
    simulationState?.weather?.isFresh,
    selected?.id,
  ])

  useEffect(() => {
    if (!selected) {
      return
    }

    const controller = new AbortController()

    async function loadReports() {
      try {
        const summary = await getCrowdReportSummary(
          selected.id,
          controller.signal,
        )
        setReportSummary(summary)
        setReportStatus('success')
        setCurrentTime(Date.now())
      } catch (error) {
        if (error.name === 'AbortError') {
          return
        }

        setReportError(
          error instanceof TypeError
            ? 'Could not reach the check-in service. Check your connection.'
            : error.message,
        )
        setReportStatus('error')
      }
    }

    loadReports()

    return () => controller.abort()
  }, [selected, reportRefreshCount])

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setCurrentTime(Date.now())
    }, 60_000)

    return () => window.clearInterval(intervalId)
  }, [])

  useEffect(() => {
    if (!origin || !selected) {
      return
    }

    const controller = new AbortController()

    async function loadRoute() {
      try {
        const nextRoute = await fetchDrivingRoute(
          origin,
          selected,
          controller.signal,
        )
        setRoute(nextRoute)
        setRouteStatus('success')
      } catch (error) {
        if (error.name === 'AbortError') {
          return
        }

        setRouteError(
          error instanceof TypeError
            ? 'Could not reach the public route service. Check your connection and try again.'
            : error.message,
        )
        setRouteStatus('error')
      }
    }

    loadRoute()

    return () => controller.abort()
  }, [origin, selected, retryCount])

  function handleSelectDestination(destination) {
    selectedDestinationId.current = destination.id
    setSelected(destination)
    setReportSummary(null)
    setReportStatus('loading')
    setReportError('')
    setReportMessage('')
    setReportRefreshCount((count) => count + 1)
    setRoute(null)
    setRouteError('')

    if (origin) {
      setRouteStatus('loading')
      setRetryCount((count) => count + 1)
      return
    }

    setRouteStatus('idle')
  }

  async function handleSimulationAction(action) {
    setSimulationStatus('loading')
    setSimulationError('')

    try {
      const state = await updateSimulation(
        action,
        action === 'rush' ? selected?.id : undefined,
      )
      setSimulationState((currentState) => ({
        ...state,
        weather: currentState?.weather ?? null,
      }))
      setSimulationStatus('success')
    } catch (error) {
      setSimulationError(
        error instanceof TypeError
          ? 'Could not reach the simulation service.'
          : error.message,
      )
      setSimulationStatus('error')
    }
  }

  async function handleSubmitReport(event) {
    event.preventDefault()

    if (!selected || isSubmittingReport) {
      return
    }

    const destinationId = selected.id
    const crowdLevel = selectedCrowdLevel
    setIsSubmittingReport(true)
    setReportError('')
    setReportMessage('')

    try {
      await submitCrowdReport(destinationId, crowdLevel)
      if (selectedDestinationId.current !== destinationId) {
        return
      }

      setReportMessage('Thanks — your report was submitted.')
      setReportSummary(null)
      setReportStatus('loading')
      setReportRefreshCount((count) => count + 1)
    } catch (error) {
      if (selectedDestinationId.current !== destinationId) {
        return
      }

      setReportError(
        error instanceof TypeError
          ? 'Could not reach the check-in service. Check your connection and try again.'
          : error.message,
      )
    } finally {
      setIsSubmittingReport(false)
    }
  }

  function handleSetOrigin(nextOrigin) {
    setOrigin(nextOrigin)
    setRoute(null)
    setRouteError('')
    setChoosingOrigin(false)
    setRouteStatus(selected ? 'loading' : 'idle')
  }

  function handleUseCurrentLocation() {
    setRouteError('')

    if (!navigator.geolocation) {
      setRouteError(
        'Location is not available in this browser. Choose a start point on the map instead.',
      )
      return
    }

    setIsLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        handleSetOrigin({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          label: 'Your current location',
        })
        setIsLocating(false)
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setRouteError(
            'Location permission was denied. Choose a start point on the map instead.',
          )
        } else if (error.code === error.TIMEOUT) {
          setRouteError(
            'The location request took too long. Try again or choose a start point on the map.',
          )
        } else {
          setRouteError(
            'Your location could not be determined. Choose a start point on the map instead.',
          )
        }

        setIsLocating(false)
      },
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 10_000 },
    )
  }

  function handleChooseOrigin() {
    setRouteError('')
    setChoosingOrigin(true)
  }

  return (
    <>
      <div className="redesign-app" id="top">
        <header className="redesign-topbar">
          <a ref={headerLogoRef} className={`brand-lockup${splashMounted ? ' header-logo--covered' : ''}`} href="#top" aria-label="ChillSwitch home">
            <img className="brand-lockup-desktop" src="/brand/chillswitch-logo.png" alt="ChillSwitch ? Make winter trips easy." />
            <img className="brand-lockup-star" src="/brand/chillswitch-star.svg" alt="" />
            <span className="brand-lockup-mobile">ChillSwitch</span><span className="brand-lockup-tagline">Make winter trips easy.</span>
          </a>
          <div className="topbar-actions">
            <button className="weather-pill" type="button" aria-expanded={weatherOpen} onClick={() => setWeatherOpen((open) => !open)}>
              <span aria-hidden="true">{simulationState?.weather?.current?.weatherCode != null ? getWeatherCondition(simulationState.weather.current.weatherCode) : 'Clear'}</span>
              <span>{simulationState?.weather?.current?.temperatureC != null ? `${Math.round(simulationState.weather.current.temperatureC)}\u00b0C` : 'Weather syncing'}</span>
              <span className="weather-sync">Delhi {'\u00b7'} {simulationState?.weather?.syncedAt ? `synced ${new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(simulationState.weather.syncedAt))}` : 'forecast pending'}</span>
            </button>
            {weatherOpen && <div className="weather-popover"><WeatherPanel weather={simulationState?.weather} status={simulationStatus} /><p>Open-Meteo forecast estimates can change.</p></div>}
            <button className="demo-toggle" type="button" aria-expanded={demoOpen} onClick={() => setDemoOpen((open) => !open)}><span>Demo mode</span><i aria-hidden="true" /></button>
          </div>
        </header>
        <main className="app-workspace">
          <div className={`reveal-section reveal-section--side${splashFinished ? ` reveal-section--shown reveal-section--${REVEAL_MODE}` : ''}`}>
            <RoutePanel selected={selected} origin={origin} route={route} routeStatus={routeStatus} routeError={routeError} isLocating={isLocating} currentTime={currentTime} reportSummary={reportSummary} simulationState={simulationState}
              onUseCurrentLocation={handleUseCurrentLocation} onChooseOrigin={handleChooseOrigin}
              recommendationPanel={<RecommendationPanel origin={origin} intent={recommendationIntent} status={recommendationStatus} recommendations={recommendationData?.recommendations ?? []} weatherExclusions={recommendationData?.weatherExclusions ?? []} dataNote={recommendationData?.dataNote ?? ''} error={recommendationError} onIntentChange={setRecommendationIntent} onRefresh={() => setRecommendationRefreshCount((count) => count + 1)} onSelect={handleSelectDestination} />}
              crowdReportPanel={selected && <CrowdReportPanel destination={selected} summary={reportSummary} status={reportStatus} error={reportError} message={reportMessage} selectedLevel={selectedCrowdLevel} isSubmitting={isSubmittingReport} currentTime={currentTime} onSelectLevel={setSelectedCrowdLevel} onSubmit={handleSubmitReport} />}
              onClearOrigin={() => { setOrigin(null); setRoute(null); setRouteError(''); setRouteStatus('idle'); setRecommendationData(null); setRecommendationStatus('idle'); setRecommendationError('') }}
              onClearDestination={() => { selectedDestinationId.current = null; setSelected(null); setReportSummary(null); setReportStatus('idle'); setReportError(''); setReportMessage(''); setRoute(null); setRouteError(''); setRouteStatus('idle') }}
              onClearAll={() => { setOrigin(null); selectedDestinationId.current = null; setSelected(null); setReportSummary(null); setReportStatus('idle'); setReportError(''); setReportMessage(''); setRoute(null); setRouteError(''); setRouteStatus('idle'); setRecommendationData(null); setRecommendationStatus('idle'); setRecommendationError('') }}
              onRetryRoute={() => { setRoute(null); setRouteError(''); setRouteStatus('loading'); setRetryCount((count) => count + 1) }} />
          </div>
          <div className={`reveal-section reveal-section--map${splashFinished ? ` reveal-section--shown reveal-section--${REVEAL_MODE}` : ''}`}>
            <MapPanel onSelect={handleSelectDestination} origin={origin} route={route} choosingOrigin={choosingOrigin} reportSummary={reportSummary} reportStatus={reportStatus} selectedDestinationId={selected?.id} selectedDestination={selected} currentTime={currentTime} simulationState={simulationState} onOriginSelect={handleSetOrigin} onCancelOriginSelection={() => setChoosingOrigin(false)} />
          </div>
          <div className="redesign-footer">Crowd estimates are planning guidance, not live headcounts. Check official site information before visiting.</div>
        </main>
        {demoOpen && <div className="demo-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDemoOpen(false) }}><aside className="demo-drawer" role="dialog" aria-modal="true" aria-label="Demo mode"><button className="demo-close" type="button" aria-label="Close demo mode" onClick={() => setDemoOpen(false)}>?</button><SimulationPanel state={simulationState} selected={selected} status={simulationStatus} error={simulationError} onAction={handleSimulationAction} /></aside></div>}
      </div>
      <FloatingPill splashMounted={splashMounted} />
      <SplashIntro targetRef={headerLogoRef} onUnmount={handleSplashUnmount} />
    </>
  )
}

export default App
