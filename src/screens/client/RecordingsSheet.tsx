import { useMutation, useQuery } from 'convex/react'
import { Lock } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { MAX_COMMENT } from '../../../convex/model/comments'
import { RECORDING_KEPT_MS } from '../../../convex/model/recordings'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { Moving } from '../../components/Moving'
import { Refusal } from '../../components/Refusal'
import { INPUT } from '../../components/classes'
import { Notice } from '../../components/Notice'
import { Player } from '../../components/Player'
import { Remove } from '../../components/Remove'
import { Said } from '../../components/Said'
import { Sheet } from '../../components/Sheet'
import { currentLanguage } from '../../i18n'
import { formatDayOf, roomFrom, type Places, type Recording } from '../../lib/recordings'
import {
  cancelUpload,
  changeUpload,
  chooseVideo,
  discardUpload,
  fileProblem,
  MAX_MB,
  megabytes,
  megabytesSent,
  sendUpload,
  useUpload,
  type Upload,
} from '../../lib/uploads'
import { useIsTouch } from '../../lib/useIsTouch'
import { MessageText } from './Comments'
import { DeletedOn, RecordingList } from './RecordingList'

/**
 * The client's recordings of an exercise: those sent, with the coach's answers, and a new one. Closing
 * it stops nothing: a video goes on being sent, and one only chosen is there when it is opened again.
 */
