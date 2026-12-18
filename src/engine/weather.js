import { weatherSettings } from '../config/weather.js'

const rainWeatherCodes = new Set([
  51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99,
])

function isValidDateTime(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function getUtcTimestamp(value) {
  const dateTime = value.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(value)
    ? value
    : `${value}Z`
  const timestamp = Date.parse(dateTime)

  if (!Number.isFinite(timestamp)) {
    throw new TypeError('Open-Meteo returned an invalid timestamp.')
  }

  return new Date(timestamp).toISOString()
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

export function normalizeWeatherSnapshot(response, syncedAt) {
  if (
    !response ||
    typeof response !== 'object' ||
    !response.current ||
    !response.hourly ||
    !Array.isArray(response.hourly.time) ||
    !Array.isArray(response.hourly.precipitation_probability) ||
    !Array.isArray(response.hourly.precipitation) ||
    !Array.isArray(response.hourly.weather_code)
  ) {
    throw new TypeError('Open-Meteo returned an incomplete forecast.')
  }

  const current = response.current
  const hourly = response.hourly
  const hourlyValues = [
    hourly.time,
    hourly.precipitation_probability,
    hourly.precipitation,
    hourly.weather_code,
  ]

  if (
    !hourlyValues.every((values) => values.length > 0) ||
    !hourlyValues.every((values) => values.length === hourly.time.length) ||
    hourly.time.length > 72 ||
    !isFiniteNumber(current.temperature_2m) ||
    !Number.isInteger(current.weather_code) ||
    !isFiniteNumber(current.relative_humidity_2m) ||
    !isFiniteNumber(current.wind_speed_10m) ||
    !isValidDateTime(syncedAt)
  ) {
    throw new TypeError('Open-Meteo returned invalid weather values.')
  }

  return {
    provider: weatherSettings.provider,
    location: weatherSettings.location,
    syncedAt: new Date(syncedAt).toISOString(),
    current: {
      time: getUtcTimestamp(current.time),
      temperatureC: current.temperature_2m,
      weatherCode: current.weather_code,
      relativeHumidity: current.relative_humidity_2m,
      windSpeedKmh: current.wind_speed_10m,
    },
    hourly: hourly.time.map((time, index) => {
      const precipitationProbability =
        hourly.precipitation_probability[index]
      const precipitationMm = hourly.precipitation[index]
      const weatherCode = hourly.weather_code[index]

      if (
        !isFiniteNumber(precipitationProbability) ||
        precipitationProbability < 0 ||
        precipitationProbability > 100 ||
        !isFiniteNumber(precipitationMm) ||
        precipitationMm < 0 ||
        !Number.isInteger(weatherCode)
      ) {
        throw new TypeError('Open-Meteo returned invalid hourly weather values.')
      }

      return {
        time: getUtcTimestamp(time),
        precipitationProbability,
        precipitationMm,
        weatherCode,
      }
    }),
  }
}

export function validateWeatherSnapshot(snapshot) {
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    snapshot.provider !== weatherSettings.provider ||
    snapshot.location !== weatherSettings.location ||
    !isValidDateTime(snapshot.syncedAt) ||
    !snapshot.current ||
    !isValidDateTime(snapshot.current.time) ||
    !isFiniteNumber(snapshot.current.temperatureC) ||
    !Number.isInteger(snapshot.current.weatherCode) ||
    !isFiniteNumber(snapshot.current.relativeHumidity) ||
    !isFiniteNumber(snapshot.current.windSpeedKmh) ||
    !Array.isArray(snapshot.hourly) ||
    snapshot.hourly.length === 0 ||
    snapshot.hourly.length > 72
  ) {
    throw new TypeError('The stored weather snapshot is invalid.')
  }

  for (const hour of snapshot.hourly) {
    if (
      !hour ||
      typeof hour !== 'object' ||
      !isValidDateTime(hour.time) ||
      !isFiniteNumber(hour.precipitationProbability) ||
      hour.precipitationProbability < 0 ||
      hour.precipitationProbability > 100 ||
      !isFiniteNumber(hour.precipitationMm) ||
      hour.precipitationMm < 0 ||
      !Number.isInteger(hour.weatherCode)
    ) {
      throw new TypeError('The stored hourly weather forecast is invalid.')
    }
  }

  return snapshot
}

export function isWeatherSnapshotFresh(snapshot, currentTime = new Date()) {
  if (
    !snapshot ||
    !(currentTime instanceof Date) ||
    !Number.isFinite(currentTime.getTime())
  ) {
    return false
  }

  const ageInHours =
    (currentTime.getTime() - Date.parse(snapshot.syncedAt)) / 3_600_000

  return ageInHours >= 0 && ageInHours <= weatherSettings.maximumForecastAgeHours
}

export function getWeatherForecastAtEta(snapshot, arrivalTime) {
  if (
    !snapshot ||
    !(arrivalTime instanceof Date) ||
    !Number.isFinite(arrivalTime.getTime())
  ) {
    return null
  }

  const etaHour = Math.floor(arrivalTime.getTime() / 3_600_000) * 3_600_000
  const forecast = snapshot.hourly.find(
    (hour) => Date.parse(hour.time) === etaHour,
  )

  return forecast ?? null
}

export function isRainForecast(forecast) {
  if (!forecast) {
    return false
  }

  return (
    forecast.precipitationProbability >=
      weatherSettings.rainProbabilityThreshold ||
    rainWeatherCodes.has(forecast.weatherCode)
  )
}

export function getWeatherCondition(weatherCode) {
  if (weatherCode === 0) {
    return 'Clear'
  }

  if ([1, 2, 3].includes(weatherCode)) {
    return 'Cloudy'
  }

  if ([45, 48].includes(weatherCode)) {
    return 'Fog'
  }

  if ([51, 53, 55, 56, 57].includes(weatherCode)) {
    return 'Drizzle'
  }

  if ([61, 63, 65, 66, 67].includes(weatherCode)) {
    return 'Rain'
  }

  if ([71, 73, 75, 77].includes(weatherCode)) {
    return 'Snow'
  }

  if ([80, 81, 82].includes(weatherCode)) {
    return 'Rain showers'
  }

  if ([85, 86].includes(weatherCode)) {
    return 'Snow showers'
  }

  if ([95, 96, 99].includes(weatherCode)) {
    return 'Thunderstorm'
  }

  return 'Condition unavailable'
}
