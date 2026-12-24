import { ChevronDown } from 'lucide-react'
import { useId, type ComponentType, type ReactNode } from 'react'
import { useIsPhone } from '../lib/useIsPhone'

/**
 * A block with a heading, in a list. On a phone it folds: the list keeps which one `isOpen`, so that
 * opening one closes the other. On a computer it is always open.
 */
export function FoldingBlock({
  icon: Icon,
  title,
  summary,
  badge,
  isUrgent = false,
  isOpen,
  onToggle,
  children,
}: {
  icon: ComponentType<{ className?: string }>
  title: string
  /** Said under the title where the block folds. */
  summary?: string
  /** A `Badge`, shown whether the block is folded or not. */
  badge?: ReactNode
  /** A yellow heading, for what needs attention. */
  isUrgent?: boolean
  isOpen: boolean
  onToggle: () => void
  children: ReactNode
}) {
  const id = useId()
  const folds = useIsPhone()
  const isShown = isOpen || !folds
  const line = (
    <>
      <Icon className="size-6 flex-none" />
      {/* On the narrowest phones the badge goes below the title rather than break its words. */}
      <span className="flex min-w-0 flex-1 items-center gap-x-3 gap-y-1 max-[23rem]:flex-wrap">
        <span className="min-w-0 flex-1 max-[23rem]:flex-auto">
          <strong className="block text-lg leading-snug font-bold wrap-anywhere md:text-xl">{title}</strong>
          {folds && summary && <span className="block leading-snug">{summary}</span>}
        </span>
        {badge}
      </span>
    </>
  )
  const look = `flex w-full items-center gap-3 border-ink px-4 py-2 text-left font-sans min-h-14 md:min-h-13 md:px-5 ${isShown ? 'border-b-3' : ''} ${isUrgent ? 'bg-signal' : 'bg-quiet'}`

  return (
    <li className="flex min-w-0 flex-col slab bg-white">
      <h3>
        {folds ? (
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={id}
            onClick={onToggle}
            className={`cursor-pointer focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action ${look}`}
          >
            {line}
            <ChevronDown aria-hidden strokeWidth={2.5} className={`size-6 flex-none ${isOpen ? 'rotate-180' : ''}`} />
          </button>
        ) : (
          <span className={look}>{line}</span>
        )}
      </h3>
      <div id={id} hidden={!isShown} className={isShown ? 'flex flex-1 flex-col gap-1 p-4 md:p-5' : ''}>
        {isShown && children}
      </div>
    </li>
  )
}
