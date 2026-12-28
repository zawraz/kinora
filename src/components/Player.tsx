import { Play } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatLength } from '../lib/recordings'
import { Button } from './Button'

/**
 * A client's video, with what it is and how long. Nothing of it is loaded until it is played, unless
 * `onSeconds` asks how long it is. A new `src` needs a new `key`: the first one stays, so that the
 * screen's live data never starts the video again.
 */
export function Player({
  src,
  label,
  seconds,
  onSeconds,
  onPlay,
}: {
  /** Null when the file is gone. */
  src: string | null
  label: string
  seconds?: number | null
  onSeconds?: (seconds: number) => void
  /** The picture has begun to move. */
  onPlay?: () => void
}) {
  const { t } = useTranslation()
  const video = useRef<HTMLVideoElement>(null)
  const [url] = useState(src)
  const [state, setState] = useState<'idle' | 'started' | 'failed'>(src === null ? 'failed' : 'idle')

  const play = () => {
    setState('started')
    // The overlay's button goes away.
    video.current!.focus()
    video.current!.play()?.catch((error: unknown) => {
      // Stopped before it began, or the browser wants a tap on its own button.
      if (error instanceof DOMException && ['AbortError', 'NotAllowedError'].includes(error.name)) return
      setState('failed')
    })
  }

  return (
    <div className="relative flex aspect-video w-full flex-col border-3 border-ink bg-ink text-white">
      {url !== null && (
        <video
          ref={video}
          src={url}
          aria-label={label}
          tabIndex={state === 'started' ? 0 : -1}
          playsInline
          controls={state === 'started'}
          preload={onSeconds ? 'metadata' : 'none'}
          className={`absolute inset-0 size-full object-contain focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action ${state === 'failed' ? 'hidden' : ''}`}
          onLoadedMetadata={({ currentTarget: { duration } }) => {
            // Some videos don't say, or say it is endless.
            if (Number.isFinite(duration) && duration > 0) onSeconds?.(duration)
          }}
          onPlaying={({ currentTarget }) => {
            // The sound alone, when the browser doesn't know how the picture is written.
            if (currentTarget.videoWidth === 0) {
              currentTarget.pause()
              setState('failed')
            } else onPlay?.()
          }}
          // Before it is played it can still be sent: another device may know how to play it.
          onError={() => setState((state) => (state === 'started' ? 'failed' : state))}
        />
      )}
      {state === 'idle' && (
        <button
          type="button"
          aria-label={t('recordings.play', { what: label })}
          onClick={play}
          className="group absolute inset-0 z-10 flex cursor-pointer items-center justify-center focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action"
        >
          <span className="flex size-18 items-center justify-center border-3 border-ink bg-signal text-ink md:size-20">
            <Play aria-hidden className="size-9 fill-ink" />
          </span>
        </button>
      )}
      {state === 'failed' && (
        <div className="flex flex-1 flex-col items-start justify-center gap-3 p-4 pb-0">
          <p role="alert" className="md:text-lg">
            {t(url === null ? 'recordings.noFile' : 'recordings.cantPlay')}
          </p>
          {url !== null && (
            <Button
              look="quiet"
              className="min-h-11! px-4! text-base!"
              onClick={() => {
                video.current!.load()
                play()
              }}
            >
              {t('recordings.playAgain')}
            </Button>
          )}
        </div>
      )}
      {/* The browser's own controls are there once it plays. */}
      {state !== 'started' && (
        <p className="mt-auto flex items-end justify-between gap-3 px-3 py-2 font-semibold">
          <span className="min-w-0 wrap-anywhere">{label}</span>
          {seconds != null && <span>{formatLength(seconds)}</span>}
        </p>
      )}
    </div>
  )
}