export function RecordingsSheet({
  exerciseId,
  name,
  canSend = true,
  onClose,
}: {
  exerciseId: Id<'exercises'>
  /** What the exercise is called. */
  name: string
  /** Not when the exercise is gone from the coach's library: there is nothing to film. */
  canSend?: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const me = useQuery(api.users.me)
  const page = useQuery(api.recordings.ofExercise, { exerciseId })
  const upload = useUpload(exerciseId)
  const send = useSend(exerciseId)
  const content = useRef<HTMLDivElement>(null)

  // What was pressed goes away with each step, so the focus moves on with it.
  const step = upload?.state ?? 'list'
  const [previous, setPrevious] = useState(step)
  const [isSent, setIsSent] = useState(false)
  if (previous !== step) {
    setPrevious(step)
    setIsSent(previous === 'sending' && step === 'list')
  }
  const focused = useRef(step)
  useLayoutEffect(() => {
    if (focused.current === step) return
    focused.current = step
    content.current?.focus()
  }, [step])

  const title = t(upload ? 'recordings.yours' : 'recordings.title')
  const places = page?.places ?? null
  // Their own places come first: those they can free themselves.
  const isStorageFull = !!places && !places.isFull && places.isStorageFull
  const hasNoRoom = !!places?.isFull || isStorageFull
  const choose = (file: File) => me && chooseVideo({ exerciseId, clientId: me.id, name, file })

  return (
    <Sheet title={title} keepOpen={!!upload} onClose={onClose}>
      <Said text={isSent ? t('recordings.isSent') : ''} />
      <Moving isStill={page === undefined} ref={content} role="group" tabIndex={-1} aria-label={title} className="flex flex-col gap-6 outline-none md:gap-8">
        {upload && upload.state !== 'draft' ? (
          <Sending upload={upload} onRetry={send} />
        ) : (
          <>
            {page && places?.isFull && <Full places={places} all={[...page.recordings, ...page.elsewhere]} />}
            {isStorageFull && <Notice title={t('recordings.storageFull')} text={t('recordings.storageFullText')} />}
            {page && !places && (
              <Notice title={t('recordings.noCoach')} />
            )}
            {upload ? (
              <Draft upload={upload} isGone={!!page?.isGone} hasNoRoom={hasNoRoom} onChoose={choose} onSave={send} />
            ) : (
              canSend && places && !hasNoRoom && !page?.isGone && <NewRecording onChoose={choose} />
            )}
            {page && (!upload || hasNoRoom) && (
              <>
                {page.recordings.length > 0 ? (
                  <section className="flex flex-col gap-4">
                    <h3 className="text-xl font-bold md:text-2xl">{t('recordings.sent')}</h3>
                    <RecordingList recordings={page.recordings} beside={(recording) => <Mine recording={recording} />} />
                  </section>
                ) : (
                  !upload &&
                  (page.isGone || (places && !places.isFull)) && (
                    <p className="text-lg">{t(page.isGone ? 'recordings.problems.EXERCISE_GONE' : 'recordings.none')}</p>
                  )
                )}
                {page.elsewhere.length > 0 && (
                  <section className="flex flex-col gap-4">
                    <h3 className="text-xl font-bold md:text-2xl">{t('recordings.elsewhere')}</h3>
                    <RecordingList
                      recordings={page.elsewhere}
                      titleOf={({ exercise }) =>
                        exercise.missing ? t(`client.missing.${exercise.missing}`) : exercise.name
                      }
                      beside={(recording) => <Mine recording={recording} />}
                    />
                  </section>
                )}
              </>
            )}
            {page === null && <Alert>{t('recordings.notFound')}</Alert>}
          </>
        )}
      </Moving>
    </Sheet>
  )
}

/** Sends what is chosen for the exercise, also after the sheet is closed. */
function useSend(exerciseId: Id<'exercises'>) {
  const start = useMutation(api.recordings.start)
  const attach = useMutation(api.recordings.attach)
  const remove = useMutation(api.recordings.remove)
  return () => void sendUpload(exerciseId, { start, attach, remove })
}

/** There is no place for a new one: how many there are, and when there will be. */
function Full({ places: { used, limit }, all }: { places: Places; all: Recording[] }) {
  const { t } = useTranslation()
  const from = roomFrom(all, limit)
  const isOver = limit !== null && used > limit
  return (
    <Notice
      title={t('recordings.full', { used, limit })}
      text={
        from === null
          ? t('recordings.makeRoom')
          : t(isOver ? 'recordings.overUntil' : 'recordings.fullUntil', { day: formatDayOf(from, currentLanguage()) })
      }
    />
  )
}

/** The ways to get a video: with the phone's camera, or one that is there already. */
function NewRecording({ onChoose }: { onChoose: (file: File) => void }) {
  const { t } = useTranslation()
  const isTouch = useIsTouch()
  const { problem, take } = useChoosing(onChoose)
  return (
    <Moving as="section" className="flex flex-col gap-4">
      <h3 className="text-xl font-bold md:text-2xl">{t('recordings.new')}</h3>
      {problem}
      <div className={`gap-3 ${isTouch ? 'grid grid-cols-2 md:flex' : 'flex'}`}>
        {isTouch && (
          <VideoInput look="dark" isCamera onFile={take}>
            {t('recordings.film')}
          </VideoInput>
        )}
        <VideoInput onFile={take}>{t('recordings.choose')}</VideoInput>
      </div>
      <p className="text-lg">{t('recordings.limit', { max: MAX_MB })}</p>
    </Moving>
  )
}

/** Takes a file only when it can be sent, and says what is wrong with any other. */
function useChoosing(onChoose: (file: File) => void) {
  const { t } = useTranslation()
  const [refused, setRefused] = useState<{ why: 'NOT_A_VIDEO' | 'TOO_LARGE'; size: number } | null>(null)
  return {
    problem: refused && (
      <Refusal>
        {t(`recordings.problems.${refused.why}`, { size: refused.size, max: MAX_MB })}
      </Refusal>
    ),
    take: (file: File) => {
      const why = fileProblem(file)
      setRefused(why && { why, size: megabytes(file.size) })
      if (!why) onChoose(file)
    },
  }
}

/** A button that opens the device's own way to choose a video, or its camera. */
function VideoInput({
  look = 'quiet',
  isCamera = false,
  onFile,
  children,
}: {
  look?: 'dark' | 'quiet'
  isCamera?: boolean
  onFile: (file: File) => void
  children: string
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button look={look} className="px-3! md:px-6!" onClick={() => input.current!.click()}>
        {children}
      </Button>
      <input
        ref={input}
        type="file"
        accept="video/*"
        capture={isCamera ? 'environment' : undefined}
        hidden
        aria-label={children}
        onChange={({ currentTarget }) => {
          const file = currentTarget.files?.[0]
          // So that the same one can be chosen again.
          currentTarget.value = ''
          if (file) onFile(file)
        }}
      />
    </>
  )
}

/** An address for a file on this device, while it is on the screen. */
function useAddress(file: File) {
  const [address, setAddress] = useState<string | null>(null)
  useEffect(() => {
    const next = URL.createObjectURL(file)
    setAddress(next)
    return () => URL.revokeObjectURL(next)
  }, [file])
  return address
}

/** The video chosen, to look at before it is sent, and a question to go with it. */
function Draft({
  upload,
  isGone,
  hasNoRoom,
  onChoose,
  onSave,
}: {
  upload: Upload
  /** The exercise has left the plan: the video can only be given up. */
  isGone: boolean
  /** The client's own places are used, or the room for everyone. */
  hasNoRoom: boolean
  onChoose: (file: File) => void
  onSave: () => void
}) {
  const { t } = useTranslation()
  const { exerciseId, name, file, seconds, question } = upload
  const hintId = useId()
  const address = useAddress(file)
  const { problem, take } = useChoosing(onChoose)
  const canSave = !isGone && !hasNoRoom
  // When there is no room, that is said above, for as long as it is so.
  const refused =
    isGone ? 'EXERCISE_GONE' : upload.problem === 'PLACES_USED' || upload.problem === 'STORAGE_FULL' ? null : upload.problem
  return (
    <form
      className="grid gap-6 md:grid-cols-2 md:gap-10"
      onSubmit={(event) => {
        event.preventDefault()
        if (canSave) onSave()
      }}
    >
      <Moving className="flex min-w-0 flex-col items-start gap-4">
        {address && (
          <Player
            key={address}
            src={address}
            label={t('recordings.today', { name })}
            seconds={seconds}
            onSeconds={(seconds) => changeUpload(exerciseId, { seconds })}
          />
        )}
        {problem}
        <p className="text-lg">{t('recordings.size', { max: MAX_MB, size: megabytes(file.size) })}</p>
        {!isGone && <VideoInput onFile={take}>{t('recordings.chooseAnother')}</VideoInput>}
      </Moving>
      <Moving className="flex min-w-0 flex-col gap-6">
        <label className="flex flex-col gap-2 font-semibold md:text-xl">
          {t('recordings.question')}
          <textarea
            rows={3}
            maxLength={MAX_COMMENT}
            value={question}
            onChange={(event) => changeUpload(exerciseId, { question: event.target.value })}
            className={`${INPUT} py-3 font-normal`}
          />
        </label>
        <p id={hintId} className="flex gap-2 text-lg">
          <Lock aria-hidden className="mt-1 size-5 flex-none" />
          {t('recordings.private', { day: formatDayOf(Date.now() + RECORDING_KEPT_MS, currentLanguage()) })}
        </p>
        {refused && (
          <Refusal>{t(`recordings.problems.${refused}`, { size: megabytes(file.size), max: MAX_MB })}</Refusal>
        )}
        <div className="flex flex-wrap gap-3">
          <Button
            type="submit"
            look="action"
            aria-describedby={hintId}
            aria-disabled={!canSave}
            className="flex-auto aria-disabled:cursor-default aria-disabled:opacity-60 md:flex-none"
          >
            {t('client.save')}
          </Button>
          <Button look="quiet" className="flex-auto md:flex-none" onClick={() => discardUpload(exerciseId)}>
            {t('client.cancel')}
          </Button>
        </div>
      </Moving>
    </form>
  )
}

/** How far a video is on its way, or that it stopped. */
function Sending({ upload, onRetry }: { upload: Upload; onRetry: () => void }) {
  const { t } = useTranslation()
  const { exerciseId, state, file, sent } = upload
  const all = megabytes(file.size)
  const done = megabytesSent(upload)
  const progress = t('recordings.progress', { done, all })
  return (
    <Moving className="flex max-w-xl flex-col gap-4">
      {state === 'failed' ? (
        <Alert>{t('recordings.failed')}</Alert>
      ) : (
        <>
          <p className="flex flex-wrap justify-between gap-x-4 text-lg md:text-xl">
            <strong>{t('recordings.sending')}</strong>
            {progress}
          </p>
          <div
            role="progressbar"
            aria-label={t('recordings.sending')}
            aria-valuemin={0}
            aria-valuemax={all}
            aria-valuenow={done}
            aria-valuetext={progress}
            className="flex h-5 border-3 border-ink bg-white"
          >
            <span className="bg-ink motion-safe:transition-[width] motion-safe:duration-(--time-glide) motion-safe:ease-glide" style={{ width: `${(100 * sent) / file.size}%` }} />
          </div>
          <p className="text-lg">{t('recordings.keepOpen')}</p>
        </>
      )}
      <div className="flex flex-wrap gap-3">
        {state === 'failed' && (
          <Button look="action" className="flex-auto md:flex-none" onClick={onRetry}>
            {t('recordings.retry')}
          </Button>
        )}
        <Button look="quiet" className={state === 'failed' ? 'flex-auto md:flex-none' : 'self-start'} onClick={() => cancelUpload(exerciseId)}>
          {t('client.cancel')}
        </Button>
      </div>
    </Moving>
  )
}

/** What the client asked, what the coach answered, and the way to delete it all. */
function Mine({ recording }: { recording: Recording }) {
  const { t } = useTranslation()
  const { id, at, question, answer } = recording
  const remove = useMutation(api.recordings.remove)
  return (
    <>
      {question !== null && <MessageText message={{ text: question, at, isMine: true, authorName: null }} />}
      {answer && (
        <div className={question === null ? '' : 'pl-6'}>
          <MessageText message={answer} />
        </div>
      )}
      <DeletedOn recording={recording} />
      <Remove
        // Each recording asks on its own.
        key={id}
        label={t('recordings.remove')}
        warning={t('recordings.removeWarning')}
        onRemove={() => remove({ id })}
      />
    </>
  )
}
