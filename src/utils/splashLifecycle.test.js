import assert from 'node:assert/strict'
import test from 'node:test'
import {
  scheduleSplashUnmount,
  isFloatingPillHidden,
  nextFloatingPillVisibility,
  scrollPageToTop,
  SPLASH_ANIMATION_DURATION_MS,
  SPLASH_REDUCED_MOTION_DURATION_MS,
} from './splashLifecycle.js'

test('splash unmount callback runs once when its timer completes', () => {
  let scheduledCallback
  let scheduledDelay
  let unmountCount = 0
  const timers = {
    setTimeout(callback, delay) {
      scheduledCallback = callback
      scheduledDelay = delay
      return 1
    },
    clearTimeout() {},
  }

  scheduleSplashUnmount(() => unmountCount += 1, 800, timers)
  assert.equal(scheduledDelay, 800)
  scheduledCallback()
  scheduledCallback()
  assert.equal(unmountCount, 1)
})

test('splash timing stays close to the requested duration', () => {
  assert.equal(SPLASH_ANIMATION_DURATION_MS, 2600)
  assert.equal(SPLASH_REDUCED_MOTION_DURATION_MS, 250)
})

test('floating pill follows the scroll thresholds with hysteresis', () => {
  assert.equal(nextFloatingPillVisibility(0, false), false)
  assert.equal(nextFloatingPillVisibility(140, false), false)
  assert.equal(nextFloatingPillVisibility(141, false), true)
  assert.equal(nextFloatingPillVisibility(110, true), true)
  assert.equal(nextFloatingPillVisibility(99, true), false)
})

test('floating pill stays hidden until the splash is gone', () => {
  assert.equal(isFloatingPillHidden(true, true), true)
  assert.equal(isFloatingPillHidden(true, false), false)
})

test('floating pill action scrolls smoothly or instantly by motion preference', () => {
  const calls = []
  const page = { scrollTo: (options) => calls.push(options) }
  scrollPageToTop(page)
  scrollPageToTop(page, true)
  assert.deepEqual(calls, [
    { top: 0, behavior: 'smooth' },
    { top: 0, behavior: 'instant' },
  ])
})
