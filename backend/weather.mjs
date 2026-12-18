import { weatherSettings } from '../src/config/weather.js'
import { normalizeWeatherSnapshot } from '../src/engine/weather.js'

const weatherUrl = new URL('https://api.open-meteo.com/v1/forecast')
weatherUrl.searchParams.set('latitude', String(weatherSettings.latitude))
weatherUrl.searchParams.set('longitude', String(weatherSettings.longitude))
weatherUrl.searchParams.set('current', 'temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m')
weatherUrl.searchParams.set('hourly', 'precipitation_probability,precipitation,weather_code')
weatherUrl.searchParams.set('forecast_days', '2')
weatherUrl.searchParams.set('timezone', 'UTC')

export function createWeatherFetcher({
  fetchImpl = fetch,
  now = () => new Date(),
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('A weather fetch function is required.')
  }

  return async function fetchWeather() {
    const response = await fetchImpl(weatherUrl, {
      signal: AbortSignal.timeout(8_000),
    })

    if (!response.ok) {
      throw new Error(
        `Open-Meteo weather request failed with status ${response.status}.`,
      )
    }

    let data

    try {
      data = await response.json()
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new Error('Open-Meteo returned invalid JSON.')
      }

      throw error
    }

    return normalizeWeatherSnapshot(data, now().toISOString())
  }
}
