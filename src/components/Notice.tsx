import { Lock } from 'lucide-react'
import type { ReactNode } from 'react'

/** Why something isn't possible now: in a sentence, and then what can be done about it, if anything. */
export function Notice({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="flex max-w-3xl flex-col items-start gap-4 slab bg-quiet p-5 md:p-6">
      <p className="flex gap-4 text-lg md:text-xl">
        <Lock aria-hidden className="size-7 flex-none" />
        <span className="min-w-0">
          <strong className="block">{title}</strong>
          {text}
        </span>
      </p>
      {children}
    </div>
  )
}
