import { Check } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export type DeckCard = {
  key: string
  /** A short name for the plate above the deck, such as "A", or an icon. */
  short: ReactNode
  name: string
  /** The plate shows `short` also when the card is in view; the name is only for screen readers. */
  isShortOnly?: boolean
  isDone: boolean
  content: ReactNode
}

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'

const behavior = (): ScrollBehavior =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'

const isSameSet = (a: string, b: string) => a.split(',').sort().join() === b.split(',').sort().join()

/**
 * Cards to swipe through one at a time, the one in view centred with a sliver of its neighbours on
 * both sides. A row of plates above, or `tabs` instead, says where you are and takes you to any card. The footer, if
 * any, is for the card in view and stays at the bottom of the screen.
 */
export function Deck({
  label,
  cards,
  start,
  isLow = false,
  isWhole = false,
  footer,
  tabs,
}: {
  label: string
  cards: DeckCard[]
  /** The card to open on. When it changes to another card, the deck goes there. */
  start: number
  /** For a screen with more around the deck: the cards can get lower before the page scrolls. */
  isLow?: boolean
  /** Every card shows all it has, on a page that is as tall as that takes. */
  isWhole?: boolean
  footer?: (place: number) => ReactNode
  /** Instead of the plates, given the card in view and what takes the deck to another. */
  tabs?: (key: string, go: (key: string) => void) => ReactNode
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState(start)
  const startKey = cards[start]?.key
  // The card a plate sent the deck to. Until the deck gets there, the cards it slides past are
  // not "here", or the plates would flicker through them.
  const target = useRef<number | null>(null)
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined)
  // The deck stays on its card when that one changes places.
  const keyHere = useRef(startKey)
  const show = (index: number) => {
    keyHere.current = cards[index]?.key
    setPlace(index)
  }

  const slides = () => Array.from(scroller.current?.querySelectorAll<HTMLElement>(':scope > [data-card]') ?? [])
  const go = (index: number, how: ScrollBehavior = behavior()) => {
    const box = scroller.current
    const slide = slides()[index]
    if (!box || !slide) return
    const left = slide.offsetLeft - (box.clientWidth - slide.offsetWidth) / 2
    if (how === 'smooth' && Math.abs(box.scrollLeft - left) > 1) {
      target.current = index
      clearTimeout(settle.current)
      // In case the slide never reports its end.
      settle.current = setTimeout(() => (target.current = null), 1000)
    }
    box.scrollTo?.({ left, behavior: how })
    show(index)
  }

  // Opens on the card to start with, without a slide to it.
  useLayoutEffect(() => go(start, 'auto'), [])
  useEffect(() => () => clearTimeout(settle.current), [])
  const order = cards.map(({ key }) => key).join()
  useLayoutEffect(() => {
    const index = cards.findIndex(({ key }) => key === keyHere.current)
    if (index === -1) keyHere.current = cards[Math.min(place, cards.length - 1)]?.key
    else if (index !== place) go(index, 'auto')
  }, [order])
  const opened = useRef({ startKey, order })
  useEffect(() => {
    const before = opened.current
    opened.current = { startKey, order }
    // The same cards in another order: one was moved, and the deck stays on its own.
    const isMoved = order !== before.order && isSameSet(order, before.order)
    if (startKey !== before.startKey && !isMoved) go(start)
  }, [startKey, order])

  const onScroll = () => {
    const box = scroller.current
    if (!box) return
    const middle = box.scrollLeft + box.clientWidth / 2
    let nearest = 0
    slides().forEach((slide, index) => {
      const distance = (each: HTMLElement) => Math.abs(each.offsetLeft + each.offsetWidth / 2 - middle)
      if (distance(slide) < distance(slides()[nearest]!)) nearest = index
    })
    if (target.current !== null) {
      if (nearest === target.current) target.current = null
      return
    }
    if (nearest !== place) show(nearest)
  }
  const shown = Math.min(place, cards.length - 1)

  return (
    // The deck reaches the window's edges: `--edge` is the page's own padding, which it undoes.
    <div className={`flex flex-1 flex-col ${tabs ? 'gap-3' : 'gap-4'} [--edge:1.5rem] md:[--edge:3rem]`}>
      {tabs ? (
        tabs(cards[shown]!.key, (key) => go(cards.findIndex((each) => each.key === key)))
      ) : (
        <div role="group" aria-label={label} className="flex gap-1.5">
          {cards.map(({ key, short, name, isShortOnly, isDone }, index) => {
            const isHere = index === shown
            return (
              <button
                key={key}
                type="button"
                aria-label={name}
                aria-current={isHere ? 'true' : undefined}
                onClick={() => go(index)}
                className={`grid h-9 min-w-0 cursor-pointer grid-cols-[minmax(0,1fr)] place-items-center overflow-hidden border-3 border-ink px-1.5 font-extrabold whitespace-nowrap transition-[flex-grow,background-color,color] duration-200 ease-out motion-reduce:transition-none ${
                  isHere ? 'flex-[3_1_0] bg-signal' : isDone ? 'flex-[1_1_0] bg-ink text-white' : 'flex-[1_1_0] bg-quiet'
                } ${FOCUS}`}
              >
                {/* Both labels stay in place, one over the other, and fade into each other while the
                    plate grows or shrinks, so its width never jumps. */}
                <span
                  aria-hidden
                  className={`max-w-full truncate transition-opacity duration-200 [grid-area:1/1] motion-reduce:transition-none ${isHere ? 'opacity-100' : 'opacity-0'}`}
                >
                  {isShortOnly ? short : name}
                </span>
                <span
                  aria-hidden
                  className={`flex items-center gap-1 transition-opacity duration-200 [grid-area:1/1] motion-reduce:transition-none ${isHere ? 'opacity-0' : 'opacity-100'}`}
                >
                  {short}
                  {isDone && <Check strokeWidth={4} className="size-3.5 flex-none" />}
                </span>
              </button>
            )
          })}
        </div>
      )}
      <div
        ref={scroller}
        onScroll={onScroll}
        // Its own height counts for nothing, so a long training scrolls instead of making the page taller.
        className={`-mx-(--edge) flex ${isWhole ? 'flex-auto' : 'flex-[1_1_0px]'} snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${isLow ? 'min-h-[17rem]' : 'min-h-[24rem]'}`}
      >
        <div aria-hidden className="w-[calc(var(--edge)-0.75rem)] flex-none" />
        {cards.map(({ key, name, content }, index) => (
          <div
            key={key}
            data-card
            role="group"
            aria-label={name}
            inert={index !== shown}
            className="flex w-[calc(100%-2*var(--edge))] flex-none snap-center flex-col"
          >
            {content}
          </div>
        ))}
        <div aria-hidden className="w-[calc(var(--edge)-0.75rem)] flex-none" />
      </div>
      {footer && <DeckFooter>{footer(shown)}</DeckFooter>}
    </div>
  )
}

/** Stays at the bottom of the screen, edge to edge, below the deck. Nothing at all without content. */
function DeckFooter({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <div className="sticky bottom-0 z-10 -mx-(--edge) flex flex-wrap gap-3 border-t-3 border-ink bg-concrete px-(--edge) pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      {children}
    </div>
  )
}
