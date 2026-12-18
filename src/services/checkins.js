const apiBaseUrl =
  'https://3njt0g1045.execute-api.ap-south-1.amazonaws.com'
const crowdLevels = ['Green', 'Yellow', 'Orange', 'Red']
const reportStatuses = [
  'reported',
  'mixed_reports',
  'insufficient_reports',
  'sampled',
]

async function requestJson(url, options) {
  const response = await fetch(url, options)
  let data

  try {
    data = await response.json()
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('The check-in service returned an invalid response.')
    }

    throw error
  }

  if (!response.ok) {
    throw new Error(data?.error || 'The check-in request could not be completed.')
  }

  return data
}

function isValidSummary(summary, placeId) {
  const countsAreValid =
    summary?.counts &&
    typeof summary.counts === 'object' &&
    Object.keys(summary.counts).length === crowdLevels.length &&
    crowdLevels.every(
      (level) =>
        Number.isInteger(summary.counts[level]) && summary.counts[level] >= 0,
    ) &&
    crowdLevels.reduce((total, level) => total + summary.counts[level], 0) ===
      summary.reportCount

  return (
    summary?.placeId === placeId &&
    Number.isInteger(summary.reportCount) &&
    summary.reportCount >= 0 &&
    typeof summary.reportsCapped === 'boolean' &&
    countsAreValid &&
    Number.isInteger(summary.windowMinutes) &&
    summary.windowMinutes > 0 &&
    reportStatuses.includes(summary.signalStatus) &&
    (summary.crowdLevel === null || crowdLevels.includes(summary.crowdLevel)) &&
    (summary.latestReportAt === null ||
      (typeof summary.latestReportAt === 'string' &&
        Number.isFinite(Date.parse(summary.latestReportAt))))
  )
}

export async function getCrowdReportSummary(placeId, signal) {
  if (typeof placeId !== 'string' || !placeId) {
    throw new TypeError('Choose a destination before loading its reports.')
  }

  const url = new URL(`${apiBaseUrl}/checkins`)
  url.searchParams.set('placeId', placeId)

  const summary = await requestJson(url, { signal })

  if (!isValidSummary(summary, placeId)) {
    throw new Error('The check-in service returned an invalid summary.')
  }

  return summary
}

export async function submitCrowdReport(placeId, crowdLevel) {
  if (typeof placeId !== 'string' || !placeId) {
    throw new TypeError('Choose a destination before submitting a report.')
  }

  if (!crowdLevels.includes(crowdLevel)) {
    throw new TypeError('Choose one of the available crowd levels.')
  }

  const result = await requestJson(`${apiBaseUrl}/checkins`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ placeId, crowdLevel }),
  })

  if (
    result?.placeId !== placeId ||
    result?.crowdLevel !== crowdLevel ||
    typeof result.reportedAt !== 'string' ||
    !Number.isFinite(Date.parse(result.reportedAt))
  ) {
    throw new Error('The check-in service returned an invalid confirmation.')
  }

  return result
}

export function formatReportFreshness(reportedAt, now = Date.now()) {
  const reportTime = Date.parse(reportedAt)

  if (!Number.isFinite(reportTime)) {
    return 'Report time unavailable'
  }

  const ageInMinutes = Math.max(0, Math.floor((now - reportTime) / 60_000))

  if (ageInMinutes === 0) {
    return 'Just reported'
  }

  if (ageInMinutes < 60) {
    return `Latest report ${ageInMinutes} min ago`
  }

  const ageInHours = Math.floor(ageInMinutes / 60)
  return `Latest report ${ageInHours} hr ago`
}
