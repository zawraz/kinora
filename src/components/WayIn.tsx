import type { ComponentType, ReactNode } from 'react'

/** The compact ways in to someone's pages: rows on a phone, tiles beside each other on a computer. */
export function WaysIn({ children }: { children: ReactNode }) {
  return <div className="grid gap-2.5 md:grid-cols-3 md:gap-4 lg:grid-cols-5">{children}</div>
}

/** A way in to a page, in `WaysIn`. Yellow when something there needs attention, which its badge names. */
export function WayIn({
  icon: Icon,
  title,
  fact,
  badge,
  isUrgent = false,
  onOpen,
}: {
  icon: ComponentType<{ className?: string }>
  title: string
  /** At most one short fact from the page, such as "82.4 kg". */
  fact?: string
  /** A `Badge`. */
  badge?: ReactNode
  isUrgent?: boolean
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex min-h-13 min-w-0 cursor-pointer items-center gap-3 slab px-3.5 py-2 text-left focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action md:grid md:min-h-31 md:grid-cols-[1fr_auto] md:content-start md:gap-x-2 md:gap-y-1.5 md:p-4 ${isUrgent ? 'bg-signal' : 'bg-card-a'}`}
    >
      <Icon className="size-6 flex-none md:size-7" />
      <strong className="min-w-0 flex-1 text-lg leading-tight wrap-anywhere md:order-1 md:col-span-2">{title}</strong>
      {fact && <span className="flex-none md:order-2 md:col-span-2">{fact}</span>}
      {/* Keeps the name on the line below the icon. */}
      {badge ?? <span className="max-md:hidden" />}
    </button>
  )
}
