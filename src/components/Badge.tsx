import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { FADE } from './classes'

/**
 * The three kinds of badges: only an icon, an icon with a count, and a word with or without an icon.
 * They differ only in width; an icon alone is a square. A black one needs attention, a white one doesn't.
 */
type Kind = { icon: LucideIcon; count?: Count; word?: never } | { word: string; icon?: LucideIcon; count?: never }
/** Text for one that was counted only so far, such as "200+". */
type Count = number | string
type Look = Kind & { isDark?: boolean }

/** A badge that only shows. An icon needs a `label`, which a screen reader says instead of it and its count. */
export function Badge(
  props: { isDark?: boolean } & (
    | { icon: LucideIcon; count?: Count; label: string; word?: never }
    | { word: string; icon?: LucideIcon; count?: never; label?: never }
  ),
) {
  const { label } = props
  return (
    <span className={`relative ${lookOf(props)}`}>
      {label !== undefined && <span className="sr-only">{label}</span>}
      <Content {...props} />
    </span>
  )
}

/**
 * A badge that shows what it means: on a tap or a click, and on hovering and keyboard focus where
 * there is a pointer that hovers. It goes in a `BadgeLine`, which its tooltip is placed against, so
 * that it stays on the screen wherever in the line the badge is.
 */
export function TipBadge({
  id,
  label,
  tip,
  isOpen,
  onToggle,
  ...look
}: Look & { id: string; label: string; tip: string; isOpen: boolean; onToggle: () => void }) {
  const tipId = `tip-${id}`
  const shown = `${FADE} group-hover/badge:block group-hover/badge:opacity-100 group-has-[:focus-visible]/badge:block group-has-[:focus-visible]/badge:opacity-100 ${isOpen ? 'block' : 'hidden opacity-0'}`
  return (
    <li className="group/badge pointer-events-auto flex">
      <span className="relative flex">
        <button
          type="button"
          aria-label={label}
          aria-describedby={tipId}
          aria-expanded={isOpen}
          onClick={(event) => {
            event.stopPropagation()
            onToggle()
          }}
          className={`relative z-10 cursor-pointer before:absolute before:-inset-2.5 before:content-[''] focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action ${lookOf(look)}`}
        >
          <Content {...look} />
        </button>
        <span aria-hidden className={`absolute top-full left-1/2 z-20 mt-1 -ml-1.5 size-3 rotate-45 bg-ink ${shown}`} />
      </span>
      <span
        id={tipId}
        role="tooltip"
        className={`absolute top-full left-0 z-20 mt-2.5 w-58 max-w-full bg-ink px-3 py-2.5 text-sm leading-snug text-white shadow-[4px_4px_0_var(--color-signal)] ${shown}`}
      >
        <strong className="block font-extrabold">{label}</strong>
        {tip}
      </span>
    </li>
  )
}

/**
 * The badges' own line, a list of `TipBadge`s. Only they take clicks, so that the rest of it stays what is behind it.
 * Beside something else it takes all the room that is left, which the tooltips need.
 */
export function BadgeLine({ children }: { children: ReactNode }) {
  return <ul className="pointer-events-none relative flex min-w-0 grow flex-wrap gap-1.5 px-1">{children}</ul>
}

const lookOf = ({ count, word, isDark }: { count?: Count; word?: string; isDark?: boolean }) =>
  `flex h-6 min-w-6 flex-none items-center justify-center gap-1 border-2 border-ink leading-none font-extrabold shadow-[2px_2px_0_var(--color-ink)] md:h-6.5 md:min-w-6.5 ${
    word !== undefined ? 'px-1.5 text-xs md:text-sm' : count !== undefined ? 'px-1.5 text-xs' : ''
  } ${isDark ? 'bg-ink text-white' : 'bg-white text-ink'}`

/** What is in a badge. A count and an icon are only for the eyes; a word is read as it is. */
function Content({ icon: Icon, count, word }: Kind) {
  return (
    <>
      {Icon && <Icon aria-hidden strokeWidth={2.5} className="size-3.5 flex-none md:size-4" />}
      {count !== undefined && <span aria-hidden>{count}</span>}
      {word}
    </>
  )
}
