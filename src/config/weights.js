export const crowdWeights = {
  profile: 0.6,
  reports: 0.3,
  external: 0.1,
}

export const crowdLevelScores = {
  Green: 12.5,
  Yellow: 37.5,
  Orange: 62.5,
  Red: 87.5,
}

export const crowdScoreLimits = {
  minimum: 0,
  maximum: 100,
}

export const crowdScoreThresholds = {
  yellow: 25,
  orange: 50,
  red: 75,
}

export const crowdConfidenceThresholds = {
  minimumReportsForMedium: 3,
  minimumReportsForHigh: 10,
  agreementForMedium: 0.5,
  agreementForHigh: 0.7,
}

export const suitabilityWeights = {
  categoryFit: 1,
}

export const categoryFitScores = {
  match: 100,
  neutral: 40,
  noIntent: 50,
}

export const intentCategories = {
  peaceful: ['Park', 'Memorial', 'Religious'],
  historical: ['Heritage', 'Monument', 'Memorial', 'Museum'],
  shopping: ['Market', 'Urban'],
  evening: ['Monument', 'Urban', 'Market', 'Park'],
}

export const recommendationWeights = {
  crowd: 0.4,
  suitability: 0.6,
}

export const recommendationSettings = {
  resultLimit: 3,
  lowCrowdThreshold: 25,
}
