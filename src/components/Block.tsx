import type { ComponentType, ReactNode } from 'react'

/** Blocks beside each other on a computer, the first one wider; one alone takes the whole width. */
export function Blocks({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-6 empty:hidden md:gap-8 lg:items-start lg:has-[>:nth-child(2)]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      {children}
    </div>
  )
}

/** A card with a title, and something small beside it, such as a count or a button. */
export function Block({
  title,
  icon: Icon,
  aside,
  look = 'bg-card-a',
  children,
}: {
  title: string
  /** Before the title. */
  icon?: ComponentType<{ className?: string }>
  aside?: ReactNode
  /** Its colour. */
  look?: string
  children: ReactNode
}) {
  return (
    <section className={`flex min-w-0 flex-col gap-4 slab p-4 md:p-5 ${look}`}>
      {/* What is beside the title goes below it only where the longest word has no room. */}
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className={`max-w-full grow basis-[min-content] text-xl font-extrabold wrap-break-word md:text-2xl ${Icon ? 'flex items-center gap-3' : ''}`}>
          {Icon && <Icon aria-hidden className="size-6 flex-none" />}
          {title}
        </h2>
        {aside}
      </header>
      {children}
    </section>
  )
}
