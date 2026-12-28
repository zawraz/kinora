import { useTranslation } from 'react-i18next'
import { Button } from '../../components/Button'
import { useArmed } from '../../lib/armed'

/** Throws away what the timer has, on the second press. */
export function DiscardTimer({ className, onDiscard }: { className?: string; onDiscard: () => void }) {
  const { t } = useTranslation()
  const { isArmed, press, onKeyDown } = useArmed(onDiscard)
  return (
    <Button look="quiet" className={`${className} ${isArmed ? 'bg-signal!' : ''}`} onClick={press} onKeyDown={onKeyDown}>
      <span aria-live="polite">{t(isArmed ? 'endurance.discardSure' : 'endurance.discard')}</span>
    </Button>
  )
}
