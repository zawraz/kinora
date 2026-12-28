import type { ComponentType, ReactNode } from 'react'

/** Numbers under each other, each a `NumberRow`. */
export function NumberRows({ className = '', children }: { className?: string; children: ReactNode }) {
  return <dl className={`flex flex-col gap-2 ${className}`}>{children}</dl>
}

/** A number in large print after its icon and name. */
export function NumberRow({ icon: Icon, label, value }: { icon: ComponentType<{ className?: string }>; label: string; value: ReactNode }) {
  return (
    <div className="flex min-h-14 items-center gap-3 bg-panel px-4 py-2 max-[24rem]:gap-2 max-[24rem]:px-2.5">
      <Icon aria-hidden className="size-6 flex-none" />
      <dt className="min-w-0 flex-1 leading-snug">{label}</dt>
      <dd className="flex-none text-xl font-extrabold max-[24rem]:text-lg">{value}</dd>
    </div>
  )
}
