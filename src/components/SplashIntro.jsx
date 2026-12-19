import { useEffect, useRef, useState } from 'react'
import {
  scheduleSplashUnmount,
  SPLASH_ANIMATION_DURATION_MS,
  SPLASH_REDUCED_MOTION_DURATION_MS,
} from '../utils/splashLifecycle'

export const SPLASH_MODE = 'always'
const SESSION_KEY = 'chillswitch:splash-played'
const BRAND_PATH = '/brand'

function shouldShowSplash() {
  if (SPLASH_MODE === 'always') return true
  try {
    if (window.sessionStorage.getItem(SESSION_KEY)) return false
    window.sessionStorage.setItem(SESSION_KEY, 'true')
  } catch {
    return true
  }
  return true
}

export default function SplashIntro({ targetRef, onUnmount }) {
  const [mounted, setMounted] = useState(shouldShowSplash)
  const [playing, setPlaying] = useState(false)
  const [fading, setFading] = useState(false)
  const lockupRef = useRef(null)
  const finishedRef = useRef(false)
  const timersRef = useRef([])
  const animationsRef = useRef([])
  const notifiedRef = useRef(false)
  const notifyUnmount = () => {
    if (notifiedRef.current) return
    notifiedRef.current = true
    onUnmount?.()
  }

  useEffect(() => {
    if (!mounted) {
      notifyUnmount()
      return undefined
    }
    let cancelled = false

    function schedule(callback, delayMs) {
      const cancel = scheduleSplashUnmount(callback, delayMs, window)
      timersRef.current.push(cancel)
      return cancel
    }

    function clearTimers() {
      timersRef.current.forEach((cancel) => cancel())
      timersRef.current = []
    }

    function skipSplash() {
      if (finishedRef.current) return
      finishedRef.current = true
      clearTimers()
      animationsRef.current.forEach((animation) => animation.cancel())
      setFading(true)
      schedule(() => {
        setMounted(false)
        notifyUnmount()
      }, 180)
    }

    document.addEventListener('keydown', skipSplash, true)
    document.addEventListener('pointerdown', skipSplash, true)

    async function startSplash() {
      try {
        await document.fonts?.ready
        await targetRef.current?.decode?.()
      } catch {
        // The dimensions are CSS-defined, so the motion can continue if decode fails.
      }
      if (cancelled) return

      targetRef.current?.getBoundingClientRect()
      setPlaying(true)
      const reducedMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches

      if (reducedMotion) {
        schedule(() => {
          if (finishedRef.current) return
          finishedRef.current = true
          setFading(true)
          schedule(() => {
            setMounted(false)
            notifyUnmount()
          }, 200)
        }, SPLASH_REDUCED_MOTION_DURATION_MS)
        return
      }

      schedule(() => {
        if (cancelled || finishedRef.current) return
        finishedRef.current = true
        const lockup = lockupRef.current
        const target = targetRef.current
        if (lockup && target && typeof lockup.animate === 'function') {
          const sourceRect = lockup.getBoundingClientRect()
          const targetRect = target.getBoundingClientRect()
          const scale = targetRect.width / sourceRect.width
          const translateX =
            targetRect.left + targetRect.width / 2 -
            (sourceRect.left + sourceRect.width / 2)
          const translateY =
            targetRect.top + targetRect.height / 2 -
            (sourceRect.top + sourceRect.height / 2)
          animationsRef.current.push(
            lockup.animate(
              [
                { transform: 'translate(0px, 0px) scale(1)' },
                {
                  transform: `translate(${translateX}px, ${translateY}px) scale(${scale})`,
                },
              ],
              {
                duration: SPLASH_ANIMATION_DURATION_MS - 1800,
                easing: 'cubic-bezier(0.2,0.8,0.2,1)',
                fill: 'forwards',
              },
            ),
          )
        }
        setFading(true)
        schedule(
          () => {
            setMounted(false)
            notifyUnmount()
          },
          SPLASH_ANIMATION_DURATION_MS - 1800,
        )
      }, 1800)
    }

    startSplash()

    return () => {
      cancelled = true
      clearTimers()
      animationsRef.current.forEach((animation) => animation.cancel())
      document.removeEventListener('keydown', skipSplash, true)
      document.removeEventListener('pointerdown', skipSplash, true)
    }
  }, [mounted, targetRef])

  if (!mounted) return null

  return (
    <div
      aria-hidden="true"
      className={`splash-overlay${playing ? ' splash-overlay--playing' : ''}${fading ? ' splash-overlay--fading' : ''}`}
    >
      <div className="splash-lockup-position">
        <div className="splash-lockup" ref={lockupRef}>
          <span className="splash-brand-box">
            <img
              className="splash-star"
              src={`${BRAND_PATH}/chillswitch-star.svg`}
              alt=""
            />
          </span>
          <span className="splash-wordmark-mask">
            <img
              className="splash-wordmark"
              src={`${BRAND_PATH}/chillswitch-wordmark.png`}
              alt=""
            />
          </span>
          <span className="splash-tagline-mask">
            <span className="splash-tagline">Make winter trips easy.</span>
          </span>
        </div>
      </div>
    </div>
  )
}
