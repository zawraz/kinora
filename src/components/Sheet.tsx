import { X } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './Button'
import { Moving } from './Moving'
import { QuestionMark } from './QuestionMark'
import { SheetActions } from './sheetActions'
import { fadeSheet } from '../lib/fadeSheet'
import { MOVES } from '../lib/moves'

/**
 * A panel that slides up from the bottom, over the screen. Its header stays at the top while the rest scrolls. Escape and the cross close it; so does a
 * tap beside it, unless there is typing to lose (`keepOpen`). With `info`, a question mark by the title
 * fades to it and back; the rest stays as it was, along with anything typed. The keyboard focus starts
 * on the element with `data-autofocus`, if any: React's `autoFocus` comes before the dialog is open.
 * The cross is the only way to leave without saving; a step back within the sheet is a "Back" button.
 */
export function Sheet({
  title,
  text,
  info,
  keepOpen = false,
  onClose,
  children,
}: {
  title: string
  /** A line under the title. */
  text?: string
  info?: { label: string; content: ReactNode } | null
  keepOpen?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const header = useRef<HTMLElement>(null)
  const question = useRef<HTMLButtonElement>(null)
  const [actions, setActions] = useState<HTMLElement | null>(null)
  const [isScrolled, setIsScrolled] = useState(false)
  const [wantsInfo, setWantsInfo] = useState(false)
  // What is on the screen: it follows `wantsInfo` once the old content has faded. Undefined until the first change.
  const [shown, setShown] = useState<boolean>()
  const isInfo = Boolean(info && shown)
  const fade = shown === undefined ? '' : 'motion-safe:animate-fade'

  // The browser's own dialog keeps the keyboard inside, and closing it returns the focus to the
  // button that opened it.
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    element.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    return () => {
      fadeSheet(element)
      element.close()
    }
  }, [])

  // What gets the keyboard focus scrolls to below the header, not under it.
  useLayoutEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      dialog.current!.style.scrollPaddingTop = `${header.current!.offsetHeight + 8}px`
    })
    observer.observe(header.current!)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    if (wantsInfo === Boolean(shown)) return
    const isStill = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    // `--time-fade` and `--ease-fade` in index.css.
    const out = isStill ? undefined : body.current!.animate?.({ opacity: 0 }, { duration: 140, easing: 'ease', fill: 'forwards' })
    if (!out) return setShown(wantsInfo)
    out.onfinish = () => setShown(wantsInfo)
    return () => out.cancel()
  }, [wantsInfo, shown])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={() => {
        if (!dialog.current?.open) onClose()
      }}
      onScroll={(event) => setIsScrolled(event.currentTarget.scrollTop > 0)}
      onClick={(event) => {
        if (event.target === event.currentTarget && !keepOpen) onClose()
      }}
      className="mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-6xl overflow-y-auto overscroll-contain rounded-t-3xl border-t-3 border-ink bg-white text-ink backdrop:bg-ink/50 motion-safe:animate-sheet"
    >
      <div className="flex flex-col gap-6 p-6 md:gap-8 md:p-10">
        {/* It stays while the rest scrolls under it, which the line shows. */}
        <header
          ref={header}
          className={`sticky top-0 z-20 -mx-6 -mt-6 -mb-4 border-b-3 bg-white px-6 pt-6 pb-[0.8125rem] motion-safe:transition-colors motion-safe:duration-(--time-fade) motion-safe:ease-fade md:-mx-10 md:-mt-10 md:-mb-5 md:px-10 md:pt-10 md:pb-[1.0625rem] ${isScrolled ? 'border-ink' : 'border-transparent'}`}
        >
          <div className="relative flex items-start gap-3 md:gap-4">
            <div className="min-w-0 flex-1 text-xl max-md:pt-2.5 md:text-4xl">
              <h2 id={titleId} className="inline font-extrabold tracking-tight wrap-anywhere">
                {title}
              </h2>
              {info && (
                <QuestionMark
                  ref={question}
                  label={info.label}
                  aria-pressed={wantsInfo}
                  onClick={() => setWantsInfo(!wantsInfo)}
                  className="-my-2 -ml-1 md:-my-1 md:ml-1.5"
                />
              )}
              {text && <p className="mt-1 text-lg wrap-anywhere md:text-xl">{text}</p>}
            </div>
            <div className="flex flex-none gap-2 md:gap-3">
              <div ref={setActions} data-slot className="contents" />
              <button
                type="button"
                aria-label={t('sheet.close')}
                onClick={onClose}
                className="flex size-12 flex-none cursor-pointer items-center justify-center rounded-2xl border-3 border-ink bg-white focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action md:size-14"
              >
                <X aria-hidden className="size-6 md:size-7" />
              </button>
            </div>
          </div>
        </header>
        <div ref={body}>
          <Moving only={MOVES} hidden={isInfo} className={`flex flex-col gap-6 md:gap-8 [&[hidden]]:hidden ${fade}`}>
            <SheetActions value={actions}>{children}</SheetActions>
          </Moving>
          {isInfo && (
            <div className={`flex flex-col gap-6 ${fade}`}>
              {info!.content}
              <Button
                look="quiet"
                className="self-start"
                onClick={() => {
                  // This button goes away with the rest.
                  question.current?.focus()
                  setWantsInfo(false)
                }}
              >
                {t('sheet.back')}
              </Button>
            </div>
          )}
        </div>
      </div>
    </dialog>
  )
}
