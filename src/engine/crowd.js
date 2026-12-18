import {
  crowdConfidenceThresholds,
  crowdLevelScores,
  crowdScoreLimits,
  crowdScoreThresholds,
  crowdWeights,
} from '../config/weights.js'

const reportSignalStatuses = [
  'reported',
  'mixed_reports',
  'insufficient_reports',
  'sampled',
]

function validateScore(value, name) {
  if (
    !Number.isFinite(value) ||
    value < crowdScoreLimits.minimum ||
    value > crowdScoreLimits.maximum
  ) {
    throw new RangeError(
      `${name} must be between ${crowdScoreLimits.minimum} and ${crowdScoreLimits.maximum}.`,
    )
  }
}

function validateReportSummary(reportSummary) {
  if (
    !Number.isInteger(reportSummary.reportCount) ||
    reportSummary.reportCount < 0 ||
    !reportSummary.counts ||
    !reportSignalStatuses.includes(reportSummary.signalStatus) ||
    typeof reportSummary.reportsCapped !== 'boolean'
  ) {
    throw new TypeError('The visitor report summary is invalid.')
  }

  let totalCount = 0

  for (const level of Object.keys(crowdLevelScores)) {
    const count = reportSummary.counts[level]

    if (!Number.isInteger(count) || count < 0) {
      throw new TypeError('Visitor report counts must be non-negative integers.')
    }

    totalCount += count
  }

  if (totalCount !== reportSummary.reportCount) {
    throw new TypeError('Visitor report counts must add up to reportCount.')
  }
}

function getReportScore(reportSummary) {
  let weightedTotal = 0

  for (const [level, score] of Object.entries(crowdLevelScores)) {
    weightedTotal += reportSummary.counts[level] * score
  }

  return weightedTotal / reportSummary.reportCount
}

function getReportConfidence(reportSummary, hasExternalSignal) {
  if (!reportSummary || reportSummary.reportCount === 0) {
    return {
      level: 'low',
      reason: hasExternalSignal
        ? 'No recent visitor reports; supporting estimates are not validated.'
        : 'Only an estimated demand profile is available.',
    }
  }

  const { reportCount, counts, signalStatus } = reportSummary

  if (
    reportCount < crowdConfidenceThresholds.minimumReportsForMedium ||
    !['reported', 'sampled'].includes(signalStatus)
  ) {
    return {
      level: 'low',
      reason: `${reportCount} recent report${reportCount === 1 ? '' : 's'} do not provide enough clear evidence.`,
    }
  }

  const highestCount = Math.max(...Object.values(counts))
  const agreement = highestCount / reportCount

  if (
    reportCount >= crowdConfidenceThresholds.minimumReportsForHigh &&
    agreement >= crowdConfidenceThresholds.agreementForHigh
  ) {
    return {
      level: 'high',
      reason: `${reportCount} recent reports show strong agreement.`,
    }
  }

  if (agreement > crowdConfidenceThresholds.agreementForMedium) {
    return {
      level: 'medium',
      reason: `${reportCount} recent reports show some agreement.`,
    }
  }

  return {
    level: 'low',
    reason: 'Recent visitor reports do not show clear agreement.',
  }
}

export function getCrowdLevel(score) {
  validateScore(score, 'score')

  if (score >= crowdScoreThresholds.red) {
    return 'Red'
  }

  if (score >= crowdScoreThresholds.orange) {
    return 'Orange'
  }

  if (score >= crowdScoreThresholds.yellow) {
    return 'Yellow'
  }

  return 'Green'
}

export function estimateCrowd({
  historicalScore,
  reportSummary = null,
  externalScore = null,
} = {}) {
  validateScore(historicalScore, 'historicalScore')

  if (externalScore !== null) {
    validateScore(externalScore, 'externalScore')
  }

  if (reportSummary !== null) {
    validateReportSummary(reportSummary)
  }

  const inputs = [
    { name: 'profile', score: historicalScore },
    {
      name: 'reports',
      score:
        reportSummary && reportSummary.reportCount > 0
          ? getReportScore(reportSummary)
          : null,
    },
    { name: 'external', score: externalScore },
  ].filter(({ score }) => score !== null)
  const activeWeight = inputs.reduce(
    (total, input) => total + crowdWeights[input.name],
    0,
  )
  const weightedScore = inputs.reduce(
    (total, input) =>
      total + input.score * (crowdWeights[input.name] / activeWeight),
    0,
  )
  const reasons = [`Estimated demand profile: ${historicalScore}/100.`]

  if (reportSummary?.reportCount > 0) {
    reasons.push(
      `Recent visitor reports: ${reportSummary.reportCount} reports, estimated score ${getReportScore(reportSummary)}/100.`,
    )
  }

  if (externalScore !== null) {
    reasons.push(`External signals: estimated crowd score ${externalScore}/100.`)
  }

  const confidence = getReportConfidence(
    reportSummary,
    externalScore !== null,
  )

  return {
    score: Math.round(weightedScore),
    confidence,
    reasons,
  }
}
