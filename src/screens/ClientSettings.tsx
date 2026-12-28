import { useMutation } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { MAX_NAME } from '../../convex/model/trainings'
import { Alert } from '../components/Alert'
import { ArmedButton } from '../components/ArmedButton'
import { Field } from '../components/Field'
import { SaveButtons } from '../components/SaveButtons'
import { Sheet } from '../components/Sheet'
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
          className="self-start"
          disabled={removing === 'saving'}
          onFire={() => void remove()}
        />
      </div>
    </Sheet>
  )
}
