export const SPLASH_ANIMATION_DURATION_MS = 2600
export const SPLASH_REDUCED_MOTION_DURATION_MS = 250

export function nextFloatingPillVisibility(scrollY, currentlyVisible) {
  if (currentlyVisible) return scrollY >= 100
  return scrollY > 140
}

export function isFloatingPillHidden(visible, splashMounted) {
  return splashMounted || !visible
}

export function scrollPageToTop(page, reducedMotion = false) {
  page.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' })
}

export function scheduleSplashUnmount(unmount, delayMs, timers = globalThis) {
  let active = true
  const timerId = timers.setTimeout(() => {
    if (!active) return
    active = false
    unmount()
  }, delayMs)

  return () => {
    if (!active) return
    active = false
    timers.clearTimeout(timerId)
  }
}
