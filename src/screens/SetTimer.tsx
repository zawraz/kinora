import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { formatClock } from '../lib/endurance'
import { heldMsOf, READY_SECONDS, type Hold } from '../lib/hold'
import { REST_ICON } from '../lib/quantityIcons'
import { isRestJustOver, restLeftAt, type Rest } from '../lib/rest'
import { playSound } from '../lib/timerSounds'
import { useNow } from '../lib/useRun'
import { useWakeLock } from '../lib/useWakeLock'

/** How wide a clock is, in `em`: its digits are equally wide, and the colon is half of one. */
const widthOf = (clock: string) => [...clock].reduce((sum, each) => sum + (each === ':' ? 0.36 : 0.7), 0)

/** The last seconds of a rest can be heard, each once. */
function useRestBeeps(left: number) {
  const before = useRef(left)
  useEffect(() => {
    if (before.current === left) return
    before.current = left
    if (left > 0 && left <= 3) playSound('beep')
  }, [left])
}

/**
 * The rest runs down in the place of the rulers. `onOver` comes once, when it ends with the client there;
 * otherwise it stands at 0:00 until they say that they are back.
 */
export function RestTimer({ rest, next, onOver }: { rest: Rest; next: string; onOver: () => void }) {
  const { t } = useTranslation()
  const now = useNow()
  const left = restLeftAt(rest, now)
  useWakeLock(left > 0)
  useRestBeeps(left)
  const isToldOver = useRef(false)
  useEffect(() => {
    if (isToldOver.current || document.hidden || !isRestJustOver(rest, now)) return
    isToldOver.current = true
    onOver()
  })
  const clock = formatClock(left)
  const Icon = REST_ICON
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 pt-2 md:gap-4 md:pt-3 tight:gap-2 tight:pt-0">
      <p className="flex flex-none items-center justify-center gap-2 text-2xl font-extrabold md:text-3xl short:text-xl tight:hidden">
        <Icon aria-hidden className="size-6 md:size-7 short:size-5" />
        {t('workout.rest')}
      </p>
      <div className="@container-size flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <span
          role="timer"
          aria-label={t('workout.restLeft')}
          style={{ fontSize: `min(${100 / widthOf(clock)}cqw, 128cqh)` }}
          className="leading-[0.76] font-extrabold whitespace-nowrap tabular-nums"
        >
          {clock}
        </span>
      </div>
      <span aria-hidden className="flex h-5 flex-none border-3 border-ink bg-white">
        <span className="bg-ink" style={{ width: `${100 - (100 * left) / rest.seconds}%` }} />
      </span>
      <p className="flex-none text-center text-xl font-semibold short:text-lg tight:leading-6">
        {/* On the lowest windows here, so that the clock keeps its size. */}
        <strong className="hidden font-extrabold tight:inline">{t('workout.rest')} · </strong>
        {next}
      </p>
    </div>
  )
}

/** The same in one line, over the rulers of a set that is being corrected meanwhile. */
export function RestStrip({ rest }: { rest: Rest }) {
  const { t } = useTranslation()
  const left = restLeftAt(rest, useNow())
  useWakeLock(left > 0)
  useRestBeeps(left)
  const Icon = REST_ICON
  return (
    <div className="flex flex-none items-center gap-3 border-2 border-ink bg-panel px-4 py-2 short:py-1 tight:py-0">
      <Icon aria-hidden className="size-6 flex-none" />
      <strong className="flex-1 md:text-lg">{t('workout.rest')}</strong>
      <span role="timer" aria-label={t('workout.restLeft')} className="text-3xl font-extrabold tabular-nums md:text-4xl short:text-2xl">
        {formatClock(left)}
      </span>
    </div>
  )
}

/** Counts 3, 2, 1, then the time down, in the place of the rulers. */
export function SetTimer({ hold, onEnd }: { hold: Hold; onEnd: () => void }) {
  const { t } = useTranslation()
  const now = useNow()
  const isPaused = hold.tappedAt === null
  useWakeLock(!isPaused)
  // The last tick may be from just before the tap.
  const passed = hold.tappedAt === null ? 0 : Math.max(0, now - hold.tappedAt) / 1000
  const isReady = !isPaused && passed < READY_SECONDS
  const ready = Math.ceil(READY_SECONDS - passed)
  const left = Math.max(0, Math.ceil(hold.seconds - heldMsOf(hold, now) / 1000))
  const before = useRef('')
  useEffect(() => {
    const at = isPaused ? 'paused' : isReady ? `ready:${ready}` : `on:${left}`
    if (before.current === at) return
    const wasReady = before.current.startsWith('ready')
    before.current = at
    if (isPaused) return
    if (!isReady && wasReady) playSound('start')
    else if (!isReady && left === 0) {
      playSound('end')
      onEnd()
    } else if (isReady || left <= 3) playSound('beep')
  })
  const clock = isReady ? String(ready) : formatClock(left)
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 pt-2 md:gap-4 md:pt-3 tight:gap-2 tight:pt-0">
      {/* As large as the space on the card allows, whichever of its sides is the limit. A line is higher
          than its digits, which must not make the card smaller. */}
      <div className="@container-size flex min-h-0 flex-1 items-center overflow-hidden justify-center">
        <span
          role="timer"
          aria-label={t('endurance.timeLeft')}
          style={{ fontSize: `min(${100 / widthOf(clock)}cqw, 128cqh)` }}
          className="leading-[0.76] font-extrabold whitespace-nowrap tabular-nums"
        >
          {clock}
        </span>
      </div>
      <span aria-hidden className="flex h-5 flex-none border-3 border-ink bg-white">
        <span className="bg-ink" style={{ width: `${100 - (100 * left) / hold.seconds}%` }} />
      </span>
      <p className="flex-none text-center text-xl font-semibold short:text-lg">
        {t(isReady ? 'workout.getReady' : 'workout.timeOf', { time: formatClock(hold.seconds) })}
      </p>
    </div>
  )
}
