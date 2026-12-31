import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMoves } from '../lib/moves'
import { useSaving } from '../lib/useSaving'
import { Alert } from './Alert'
import { Button } from './Button'
import { BAR_BUTTON } from './classes'

/** A button that says what will be lost, and removes only after a second press. What a whole sheet is about has `RemoveInSheet`. */
export function Remove({
  label,
  warning,
  onRemove,
  inBar = false,
}: {
  label: string
  warning: string
  onRemove: () => Promise<unknown>
  /** In an action bar: smaller buttons, and the question takes the bar's whole width. */
  inBar?: boolean
}) {
  const { t } = useTranslation()
  const [isAsking, setIsAsking] = useState(false)
  const move = useMoves()
  const ask = (isAsking: boolean) => {
    move()
    setIsAsking(isAsking)
  }
  const { save: remove, state } = useSaving(onRemove)
  const button = inBar ? `flex-1 md:flex-none ${BAR_BUTTON}` : ''

  if (!isAsking) {
    return (
      <Button data-moves look="quiet" className={inBar ? `${button} md:ml-auto` : 'self-start'} onClick={() => ask(true)}>
        {label}
      </Button>
    )
  }
  return (
    <div data-moves className={`flex flex-col ${inBar ? 'basis-full gap-2 md:gap-3' : 'gap-4'}`}>
      <Alert>{state === 'failed' ? t('client.failed') : warning}</Alert>
      <div className={`flex flex-wrap ${inBar ? 'gap-2 md:gap-3' : 'gap-3'}`}>
        <Button className={button} disabled={state === 'saving'} onClick={() => void remove()}>
          {label}
        </Button>
        <Button look="quiet" className={button} onClick={() => ask(false)}>
          {t('client.keep')}
        </Button>
      </div>
    </div>
  )
}
