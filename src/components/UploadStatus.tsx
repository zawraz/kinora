import { useQuery } from 'convex/react'
import { Video } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { refuseGone, useUploads, type Upload } from '../lib/uploads'
import { RecordingsSheet } from '../screens/client/RecordingsSheet'
import { Said } from './Said'
import { Warning } from './Warning'

/**
 * A client's video that is being sent, didn't get through or was refused, wherever in the app they went
 * meanwhile. Opens it. Nothing when there is none.
 */
export function UploadStatus() {
  const { t } = useTranslation()
  const me = useQuery(api.users.me)
  const uploads = useUploads().filter(({ clientId }) => clientId === me?.id)
  const needsClient = ({ state, problem }: Upload) => state === 'failed' || problem !== null
  // What needs the client comes first.
  const shown = uploads.find(needsClient) ?? uploads.find(({ state }) => state === 'sending')
  const [open, setOpen] = useState<Upload | null>(null)
  const hasFailed = !!shown && needsClient(shown)
  const label = shown && t(hasFailed ? 'recordings.failedOf' : 'recordings.sendingOf', { name: shown.name })
  return (
    <>
      {uploads.map(
        ({ exerciseId, state, problem }) =>
          state === 'draft' && !problem && <WhileInPlan key={exerciseId} exerciseId={exerciseId} />,
      )}
      <Said text={hasFailed ? label! : ''} />
      {shown && (
        <button
          type="button"
          aria-label={label}
          title={label}
          onClick={() => setOpen(shown)}
          className={`relative flex size-11 flex-none cursor-pointer items-center justify-center border-2 border-ink focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action ${hasFailed ? 'bg-signal' : 'bg-white'}`}
        >
          <Video aria-hidden className={`size-6 ${hasFailed ? '' : 'motion-safe:animate-pulse'}`} />
          {hasFailed && <Warning className="absolute -top-2 -right-2 size-5" />}
        </button>
      )}
      {open && <RecordingsSheet exerciseId={open.exerciseId} name={open.name} onClose={() => setOpen(null)} />}
    </>
  )
}

/** Watches the exercise of a video not sent yet: once it leaves the plan, nothing there leads to the video. */
function WhileInPlan({ exerciseId }: Pick<Upload, 'exerciseId'>) {
  const isGone = useQuery(api.recordings.ofExercise, { exerciseId })?.isGone
  useEffect(() => {
    if (isGone) refuseGone(exerciseId)
  }, [isGone, exerciseId])
  return null
}
