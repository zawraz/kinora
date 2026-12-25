import type { ReactNode } from 'react'

/**
 * A body map with what is said about it: beside each other where there is room for both, which also
 * depends on whether the coach's pane is open, and below each other everywhere else. The map can ask
 * for the width too, as `@min-…`.
 *
 * The two figures take 27rem with their frame, so from 51.25rem there is room for a list of 20rem. The
 * limits are away from the widths of usual screens, where a scroll bar would switch between the two.
 */
export function MapLayout({ map, children }: { map: ReactNode; children?: ReactNode }) {
  return (
    <div className="@container">
      <div className="flex flex-col gap-6 lg:@min-[51.25rem]:flex-row lg:@min-[51.25rem]:items-start lg:@min-[51.25rem]:gap-10">
        <section className="flex min-w-0 flex-col gap-4 slab bg-panel p-4 md:p-5 lg:@min-[51.25rem]:flex-1">{map}</section>
        {children && (
          <div className="flex min-w-0 flex-col gap-6 lg:@min-[51.25rem]:w-80 lg:@min-[51.25rem]:flex-none lg:@min-[54rem]:w-88">
            {children}
          </div>
        )}
      </div>
    </div>
  )
}
