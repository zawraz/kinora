import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { goTo } from '../lib/path'
import { COUNT } from './classes'

/** A way to a screen in the navigation. */
export type NavItem = {
  path: string
  label: string
  icon: ComponentType<{ className?: string }>
  /** How many things wait there, as it is shown; missing when none do. */
  count?: number | string
  /** `page` when it is the open screen, `true` when that is a screen of it. */
  current?: 'page' | 'true'
}

/** The navigation at the bottom of a phone. `App` leaves room for it, and it doesn't scroll with the page. */
export function Footer({ label, items }: { label: string; items: NavItem[] }) {
  const { t } = useTranslation()
  return (
    <nav
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-30 flex h-(--footer) bg-ink pb-[env(safe-area-inset-bottom)] text-white md:hidden"
    >
      {items.map(({ path, label, icon: Icon, count, current }) => (
        <button
          key={path}
          type="button"
          aria-label={count ? t('nav.waiting', { label, number: count }) : undefined}
          aria-current={current}
          onClick={() => goTo(path)}
          className="group flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 px-0.5 text-xs font-semibold focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-signal min-[23rem]:text-sm"
        >
          <span className="relative flex h-8 w-14 items-center justify-center rounded-2xl group-aria-[current]:bg-signal group-aria-[current]:text-ink">
            <Icon className="size-6" />
            {count && <span className={`${COUNT} absolute -top-1 -right-1`}>{count}</span>}
          </span>
          <span className="max-w-full truncate">{label}</span>
        </button>
      ))}
    </nav>
  )
}
