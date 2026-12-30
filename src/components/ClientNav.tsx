import { useTranslation } from 'react-i18next'
import { AREA_ICONS, useReportDue } from '../lib/area'
import { goTo, HOME, MEASUREMENTS, needsAllRoom, ownPlaceOf, REMARKS, usePath } from '../lib/path'
import { Barbell } from './Barbell'
import { Footer, type NavItem } from './Footer'

/** A client's three places, and which one is open. */
function useOwnPlaces(): NavItem[] {
  const { t } = useTranslation()
  const path = usePath()
  const isDue = useReportDue()
  const open = ownPlaceOf(path)
  const place = (name: NonNullable<typeof open>, to: string, icon: NavItem['icon']): NavItem => ({
    path: to,
    label: t(`area.${name}`),
    icon,
    count: name === 'contact' && isDue ? 1 : undefined,
    current: path === to ? 'page' : open === name ? 'true' : undefined,
  })
  return [
    place('training', HOME, Barbell),
    place('progress', MEASUREMENTS, AREA_ICONS.progress),
    place('contact', REMARKS, AREA_ICONS.contact),
  ]
}

/** A client's way around the app on a phone. It is gone while something is filled in. */
export function ClientFooter() {
  const { t } = useTranslation()
  const places = useOwnPlaces()
  if (needsAllRoom(usePath())) return null
  return (
    <div data-own-nav className="contents">
      <Footer label={t('nav.title')} items={places} />
    </div>
  )
}

/** The same in the header, from a tablet up: three places need no pane. */
export function ClientHeaderNav() {
  const { t } = useTranslation()
  const places = useOwnPlaces()
  return (
    <nav aria-label={t('nav.title')} className="flex max-md:hidden lg:gap-2">
      {places.map(({ path, label, icon: Icon, count, current }) => (
        <button
          key={path}
          type="button"
          aria-label={count ? t('nav.waiting', { label, number: count }) : undefined}
          aria-current={current}
          onClick={() => goTo(path)}
          className="flex h-11 cursor-pointer items-center gap-1 border-3 border-transparent px-1.5 font-bold hover:bg-quiet focus-visible:outline-3 focus-visible:outline-action aria-[current]:border-ink aria-[current]:bg-signal lg:gap-2 lg:px-4 lg:text-lg"
        >
          <Icon className="size-6 flex-none" />
          {label}
          {count && (
            <span className="flex h-6 min-w-6 flex-none items-center justify-center rounded-full bg-ink px-1.5 text-sm font-bold text-white">
              {count}
            </span>
          )}
        </button>
      ))}
    </nav>
  )
}
