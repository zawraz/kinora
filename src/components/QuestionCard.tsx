import { useEffect, useRef, type ReactNode } from 'react'
import { Moving } from './Moving'
import { Peek } from './Peek'
import { MOVES } from '../lib/moves'

/** A card in a deck of questions: its name and its colour, such as `bg-card-a`. */
export type DeckEntry = { name: string; look: string }

/**
 * The card of a deck being filled in, with the ones after it peeking out from behind. Give each card
 * its own `key`, so that it slides in like the exercises in a training. A card that comes after
 * another one (`isNext`) is brought to its top and read from its heading.
 */
export function QuestionCard({
  card,
  under,
  isNext,
  isTight = false,
  aside,
  children,
}: {
  card: DeckEntry
  /** The cards after this one, the nearest first. */
  under: DeckEntry[]
  isNext: boolean
  /** For a deck with tall cards: on a low screen it has less room around, and on a very low one only the next card peeks out. */
  isTight?: boolean
  /** Floats at the right of the name, whose first line makes room for it. */
  aside?: ReactNode
  children: ReactNode
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!isNext) return
    // The button that brought the card may be off by now, and the page scrolled down to it.
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const behind = under.slice(0, 3)

  return (
    <div className="flex flex-1 flex-col motion-safe:animate-card">
      {behind.toReversed().map(({ name, look }, place) => (
        <Peek
          // Two may have the same name, such as an exercise of the library and one of the coach's own.
          key={behind.length - place}
          name={name}
          className={`${['mx-2', 'mx-4', 'mx-6'][behind.length - 1 - place]} ${place > 0 ? '-mt-3' : ''} ${isTight ? (place < behind.length - 1 ? 'tiny:hidden' : 'tiny:mt-0') : ''} ${look}`}
        />
      ))}
      <Moving as="article" only={MOVES} className={`relative flex flex-1 flex-col gap-5 slab p-4 md:gap-7 md:p-8 ${isTight ? 'short:gap-4 tiny:gap-2 tiny:py-3 md:short:gap-4 md:short:py-5' : ''} ${behind.length > 0 ? '-mt-3' : ''} ${card.look}`}>
        <div>
          {aside}
          <h2 ref={heading} tabIndex={-1} className="text-2xl leading-tight font-extrabold tracking-tight wrap-anywhere outline-none md:text-4xl">
            {card.name}
          </h2>
        </div>
        {children}
      </Moving>
    </div>
  )
}
