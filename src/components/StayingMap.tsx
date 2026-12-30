import type { ReactNode } from 'react'

/**
 * Like `MapLayout`, but the map stays in view while the list beside or below it scrolls. A window too
 * low for both, such as a phone on its side, scrolls everything.
 */
export function StayingMap({ map, children }: { map: ReactNode; children: ReactNode }) {
  return (
    <div className="@container">
      <div className="flex flex-col gap-6 lg:@min-[51.25rem]:flex-row lg:@min-[51.25rem]:items-start lg:@min-[51.25rem]:gap-10">
        <section className="top-[calc(var(--spacing-header)+0.5rem)] z-10 flex min-w-0 flex-col gap-4 slab bg-panel p-3 max-lg:[@media(min-height:36rem)]:sticky md:p-5 lg:@min-[51.25rem]:flex-1 lg:@min-[51.25rem]:[@media(min-height:52rem)]:sticky">
          {map}
        </section>
        <div className="flex min-w-0 flex-col gap-6 lg:@min-[51.25rem]:w-80 lg:@min-[51.25rem]:flex-none lg:@min-[54rem]:w-88">{children}</div>
      </div>
    </div>
  )
}
