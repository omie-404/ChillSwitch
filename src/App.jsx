import { useEffect, useState } from 'react'
import MapPanel from './components/MapPanel'
import { fetchDrivingRoute } from './services/routing'

function BrandMark() {
  return (
    <span
      aria-hidden="true"
      className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#163d38] text-[#d9f3c5] shadow-sm shadow-[#163d38]/20"
    >
      <svg viewBox="0 0 24 24" className="size-6 fill-current">
        <path d="m12 2.5 2.55 6.95L21.5 12l-6.95 2.55L12 21.5l-2.55-6.95L2.5 12l6.95-2.55L12 2.5Z" />
        <circle cx="12" cy="12" r="1.65" className="fill-[#163d38]" />
      </svg>
    </span>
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

function App() {
  const [selected, setSelected] = useState(null)
  const [origin, setOrigin] = useState(null)
  const [route, setRoute] = useState(null)
  const [routeStatus, setRouteStatus] = useState('idle')
  const [routeError, setRouteError] = useState('')
  const [isLocating, setIsLocating] = useState(false)
  const [choosingOrigin, setChoosingOrigin] = useState(false)
  const [retryCount, setRetryCount] = useState(0)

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
    setSelected(destination)
    setRoute(null)
    setRouteError('')

    if (origin) {
      setRouteStatus('loading')
      setRetryCount((count) => count + 1)
      return
    }

    setRouteStatus('idle')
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
    <div className="mx-auto flex min-h-screen w-full max-w-[1440px] flex-col px-5 sm:px-8 lg:px-12">
      <header className="flex items-center gap-3 border-b border-[#e5e9e2] py-5 sm:py-6">
        <BrandMark />
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.04em] text-[#163d38] sm:text-2xl">
            ChillSwitch
          </h1>
          <p className="mt-0.5 text-xs leading-5 text-[#6f7a72] sm:text-sm">
            Smarter travel. Less crowd. Better experiences.
          </p>
        </div>
      </header>

      <main className="flex-1 py-8 sm:py-11">
        <div className="mb-6 max-w-2xl sm:mb-8">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#478174]">
            Travel at your own pace
          </p>
          <h2 className="mt-2 text-[26px] font-semibold leading-tight tracking-[-0.045em] text-[#18332e] sm:text-3xl">
            Make room for a better day.
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 min-[900px]:grid-cols-[minmax(0,1.8fr)_minmax(18rem,1fr)] sm:gap-6">
          <MapPanel
            onSelect={handleSelectDestination}
            origin={origin}
            route={route}
            choosingOrigin={choosingOrigin}
            onOriginSelect={handleSetOrigin}
            onCancelOriginSelection={() => setChoosingOrigin(false)}
          />
          <RouteInspector
            selected={selected}
            origin={origin}
            route={route}
            routeStatus={routeStatus}
            routeError={routeError}
            isLocating={isLocating}
            onUseCurrentLocation={handleUseCurrentLocation}
            onChooseOrigin={handleChooseOrigin}
            onClearOrigin={() => {
              setOrigin(null)
              setRoute(null)
              setRouteError('')
              setRouteStatus('idle')
            }}
            onClearDestination={() => {
              setSelected(null)
              setRoute(null)
              setRouteError('')
              setRouteStatus('idle')
            }}
            onRetryRoute={() => {
              setRoute(null)
              setRouteError('')
              setRouteStatus('loading')
              setRetryCount((count) => count + 1)
            }}
          />
        </div>
      </main>

      <footer className="border-t border-[#e5e9e2] py-4 text-[11px] leading-relaxed text-[#758078] sm:text-xs">
        Crowd data is simulated. Baseline patterns from public sources. See README.
      </footer>
    </div>
  )
}

export default App
