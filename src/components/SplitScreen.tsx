import type { ReactNode } from 'react'

/** A picture and what to do about it: one above the other on a phone, side by side on a desktop. */
export function SplitScreen({ picture, children }: { picture: ReactNode; children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col md:flex-row">
      <section className="flex flex-col justify-center overflow-hidden px-6 pt-2 md:flex-1 md:border-r-3 md:border-ink md:bg-panel md:p-12">
        {picture}
      </section>
      <section className="flex flex-1 flex-col justify-center p-6 md:p-12">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 md:max-w-xl md:flex-none md:gap-7">
          {children}
        </div>
      </section>
    </main>
  )
}
