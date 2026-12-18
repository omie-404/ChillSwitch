import { getWeatherCondition } from '../engine/weather.js'
import { weatherSettings } from '../config/weather.js'

function formatDelhiTime(value) {
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value))
}

function WeatherPanel({ weather, status }) {
  const forecastIsFresh = weather?.isFresh === true
  let freshnessLabel = 'Waiting for first hourly sync'

  if (forecastIsFresh) {
    freshnessLabel = `Forecast synced ${formatDelhiTime(weather.syncedAt)}`
  } else if (weather?.syncedAt) {
    freshnessLabel = `Forecast may be stale · last synced ${formatDelhiTime(weather.syncedAt)}`
  } else if (status === 'error') {
    freshnessLabel = 'Weather snapshot could not be loaded'
  }

  return (
    <section
      aria-label="Delhi weather forecast"
      className="space-y-2 border-t border-[#edf0eb] pt-4"
    >
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#75827a]">
          Weather forecast
        </p>
        <h3 className="mt-1 text-sm font-semibold text-[#18332e]">
          Delhi conditions
        </h3>
      </div>

      {weather?.current ? (
        <div className="rounded-xl bg-[#f4f8fb] px-3 py-3">
          <p className="text-sm font-semibold text-[#294a63]">
            {getWeatherCondition(weather.current.weatherCode)} ·{' '}
            {Math.round(weather.current.temperatureC)}°C
          </p>
          <p className="mt-1 text-xs text-[#526b7c]">{freshnessLabel}</p>
        </div>
      ) : (
        <p className="rounded-xl bg-[#f8faf6] px-3 py-3 text-xs leading-5 text-[#758078]">
          {status === 'error'
            ? 'Weather is unknown. Weather-sensitive places are not filtered without a fresh forecast.'
            : 'No weather snapshot is stored yet. The hourly forecast will appear after the scheduled sync.'}
        </p>
      )}

      <p className="text-[11px] leading-5 text-[#758078]">
        Forecast estimates can change. Source:{' '}
        <a
          href={weatherSettings.providerUrl}
          target="_blank"
          rel="noreferrer"
          className="font-medium underline underline-offset-2"
        >
          Open-Meteo
        </a>
        .
      </p>
    </section>
  )
}

export default WeatherPanel
