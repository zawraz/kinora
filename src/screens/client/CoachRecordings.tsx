import { useMutation, useQuery } from 'convex/react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { Button } from '../../components/Button'
import { Moving } from '../../components/Moving'
import { Notice } from '../../components/Notice'
import type { Places, Recording } from '../../lib/recordings'
import { CommentForm, MessageText, TextButton } from './Comments'
import { DeletedOn, RecordingList } from './RecordingList'

/**
 * A client's recordings of an exercise, for their coach to play and answer, the newest new one first.
 * Nothing when there are none and the client can still send some. With `isFirst` the sheet opens here.
 */
export function CoachRecordings({
  exerciseId,
  isFirst,
  onWriting,
}: {
  exerciseId: Id<'exercises'>
  isFirst: boolean
  /** Whether there is typing to lose. */
  onWriting: (isWriting: boolean) => void
}) {
  const { t } = useTranslation()
  const page = useQuery(api.recordings.ofExercise, { exerciseId })
  const watch = useMutation(api.recordings.watch)
  const watched = useRef(new Set<Recording['id']>())
  const [answered, setAnswered] = useState<Recording['id'] | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const isShown = !!page && (page.recordings.length > 0 || !!page.places?.isFull)

  // Not a layout effect: the sheet has to be open first, and takes the focus when it opens.
  useEffect(() => {
    if (!isFirst || !isShown) return
    heading.current!.focus({ preventScroll: true })
    heading.current!.scrollIntoView?.({ block: 'start' })
  }, [isFirst, isShown])

  if (!isShown) return null
  const { recordings, places, clientName } = page
  const write = (id: Recording['id'] | null) => {
    setAnswered(id)
    onWriting(id !== null)
  }

  return (
    <section className="flex flex-col gap-4">
      <h3 ref={heading} tabIndex={-1} className="scroll-mt-4 text-xl font-bold outline-none md:text-2xl">
        {t('recordings.title')}
      </h3>
      {recordings.length > 0 && (
        <RecordingList
          recordings={recordings}
          first={recordings.find(({ isNew }) => isNew)?.id}
          className="md:grid-cols-[3fr_2fr]"
          onOpen={() => write(null)}
          onPlay={({ id, isNew }) => {
            if (!isNew || watched.current.has(id)) return
            watched.current.add(id)
            watch({ id }).catch((error: unknown) => {
              // Playing it again tries again.
              watched.current.delete(id)
              console.error('Marking a recording as watched failed:', error)
            })
          }}
          under={(recording) => <DeletedOn recording={recording} />}
          beside={(recording) => (
            <Answer
              key={recording.id}
              recording={recording}
              clientName={clientName}
              isWriting={answered === recording.id}
              onWrite={(isWriting) => write(isWriting ? recording.id : null)}
            />
          )}
        />
      )}
      {places?.isFull && <PlacesUsed places={places} />}
    </section>
  )
}

/** What the client asks, and the coach's one answer, which they can change. */
function Answer({
  recording: { id, at, question, answer },
  clientName,
  isWriting,
  onWrite,
}: {
  recording: Recording
  clientName: string | null
  isWriting: boolean
  onWrite: (isWriting: boolean) => void
}) {
  const { t } = useTranslation()
  const save = useMutation(api.recordings.answer)
  const reply = !answer && !isWriting && (
    <TextButton onClick={() => onWrite(true)}>{t('comments.reply')}</TextButton>
  )
  return (
    <>
      {question !== null ? (
        <MessageText message={{ text: question, at, isMine: false, authorName: clientName }}>{reply}</MessageText>
      ) : (
        reply && <div>{reply}</div>
      )}
      {isWriting ? (
        <CommentForm
          label={t('comments.yourReply')}
          initial={answer?.text}
          onSave={(text) => save({ id, text })}
          onDone={() => onWrite(false)}
        />
      ) : (
        answer && (
          <div className={question === null ? '' : 'pl-6'}>
            <MessageText message={answer} onChange={() => onWrite(true)} />
          </div>
        )
      )}
    </>
  )
}

/** The client can't send a new one. Another billing plan may have more places; none can be bought yet. */
function PlacesUsed({ places: { used, limit, canUpgrade } }: { places: Places }) {
  const { t } = useTranslation()
  const [isAsked, setIsAsked] = useState(false)
  return (
    <Notice title={t('recordings.placesUsed', { used, limit })} text={t('recordings.placesUsedText')}>
      {canUpgrade && (
        <>
          <Button onClick={() => setIsAsked(true)}>{t('recordings.upgrade')}</Button>
          <Moving role="status" className="-mt-4">
            {isAsked && (
              <div className="pt-4">
                <p className="border-2 border-ink bg-signal px-4 py-3 text-lg font-semibold">{t('recordings.upgradeText')}</p>
              </div>
            )}
          </Moving>
        </>
      )}
    </Notice>
  )
}
