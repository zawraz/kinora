import { Trash2 } from 'lucide-react'
import { useContext } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { ARMED_TO_READ, useArmed } from '../lib/armed'
import { useSaving } from '../lib/useSaving'
import { SheetActions } from './sheetActions'
import { TimeLeft } from './TimeLeft'

/**
 * Removes what a sheet is about, with a button right before the sheet's cross, wherever in the sheet this is.
 * The first press only arms it and shows the `warning` over the fields; a second one within the time removes.
 * For one thing out of several in a sheet there is `Remove`.
 */
export function RemoveInSheet({ label, warning, onRemove }: { label: string; warning: string; onRemove: () => Promise<unknown> }) {
  const { t } = useTranslation()
  const header = useContext(SheetActions)
  const { save: remove, state } = useSaving(onRemove)
  const { isArmed, press, onKeyDown, time } = useArmed(() => void remove(), ARMED_TO_READ)
  const note = isArmed ? warning : state === 'failed' ? t('client.failed') : null
  return (
    header &&
    createPortal(
      <>
        <button
          type="button"
          aria-label={label}
          title={label}
          // Not `disabled`, which would lose the focus.
          aria-disabled={state === 'saving'}
          onClick={() => state !== 'saving' && press()}
          onKeyDown={onKeyDown}
          className={`relative flex size-12 flex-none cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-3 border-ink focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action aria-disabled:opacity-60 md:size-14 ${isArmed ? 'bg-signal' : 'bg-white'}`}
        >
          <Trash2 aria-hidden className={isArmed ? 'size-5 md:size-6' : 'size-6 md:size-7'} />
          {isArmed && (
            <>
              <span aria-hidden className="text-2xl leading-none font-extrabold md:text-3xl">
                ?
              </span>
              <TimeLeft time={time} look="bg-ink" />
            </>
          )}
        </button>
        {/* It is there before its text, or a screen reader wouldn't read that out. */}
        <p
          role="status"
          className={
            note === null
              ? 'sr-only'
              : 'absolute top-full right-0 z-10 mt-3 w-72 max-w-full border-3 border-ink bg-white p-3 text-base font-semibold shadow-[4px_4px_0_var(--color-ink)] motion-safe:animate-fade md:w-80 md:text-lg'
          }
        >
          {note}
        </p>
      </>,
      header,
    )
  )
}
