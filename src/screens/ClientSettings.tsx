import { useMutation } from 'convex/react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { MAX_NAME } from '../../convex/model/trainings'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { Field } from '../components/Field'
import { SaveButtons } from '../components/SaveButtons'
import { Sheet } from '../components/Sheet'
import { TimeLeft } from '../components/TimeLeft'
import { ARMED_TO_READ, useArmed } from '../lib/armed'
import { useSaving } from '../lib/useSaving'
import { useWhileHere } from '../lib/useWhileHere'

/** A client's name as the coach sees it, and ending the coaching. */
export function ClientSettings({
  clientId,
  name: initial,
  onClose,
}: {
  clientId: Id<'users'>
  name: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const rename = useMutation(api.coachings.rename)
  const end = useMutation(api.coachings.end)
  const [name, setName] = useState(initial)
  const close = useWhileHere(onClose)
  const { save, state } = useSaving(async () => {
    await rename({ clientId, name })
    close()
  })
  const { save: remove, state: removing } = useSaving(async () => {
    await end({ clientId })
    close()
  })

  return (
    <Sheet title={t('home.settingsTitle')} keepOpen onClose={onClose}>
      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <div className="flex flex-col gap-2">
          <Field
            label={t('home.clientName')}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            pattern=".*\S.*"
            maxLength={MAX_NAME}
            // What would be typed meanwhile would be lost; `disabled` would lose the focus.
            readOnly={state === 'saving'}
          />
          <p>{t('home.clientNameHint')}</p>
        </div>
        <SaveButtons state={state} onCancel={onClose} />
      </form>
      <div className="flex flex-col gap-3 border-t-3 border-ink pt-6">
        {removing === 'failed' && <Alert>{t('client.failed')}</Alert>}
        <ArmedButton
          label={t('home.deleteClient')}
          armedLabel={t('home.deleteArmed')}
          hint={t('home.deleteHint')}
          disabled={removing === 'saving'}
          onFire={() => void remove()}
        />
      </div>
    </Sheet>
  )
}

/**
 * Acts only on a second press within the time to read `hint`, which shows in between; after that it
 * disarms. The hint is above the button, which stays where it is: a sheet grows upwards, and one that
 * can't grow any more is scrolled as far as the button would move.
 */
function ArmedButton({
  label,
  armedLabel,
  hint,
  disabled,
  onFire,
}: {
  label: string
  armedLabel: string
  /** What the second press will do. */
  hint: string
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
      <div aria-live="polite" className={isArmed ? 'max-w-2xl' : 'sr-only'}>
        {isArmed && (
          <>
            <span className="sr-only">{armedLabel}</span> <p>{hint}</p>
          </>
        )}
      </div>
      <Button
        ref={button}
        look={isArmed ? 'dark' : 'quiet'}
        // The padding keeps a label of two lines off the bar; one line has more room than that anyway.
        className="relative self-start overflow-hidden py-2.5"
        disabled={disabled}
        onKeyDown={onKeyDown}
        onClick={() => {
          pressedAt.current = button.current!.getBoundingClientRect().top
          press()
        }}
      >
        {isArmed ? armedLabel : label}
        {isArmed && <TimeLeft time={time} />}
      </Button>
    </>
  )
}
