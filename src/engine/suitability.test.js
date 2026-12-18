import assert from 'node:assert/strict'
import test from 'node:test'
import { getTimes } from 'suncalc'
import { destinations } from '../data/destinations.js'
import {
  evaluateSuitability,
  getArrivalTime,
} from './suitability.js'

function findDestination(id) {
  return destinations.find((destination) => destination.id === id)
}

test('allows arrival during verified visiting hours and reports category fit', () => {
  const result = evaluateSuitability(findDestination('akshardham'), {
    arrivalTime: new Date('2026-12-22T06:00:00.000Z'),
    intent: 'historical',
  })

  assert.equal(result.availability, 'open')
  assert.equal(result.canVisitNow, true)
  assert.equal(result.score, 40)
  assert.match(result.categoryFit.reason, /may not fit the historical/)
  assert.ok(result.sunset instanceof Date)
})

test('marks arrival before opening as go later, not visit now', () => {
  const result = evaluateSuitability(findDestination('akshardham'), {
    arrivalTime: new Date('2026-12-22T03:30:00.000Z'),
  })

  assert.equal(result.availability, 'not_open_yet')
  assert.equal(result.canVisitNow, false)
  assert.match(result.hardGates[0], /opens after the arrival time/)
})

test('blocks arrival on a verified closed day and at or after closing', () => {
  const closedDay = evaluateSuitability(findDestination('akshardham'), {
    arrivalTime: new Date('2026-12-21T06:00:00.000Z'),
  })
  const afterClosing = evaluateSuitability(findDestination('national-museum'), {
    arrivalTime: new Date('2026-12-22T12:30:00.000Z'),
  })

  assert.equal(closedDay.availability, 'closed')
  assert.match(closedDay.hardGates[0], /closed on Monday/)
  assert.equal(afterClosing.availability, 'closed')
  assert.equal(afterClosing.canVisitNow, false)
})

test('blocks arrival after the last-entry time even if closing is later', () => {
  const destination = {
    ...findDestination('akshardham'),
    visitingHours: {
      ...findDestination('akshardham').visitingHours,
      lastEntry: '5:00 PM',
    },
  }
  const result = evaluateSuitability(destination, {
    arrivalTime: new Date('2026-12-22T11:31:00.000Z'),
  })

  assert.equal(result.availability, 'closed')
  assert.equal(result.canVisitNow, false)
  assert.match(result.hardGates[0], /last-entry time has passed/)
})

test('flags holiday closure limitations instead of assuming a holiday calendar', () => {
  const result = evaluateSuitability(findDestination('national-museum'), {
    arrivalTime: new Date('2026-12-22T06:00:00.000Z'),
  })

  assert.equal(result.availability, 'open')
  assert.equal(result.canVisitNow, true)
  assert.ok(
    result.reasons.some((reason) => reason.includes('Special holiday closures')),
  )
})

test('does not assume destinations with unverified hours are open or closed', () => {
  for (const id of ['red-fort', 'qutub-minar', 'bangla-sahib']) {
    const result = evaluateSuitability(findDestination(id), {
      arrivalTime: new Date('2026-12-22T06:00:00.000Z'),
    })

    assert.equal(result.availability, 'hours_unverified')
    assert.equal(result.canVisitNow, false)
    assert.deepEqual(result.hardGates, [])
    assert.ok(result.reasons.includes('Hours not verified; open status is unknown.'))
  }
})

test('applies the sunset hard gate only to explicitly daylight-required places', () => {
  const destination = {
    ...findDestination('red-fort'),
    daylightRequirement: 'required',
    visitingHours: {
      status: 'verified',
      opensAt: '12:00 AM',
      closesAt: '11:59 PM',
      closedDays: [],
    },
  }
  const arrivalTime = new Date('2026-12-22T18:00:00.000Z')
  const result = evaluateSuitability(destination, { arrivalTime })

  assert.ok(arrivalTime > getTimes(arrivalTime, destination.lat, destination.lng, 0, 330).sunset)
  assert.equal(result.availability, 'closed')
  assert.equal(result.canVisitNow, false)
  assert.ok(result.hardGates.some((reason) => reason.includes('sunset is before arrival')))
})

test('blocks an explicitly daylight-required place before sunrise', () => {
  const destination = {
    ...findDestination('red-fort'),
    daylightRequirement: 'required',
    visitingHours: {
      status: 'verified',
      opensAt: '12:00 AM',
      closesAt: '11:59 PM',
      closedDays: [],
    },
  }
  const result = evaluateSuitability(destination, {
    arrivalTime: new Date('2026-12-22T00:00:00.000Z'),
  })

  assert.equal(result.availability, 'closed')
  assert.ok(result.hardGates.some((reason) => reason.includes('sunrise is after arrival')))
})

test('scores destination categories against the selected visit intent', () => {
  const result = evaluateSuitability(findDestination('lodhi-gardens'), {
    arrivalTime: new Date('2026-12-22T06:00:00.000Z'),
    intent: 'peaceful',
  })

  assert.equal(result.score, 100)
  assert.match(result.categoryFit.reason, /fits the peaceful/)
})

test('calculates route arrival time and validates its inputs', () => {
  const departureTime = new Date('2026-12-22T18:00:00.000Z')

  assert.equal(
    getArrivalTime(departureTime, 90).toISOString(),
    '2026-12-22T19:30:00.000Z',
  )
  assert.throws(() => getArrivalTime(departureTime, -1), {
    name: 'RangeError',
  })
  assert.throws(() => getArrivalTime(new Date('invalid'), 5), {
    name: 'TypeError',
  })
})

test('rejects unknown intents and invalid daylight metadata', () => {
  const destination = findDestination('red-fort')

  assert.throws(
    () =>
      evaluateSuitability(destination, {
        arrivalTime: new Date('2026-12-22T06:00:00.000Z'),
        intent: 'unknown',
      }),
    { name: 'TypeError' },
  )
  assert.throws(
    () =>
      evaluateSuitability(
        { ...destination, daylightRequirement: 'sometimes' },
        { arrivalTime: new Date('2026-12-22T06:00:00.000Z') },
      ),
    { name: 'TypeError' },
  )
})
