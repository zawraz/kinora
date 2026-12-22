import { Check } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export type DeckCard = {
  key: string
  /** A short name for the plate above the deck, such as "A", or an icon. */
  short: ReactNode
  name: string
  isDone: boolean
  content: ReactNode
}

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'

const behavior = (): ScrollBehavior =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'

/**
 * Cards to swipe through one at a time, the one in view centred with a sliver of its neighbours on
 * both sides. A row of plates above says where you are and takes you to any card. The footer, if
 * any, is for the card in view and stays at the bottom of the screen.
 */
export function Deck({
  label,
  cards,
  start,
  footer,
}: {
  label: string
  cards: DeckCard[]
  /** The card to open on. When it changes to another card, the deck goes there. */
  start: number
  footer?: (place: number) => ReactNode
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState(start)
  const startKey = cards[start]?.key

  const slides = () => Array.from(scroller.current?.querySelectorAll<HTMLElement>(':scope > [data-card]') ?? [])
  const go = (index: number, how: ScrollBehavior = behavior()) => {
    const box = scroller.current
    const slide = slides()[index]
    if (!box || !slide) return
    box.scrollTo?.({ left: slide.offsetLeft - (box.clientWidth - slide.offsetWidth) / 2, behavior: how })
    setPlace(index)
  }

  // Opens on the card to start with, without a slide to it.
  useLayoutEffect(() => go(start, 'auto'), [])
  const opened = useRef(startKey)
  useEffect(() => {
    if (startKey === opened.current) return
    opened.current = startKey
    go(start)
  }, [startKey])

  const onScroll = () => {
    const box = scroller.current
    if (!box) return
    const middle = box.scrollLeft + box.clientWidth / 2
    let nearest = 0
    slides().forEach((slide, index) => {
      const distance = (each: HTMLElement) => Math.abs(each.offsetLeft + each.offsetWidth / 2 - middle)
      if (distance(slide) < distance(slides()[nearest]!)) nearest = index
    })
    if (nearest !== place) setPlace(nearest)
  }
  const shown = Math.min(place, cards.length - 1)

  return (
    // The deck reaches the window's edges: `--edge` is the page's own padding, which it undoes.
    <div className="flex min-h-0 flex-1 flex-col gap-4 [--edge:1.5rem] md:[--edge:3rem]">
      <div role="group" aria-label={label} className="flex gap-1.5">
        {cards.map(({ key, short, name, isDone }, index) => {
          const isHere = index === shown
          return (
            <button
              key={key}
              type="button"
              aria-label={name}
              aria-current={isHere ? 'true' : undefined}
              onClick={() => go(index)}
              className={`flex h-9 min-w-0 cursor-pointer items-center justify-center gap-1 overflow-hidden border-3 border-ink px-1.5 font-extrabold whitespace-nowrap transition-[flex-grow] duration-150 motion-reduce:transition-none ${
                isHere ? 'flex-[3_1_0] bg-signal' : isDone ? 'flex-[1_1_0] bg-ink text-white' : 'flex-[1_1_0] bg-quiet'
              } ${FOCUS}`}
            >
              {isHere ? <span className="truncate">{name}</span> : short}
              {isDone && !isHere && <Check aria-hidden strokeWidth={4} className="size-3.5 flex-none" />}
            </button>
          )
        })}
      </div>
      <div
        ref={scroller}
        onScroll={onScroll}
        className="-mx-(--edge) flex min-h-[24rem] flex-1 snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
