import { useQuery } from 'convex/react'
import { Video } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { changeUpload, useUploads, type Upload } from '../lib/uploads'
import { RecordingsSheet } from '../screens/client/RecordingsSheet'
import { Said } from './Said'
import { Warning } from './Warning'

/**
 * A client's video that is being sent, didn't get through or was refused, wherever in the app they went
 * meanwhile, and one not sent yet whose exercise has left the plan. Opens it. Nothing when there is none.
 */
export function UploadStatus() {
  const { t } = useTranslation()
  const me = useQuery(api.users.me)
  const uploads = useUploads().filter(({ clientId }) => clientId === me?.id)
  const needsClient = ({ state, problem, isOutOfReach }: Upload) =>
    state === 'failed' || (state === 'draft' && (problem !== null || !!isOutOfReach))
  // What needs the client comes first.
  const shown = uploads.find(needsClient) ?? uploads.find(({ state }) => state === 'sending')
  const [open, setOpen] = useState<Upload | null>(null)
  const hasFailed = !!shown && needsClient(shown)
  const label = shown && t(hasFailed ? 'recordings.failedOf' : 'recordings.sendingOf', { name: shown.name })
  return (
    <>
      {uploads.map(
        ({ exerciseId, state, isOutOfReach }) =>
          state === 'draft' && <Reach key={exerciseId} exerciseId={exerciseId} isOutOfReach={isOutOfReach} />,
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

/** Keeps with a video not sent yet whether its exercise is still in the plan, where the video can be found. */
function Reach({ exerciseId, isOutOfReach = false }: Pick<Upload, 'exerciseId' | 'isOutOfReach'>) {
  const isInPlan = useQuery(api.recordings.ofExercise, { exerciseId })?.isInPlan
  useEffect(() => {
    if (isInPlan === isOutOfReach) changeUpload(exerciseId, { isOutOfReach: !isInPlan })
  }, [isInPlan, isOutOfReach, exerciseId])
  return null
}
