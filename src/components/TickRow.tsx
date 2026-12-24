import { Check } from 'lucide-react'

/** A row to tick off, with a smaller line under its text. The text of a ticked one is struck through. */
export function TickRow({
  text,
  note,
  isTicked,
  onTick,
}: {
  text: string
  note?: string
  isTicked: boolean
  onTick: () => void
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isTicked}
      onClick={onTick}
      className={`flex min-h-14 w-full cursor-pointer items-center gap-3 border-2 border-ink px-3 py-2 text-left hover:bg-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action ${isTicked ? '' : 'bg-white/70'}`}
    >
      <span
        aria-hidden
        className={`flex size-7 flex-none items-center justify-center border-3 border-ink ${isTicked ? 'bg-ink text-white' : 'bg-white'}`}
      >
        {isTicked && <Check strokeWidth={4} className="size-4" />}
      </span>
      <span className="min-w-0 flex-1">
        <strong className={`block text-lg leading-snug wrap-anywhere ${isTicked ? 'line-through' : ''}`}>{text}</strong>{' '}
        {note}
      </span>
    </button>
  )
}
