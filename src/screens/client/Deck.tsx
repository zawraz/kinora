import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export type DeckCard = {
  key: string
  name: string
  content: ReactNode
}

const behavior = (): ScrollBehavior =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'

const isSameSet = (a: string, b: string) => a.split(',').sort().join() === b.split(',').sort().join()

/**
 * Cards to swipe through one at a time, the one in view centred with a sliver of its neighbours on
 * both sides. The tabs above say where you are and take you to any card.
 */
export function Deck({
  cards,
  start,
  isWhole = false,
  tabs,
}: {
  cards: DeckCard[]
  /** The card to open on. When it changes to another card, the deck goes there. */
  start: number
  /** Every card shows all it has, on a page that is as tall as that takes. */
  isWhole?: boolean
  /** Given the card in view and what takes the deck to another. */
  tabs: (key: string, go: (key: string) => void) => ReactNode
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState(start)
  const startKey = cards[start]?.key
  // The card a tab sent the deck to. Until the deck gets there, the cards it slides past are
  // not "here", or the tabs would flicker through them.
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
    <div className="flex flex-1 flex-col gap-3 [--edge:1.5rem] md:[--edge:3rem]">
      {tabs(cards[shown]!.key, (key) => go(cards.findIndex((each) => each.key === key)))}
      <div
        ref={scroller}
        onScroll={onScroll}
        // Its own height counts for nothing, so a long training scrolls instead of making the page taller.
        className={`-mx-(--edge) flex ${isWhole ? 'flex-auto' : 'flex-[1_1_0px]'} min-h-[17rem] snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}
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
    </div>
  )
}
