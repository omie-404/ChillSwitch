import { destinations } from './destinations.js'

export const hourlyCrowdProfiles = {
  'red-fort': [
    0, 0, 0, 0, 0, 0, 0, 6, 11, 33, 61, 83, 94, 89, 83, 72, 55, 33, 11, 0, 0, 0, 0, 0,
  ],
  'qutub-minar': [
    0, 0, 0, 0, 0, 0, 0, 4, 8, 23, 42, 58, 65, 61, 58, 50, 38, 23, 8, 0, 0, 0, 0, 0,
  ],
  'humayuns-tomb': [
    0, 0, 0, 0, 0, 0, 0, 3, 5, 16, 30, 41, 46, 44, 41, 35, 27, 16, 5, 0, 0, 0, 0, 0,
  ],
  'india-gate': [
    11, 5, 0, 0, 0, 0, 5, 16, 21, 21, 21, 21, 26, 26, 32, 42, 58, 74, 89, 100, 95, 79, 53, 26,
  ],
  'lotus-temple': [
    0, 0, 0, 0, 7, 23, 37, 40, 30, 23, 20, 20, 20, 20, 23, 27, 33, 43, 50, 40, 23, 7, 0, 0,
  ],
  akshardham: [
    0, 0, 0, 0, 0, 0, 0, 4, 8, 25, 46, 62, 71, 66, 62, 54, 42, 25, 8, 0, 0, 0, 0, 0,
  ],
  'jama-masjid': [
    0, 0, 0, 0, 8, 27, 43, 47, 35, 27, 23, 23, 23, 23, 27, 31, 39, 50, 58, 47, 27, 8, 0, 0,
  ],
  'bangla-sahib': [
    0, 0, 0, 0, 9, 31, 49, 53, 40, 31, 27, 27, 27, 27, 31, 35, 44, 58, 66, 53, 31, 9, 0, 0,
  ],
  'jantar-mantar': [
    0, 0, 0, 0, 0, 0, 0, 2, 3, 10, 18, 25, 28, 27, 25, 22, 17, 10, 3, 0, 0, 0, 0, 0,
  ],
  'raj-ghat': [
    0, 0, 0, 0, 0, 4, 14, 21, 19, 14, 10, 8, 8, 10, 14, 19, 23, 17, 8, 2, 0, 0, 0, 0,
  ],
  'lodhi-gardens': [
    0, 0, 0, 0, 0, 7, 23, 37, 33, 23, 17, 13, 13, 17, 23, 33, 40, 30, 13, 3, 0, 0, 0, 0,
  ],
  'hauz-khas': [
    7, 3, 0, 0, 0, 0, 3, 10, 13, 13, 13, 13, 17, 17, 20, 27, 37, 47, 57, 63, 60, 50, 33, 17,
  ],
  'chandni-chowk': [
    0, 0, 0, 0, 0, 0, 0, 0, 11, 26, 47, 63, 74, 79, 79, 84, 89, 95, 89, 74, 47, 16, 0, 0,
  ],
  'connaught-place': [
    0, 0, 0, 0, 0, 0, 0, 0, 9, 24, 42, 57, 66, 71, 71, 75, 80, 85, 80, 66, 42, 14, 0, 0,
  ],
  'dilli-haat': [
    0, 0, 0, 0, 0, 0, 0, 0, 6, 14, 25, 33, 39, 42, 42, 44, 47, 50, 47, 39, 25, 8, 0, 0,
  ],
  'national-museum': [
    0, 0, 0, 0, 0, 0, 0, 2, 4, 12, 21, 29, 33, 31, 29, 25, 19, 12, 4, 0, 0, 0, 0, 0,
  ],
  'garden-five-senses': [
    0, 0, 0, 0, 0, 5, 17, 27, 25, 17, 12, 10, 10, 12, 17, 25, 30, 22, 10, 2, 0, 0, 0, 0,
  ],
  'rail-museum': [
    0, 0, 0, 0, 0, 0, 0, 2, 3, 10, 18, 25, 28, 27, 25, 22, 17, 10, 3, 0, 0, 0, 0, 0,
  ],
}

export function getDelhiHour(date = new Date()) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
    throw new TypeError('Provide a valid date to get the Delhi hour.')
  }

  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
    .find((part) => part.type === 'hour')
    .value

  return Number(hour)
}

export function getHourlyCrowdScore(destinationId, hour) {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
    throw new RangeError('Hour must be an integer between 0 and 23.')
  }

  const profile = hourlyCrowdProfiles[destinationId]

  if (!profile) {
    throw new RangeError(`No hourly crowd profile exists for ${destinationId}.`)
  }

  return profile[hour]
}

export function validateHourlyCrowdProfiles() {
  const destinationIds = destinations.map(({ id }) => id)
  const profileIds = Object.keys(hourlyCrowdProfiles)

  if (
    destinationIds.length !== profileIds.length ||
    destinationIds.some((id) => !hourlyCrowdProfiles[id])
  ) {
    throw new Error('Hourly crowd profiles must match all destinations.')
  }

  for (const [destinationId, scores] of Object.entries(hourlyCrowdProfiles)) {
    if (
      scores.length !== 24 ||
      scores.some(
        (score) =>
          !Number.isInteger(score) || score < 0 || score > 100,
      )
    ) {
      throw new RangeError(
        `${destinationId} must have 24 hourly scores between 0 and 100.`,
      )
    }
  }
}
