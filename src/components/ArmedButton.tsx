import { useLayoutEffect, useRef } from 'react'
import { ARMED_TO_READ, useArmed } from '../lib/armed'
import { Button } from './Button'
import { TimeLeft } from './TimeLeft'

/**
 * Acts only on a second press within the time to read what it will do; after that it disarms. With `hint`,
 * that text shows in between. The hint is above the button, which stays where it is: a sheet grows upwards,
 * and one that can't grow any more is scrolled as far as the button would move. Only for sheets.
 */
export function ArmedButton({
  label,
  armedLabel,
  hint,
  look = 'quiet',
  keepsSize = false,
  className = '',
  disabled,
  onFire,
}: {
  label: string
  armedLabel: string
  /** What the second press will do, if that isn't on the screen all the time. */
  hint?: string
  /** Until the first press; then it is dark. */
  look?: 'dark' | 'quiet'
  /** Always large enough for `armedLabel`, so that nothing beside or below it moves. */
  keepsSize?: boolean
  className?: string
  disabled: boolean
  onFire: () => void
}) {
  const { isArmed, press, onKeyDown, time } = useArmed(onFire, ARMED_TO_READ)
  const button = useRef<HTMLButtonElement>(null)
  const pressedAt = useRef(0)
  useLayoutEffect(() => {
    if (!isArmed) return
    const { top } = button.current!.getBoundingClientRect()
    button.current!.closest('dialog')!.scrollTop += top - pressedAt.current
  }, [isArmed])
  return (
    <>
      {/* It is there before its text, or a screen reader wouldn't read that out. */}
      <div aria-live="polite" className={isArmed && hint ? 'max-w-2xl' : 'sr-only'}>
        {isArmed && (
          <>
            <span className="sr-only">{armedLabel}</span> {hint && <p>{hint}</p>}
          </>
        )}
      </div>
      <Button
        ref={button}
        look={isArmed ? 'dark' : look}
        // The padding keeps a label of two lines off the bar; one line has more room than that anyway.
        className={`relative overflow-hidden py-2.5 ${className}`}
        disabled={disabled}
        onKeyDown={onKeyDown}
        onClick={() => {
          pressedAt.current = button.current!.getBoundingClientRect().top
          press()
        }}
      >
        {keepsSize ? (
          <span className="grid *:col-start-1 *:row-start-1">
            <span>{isArmed ? armedLabel : label}</span>
            {!isArmed && (
              <span aria-hidden className="invisible">
                {armedLabel}
              </span>
            )}
          </span>
        ) : isArmed ? (
          armedLabel
        ) : (
          label
        )}
        {isArmed && <TimeLeft time={time} />}
      </Button>
    </>
  )
}
