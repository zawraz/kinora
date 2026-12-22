import { useMutation } from 'convex/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { MAX_NAME } from '../../convex/model/trainings'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { Field } from '../components/Field'
import { SaveButtons } from '../components/SaveButtons'
import { Sheet } from '../components/Sheet'
import { useSaving } from '../lib/useSaving'

/** How long a pressed "Delete client" waits for the second press. */
export const ARMED_FOR = 3000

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
  const { save, state } = useSaving(async () => {
    await rename({ clientId, name })
    onClose()
  })
  const { save: remove, state: removing } = useSaving(async () => {
    await end({ clientId })
    onClose()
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
          />
          <p>{t('home.clientNameHint')}</p>
        </div>
        <SaveButtons state={state} onCancel={onClose} />
      </form>
      <div className="flex flex-col gap-3 border-t-3 border-ink pt-6">
        <p className="max-w-2xl">{t('home.deleteHint')}</p>
        {removing === 'failed' && <Alert>{t('client.failed')}</Alert>}
        <ArmedButton label={t('home.deleteClient')} armedLabel={t('home.deleteArmed')} disabled={removing === 'saving'} onFire={() => void remove()} />
      </div>
    </Sheet>
  )
}

/** Acts only on a second press within `ARMED_FOR` of the first; after that it disarms. */
function ArmedButton({
  label,
  armedLabel,
  disabled,
  onFire,
}: {
  label: string
  armedLabel: string
  disabled: boolean
  onFire: () => void
}) {
  const [isArmed, setIsArmed] = useState(false)
  useEffect(() => {
    if (!isArmed) return
    const timer = setTimeout(() => setIsArmed(false), ARMED_FOR)
    return () => clearTimeout(timer)
  }, [isArmed])
  return (
    <>
      <Button
        look={isArmed ? 'dark' : 'quiet'}
        className="relative self-start overflow-hidden"
        disabled={disabled}
        onClick={() => {
          if (!isArmed) return setIsArmed(true)
          setIsArmed(false)
          onFire()
        }}
      >
        {isArmed ? armedLabel : label}
        {/* What is left of the time to press again. */}
        {isArmed && (
          <span
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-1.5 origin-left bg-signal motion-safe:animate-disarm"
          />
        )}
      </Button>
      <p aria-live="polite" className="sr-only">
        {isArmed ? armedLabel : ''}
      </p>
    </>
  )
}
