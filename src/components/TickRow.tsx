import { Check } from 'lucide-react'
import { useId, type MouseEvent, type ReactNode } from 'react'

/** Two clicks closer than this, in milliseconds and pixels, are a double click. */
const DOUBLE_CLICK = { time: 500, distance: 24 }
/** The last click on any row. */
let last: { row: Element; time: number; x: number; y: number } | null = null

/**
 * Whether this is the second click of a double click that began on another row: a ticked row may
 * leave its list, and the next one takes its place under the pointer.
 */
function isStray({ currentTarget: row, timeStamp: time, clientX: x, clientY: y, detail }: MouseEvent): boolean {
  // The keyboard has no pointer to be left behind.
  if (detail === 0) return false
  const before = last
  last = { row, time, x, y }
  return (
    before !== null &&
    before.row !== row &&
    time - before.time < DOUBLE_CLICK.time &&
    Math.hypot(x - before.x, y - before.y) < DOUBLE_CLICK.distance
  )
}

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'

/**
 * A row to tick off, with a smaller line under its text. The text of a ticked one is struck through.
 * The whole row ticks, unless it has `opening`: then only the box does, and the words are a button of
 * their own, which `useFocusAfterLeaving` takes for the one that opens the item's form.
 */
export function TickRow({
  text,
  note,
  isTicked,
  onTick,
  opening,
}: {
  text: string
  note?: ReactNode
  isTicked: boolean
  onTick: () => void
  /** What a click on the words does, and what a screen reader calls them then. */
  opening?: { label: string; onOpen: () => void }
}) {
  const textId = useId()
  const tick = (event: MouseEvent) => {
    if (!isStray(event)) onTick()
  }
  const row = `flex min-h-14 w-full border-2 border-ink text-left ${isTicked ? '' : 'bg-white/70'}`
  const box = (
    <span
      aria-hidden
      className={`flex size-7 flex-none items-center justify-center border-3 border-ink ${isTicked ? 'bg-ink text-white' : 'bg-white'}`}
    >
      {isTicked && <Check strokeWidth={4} className="size-4" />}
    </span>
  )
  const words = (
    <span className="min-w-0 flex-1">
      <strong id={textId} className={`block text-lg leading-snug wrap-anywhere ${isTicked ? 'line-through' : ''}`}>
        {text}
      </strong>{' '}
      {note}
    </span>
  )

  if (!opening) {
    return (
      <button
        type="button"
        role="checkbox"
        aria-checked={isTicked}
        onClick={tick}
        className={`${row} cursor-pointer items-center gap-3 px-3 py-2 hover:bg-white ${FOCUS}`}
      >
        {box}
        {words}
      </button>
    )
  }
  return (
    <div className={row}>
      <button
        type="button"
        role="checkbox"
        aria-checked={isTicked}
        aria-labelledby={textId}
        onClick={tick}
        className={`flex flex-none cursor-pointer items-center px-3 hover:bg-white ${FOCUS}`}
      >
        {box}
      </button>
      <button
        type="button"
        data-opener
        aria-label={opening.label}
        onClick={opening.onOpen}
        className={`flex min-w-0 flex-1 cursor-pointer items-center py-2 pr-3 text-left hover:bg-white ${FOCUS}`}
      >
        {words}
      </button>
    </div>
  )
}
