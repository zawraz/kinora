import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { formatClock } from '../lib/endurance'
import { heldMsOf, READY_SECONDS, type Hold } from '../lib/hold'
import { playSound } from '../lib/timerSounds'
import { useNow } from '../lib/useRun'
import { useWakeLock } from '../lib/useWakeLock'

/** How wide a clock is, in `em`: its digits are equally wide, and the colon is half of one. */
const widthOf = (clock: string) => [...clock].reduce((sum, each) => sum + (each === ':' ? 0.36 : 0.7), 0)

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
