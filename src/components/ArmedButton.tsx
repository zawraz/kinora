import { ARMED_TO_READ, useArmed } from '../lib/armed'
import { Button } from './Button'
import { TimeLeft } from './TimeLeft'

/**
 * Acts only on a second press within the time to read what it will do, which is on the screen beside it; after
 * that it disarms. Always large enough for `armedLabel`, so that nothing around it moves.
 */
export function ArmedButton({
  label,
  armedLabel,
  className = '',
  disabled,
  onFire,
}: {
  label: string
  armedLabel: string
  className?: string
  disabled: boolean
  onFire: () => void
}) {
  const { isArmed, press, onKeyDown, time } = useArmed(onFire, ARMED_TO_READ)
  return (
    <>
      {/* It is there before its text, or a screen reader wouldn't read that out. */}
      <div aria-live="polite" className="sr-only">
        {isArmed && armedLabel}
      </div>
      <Button
        look="dark"
        // The padding keeps a label of two lines off the bar; one line has more room than that anyway.
        className={`relative overflow-hidden py-2.5 ${className}`}
        disabled={disabled}
        onKeyDown={onKeyDown}
        onClick={press}
      >
        <span className="grid *:col-start-1 *:row-start-1">
          <span>{isArmed ? armedLabel : label}</span>
          {!isArmed && (
            <span aria-hidden className="invisible">
              {armedLabel}
            </span>
          )}
        </span>
        {isArmed && <TimeLeft time={time} />}
      </Button>
    </>
  )
}
