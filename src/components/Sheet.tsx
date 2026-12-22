import { X } from 'lucide-react'
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

/** For the root of what replaces something longer in a sheet, which may be scrolled far down. */
export function useSheetTop<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    const dialog = ref.current?.closest('dialog')
    if (dialog) dialog.scrollTop = 0
  }, [])
  return ref
}

/**
 * A panel that slides up from the bottom, over the screen. Escape and the cross close it; so does a
 * tap beside it, unless there is typing to lose (`keepOpen`).
 */
export function Sheet({
  title,
  keepOpen = false,
  onClose,
  children,
}: {
  title: string
  keepOpen?: boolean
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)

  // The browser's own dialog keeps the keyboard inside, and closing it returns the focus to the
  // button that opened it.
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={() => {
        if (!dialog.current?.open) onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !keepOpen) onClose()
      }}
      className="mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-6xl overflow-y-auto overscroll-contain rounded-t-3xl border-t-3 border-ink bg-white text-ink backdrop:bg-ink/50 motion-safe:animate-sheet"
    >
      <div className="flex flex-col gap-6 p-6 md:gap-8 md:p-10">
        <header className="flex items-start justify-between gap-4">
          <h2 id={titleId} className="min-w-0 text-3xl font-extrabold tracking-tight wrap-anywhere md:text-4xl">
            {title}
          </h2>
          <button
            type="button"
            aria-label={t('sheet.close')}
            onClick={onClose}
            className="flex size-12 flex-none cursor-pointer items-center justify-center rounded-2xl border-3 border-ink bg-white focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action md:size-14"
          >
            <X aria-hidden className="size-6 md:size-7" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
