import { History, Play } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge } from '../../components/Badge'
import { Moving } from '../../components/Moving'
import { Player } from '../../components/Player'
import { currentLanguage } from '../../i18n'
import { formatDayOf, formatLength, type Recording } from '../../lib/recordings'

/**
 * Recordings, one of them open and the others in rows that open instead. `beside` is what goes next to
 * the open one, `under` what goes below its player. One that comes meanwhile only gets a row, so that
 * whoever is watching isn't interrupted.
 */
export function RecordingList<Each extends Recording>({
  recordings,
  first,
  titleOf,
  under,
  beside,
  onPlay,
  onOpen,
  className = 'md:grid-cols-2',
}: {
  recordings: Each[]
  /** The one open at first; without it, the newest. */
  first?: Each['id']
  /** What a recording is called besides its day, when they are of several exercises. */
  titleOf?: (recording: Each) => string
  under?: (recording: Each) => ReactNode
  beside: (recording: Each) => ReactNode
  onPlay?: (recording: Each) => void
  /** Another one has been opened. */
  onOpen?: () => void
  /** The columns on a wide screen. */
  className?: string
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const [chosen, setChosen] = useState(first ?? recordings[0]?.id)
  const opened = useRef<HTMLLIElement>(null)
  const [hasMoved, setHasMoved] = useState(false)
  // The open one can be deleted, here or by its date.
  const open = recordings.find(({ id }) => id === chosen) ?? recordings[0]
  const openId = open?.id
  const previous = useRef(openId)

  // The row's button, or the one that deleted, is gone: the focus goes on to what is open now.
  useEffect(() => {
    if (previous.current === openId) return
    previous.current = openId
    if (hasMoved || document.activeElement === document.body) opened.current?.focus()
  }, [openId, hasMoved])

  const nameOf = (recording: Each) => {
    const day = formatDayOf(recording.at, language)
    return titleOf ? `${titleOf(recording)}, ${day}` : day
  }

  return (
    <Moving as="ul" className="flex flex-col gap-2">
      {recordings.map((recording) =>
        recording === open ? (
          <Moving
            as="li"
            key={recording.id}
            ref={opened}
            tabIndex={-1}
            aria-label={nameOf(recording)}
            className={`grid gap-4 pb-1 outline-none md:gap-10 ${className}`}
          >
            <div className="flex min-w-0 flex-col gap-3">
              <Player
                key={recording.id}
                src={recording.url}
                label={nameOf(recording)}
                seconds={recording.seconds}
                onPlay={() => onPlay?.(recording)}
              />
              {under?.(recording)}
            </div>
            <Moving className="flex min-w-0 flex-col gap-3">{beside(recording)}</Moving>
          </Moving>
        ) : (
          <Moving as="li" key={recording.id}>
            <button
              type="button"
              onClick={() => {
                setHasMoved(true)
                setChosen(recording.id)
                onOpen?.()
              }}
              className="flex min-h-14 w-full cursor-pointer items-center gap-3 bg-quiet px-4 py-2 text-left focus-visible:outline-3 focus-visible:outline-action"
            >
              <Play aria-hidden className="size-5 flex-none fill-ink" />
              <span className="min-w-0 flex-1">
                <strong className="flex flex-wrap items-center gap-x-3 text-lg leading-snug wrap-anywhere">
                  {nameOf(recording)}
                  {recording.isNew && <Badge word={t('recordings.new')} isDark />}
                </strong>
                {t('recordings.until', { day: formatDayOf(recording.until, language) })}
              </span>
              {recording.seconds !== null && <span className="flex-none">{formatLength(recording.seconds)}</span>}
            </button>
          </Moving>
        ),
      )}
    </Moving>
  )
}

/** When the recording goes away. */
export function DeletedOn({ recording }: { recording: Recording }) {
  const { t } = useTranslation()
  return (
    <p className="flex items-center gap-2">
      <History aria-hidden className="size-5 flex-none" />
      {t('recordings.deletedOn', { day: formatDayOf(recording.until, currentLanguage()) })}
    </p>
  )
}
