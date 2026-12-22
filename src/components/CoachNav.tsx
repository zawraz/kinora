import { useQuery } from 'convex/react'
import { ChevronDown, ClipboardCheck, Layers, PanelLeftClose, PanelLeftOpen, UserPlus, Users, type LucideIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { clientId, clientPath, goTo, HOME, INVITE, PLANS, reviewedClientId, REVIEWS, usePath } from '../lib/path'

const PANE_KEY = 'kinora:pane'
const FOCUS = 'focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-signal'
const ITEM = `flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-3 rounded-2xl px-3.5 text-left text-lg font-semibold hover:bg-white/15 aria-[current=page]:bg-signal aria-[current=page]:text-ink ${FOCUS}`

/** How many reviews wait for the coach. */
const usePending = () => useQuery(api.reviews.queue)?.length ?? 0

const COUNT = 'flex h-6 min-w-6 flex-none items-center justify-center rounded-full bg-signal px-1.5 text-sm font-bold text-ink ring-2 ring-ink'

/** Whether the pane is only icons: as it was left on this device, or on small windows to start with. */
function usePaneClosed() {
  const [isClosed, setIsClosed] = useState(() => {
    try {
      const saved = localStorage.getItem(PANE_KEY)
      if (saved !== null) return saved === 'closed'
    } catch {
      // Private mode or blocked storage.
    }
    return window.innerWidth < 1200
  })
  const change = (next: boolean) => {
    setIsClosed(next)
    try {
      localStorage.setItem(PANE_KEY, next ? 'closed' : 'open')
    } catch {
      // The choice lasts until the app closes.
    }
  }
  return [isClosed, change] as const
}

/**
 * A coach's way around the app: a pane beside the page, which can be only icons, or a footer on a
 * phone. `App` leaves room for both, and neither scrolls with the page.
 */
export function CoachNav() {
  return (
    <>
      <Pane />
      <Footer />
    </>
  )
}

function Pane() {
  const { t } = useTranslation()
  const [isClosed, setIsClosed] = usePaneClosed()
  const Toggle = isClosed ? PanelLeftOpen : PanelLeftClose

  return (
    <nav
      aria-label={t('nav.title')}
      data-pane={isClosed ? 'closed' : 'open'}
      className="fixed inset-y-0 left-0 z-30 hidden w-(--pane) flex-col gap-1 bg-ink px-3 pb-7 text-white md:flex"
    >
      <div className="flex h-header flex-none items-center">
        <button
          type="button"
          aria-label={t(isClosed ? 'nav.open' : 'nav.close')}
          onClick={() => setIsClosed(!isClosed)}
          className={`flex size-11 flex-none cursor-pointer items-center justify-center rounded-2xl hover:bg-white/15 ${isClosed ? 'mx-auto' : 'ml-0.5'} ${FOCUS}`}
        >
          <Toggle aria-hidden className="size-6" />
        </button>
      </div>
      <MyClients isClosed={isClosed} />
      <PaneItem path={PLANS} label={t('plans.title')} icon={Layers} isClosed={isClosed} />
      <PaneItem path={REVIEWS} label={t('review.title')} icon={ClipboardCheck} isClosed={isClosed} count={usePending()} />
      <div className="mt-auto pt-2">
        <PaneItem path={INVITE} label={t('home.invite')} icon={UserPlus} isClosed={isClosed} />
      </div>
    </nav>
  )
}

/** A way to a screen. In a closed pane its name is still there for screen readers and as a tooltip. */
function PaneItem({
  path,
  label,
  icon: Icon,
  isClosed,
  count = 0,
}: {
  path: string
  label: string
  icon: LucideIcon
  isClosed: boolean
  /** How many things wait there; nothing is shown for none. */
  count?: number
}) {
  const { t } = useTranslation()
  const here = usePath()
  const fullLabel = count > 0 ? t('nav.waiting', { label, number: count }) : label
  return (
    <button
      type="button"
      aria-label={fullLabel}
      title={isClosed ? fullLabel : undefined}
      aria-current={here === path ? 'page' : undefined}
      onClick={() => goTo(path)}
      className={`relative ${ITEM}`}
    >
      <Icon aria-hidden className="size-6 flex-none" />
      {!isClosed && <span className="truncate">{label}</span>}
      {count > 0 && <span className={`${COUNT} ${isClosed ? 'absolute top-0 right-0' : 'ml-auto'}`}>{count}</span>}
    </button>
  )
}

/** The way to the client cards, with a list of the clients that folds away. */
function MyClients({ isClosed }: { isClosed: boolean }) {
  const { t } = useTranslation()
  const clients = useQuery(api.coachings.clients) ?? []
  const path = usePath()
  const open = clientId(path) ?? reviewedClientId(path)
  const listId = useId()
  const [isFolded, setIsFolded] = useState(false)
  const hasList = !isClosed && clients.length > 0

  return (
    <div className="flex min-h-0 flex-col gap-1">
      <div className="flex flex-none items-center gap-1">
        <PaneItem path={HOME} label={t('home.clients')} icon={Users} isClosed={isClosed} />
        {hasList && (
          <button
            type="button"
            aria-label={t('nav.clientList')}
            aria-expanded={!isFolded}
            aria-controls={listId}
            onClick={() => setIsFolded(!isFolded)}
            className={`flex size-12 flex-none cursor-pointer items-center justify-center rounded-2xl hover:bg-white/15 ${FOCUS}`}
          >
            <ChevronDown aria-hidden className={`size-5 ${isFolded ? '' : 'rotate-180'}`} />
          </button>
        )}
      </div>
      {hasList && !isFolded && (
        // Only a list longer than the window scrolls, on its own.
        <ul id={listId} className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
          {clients.map(({ id, name }) => (
            <li key={id}>
              <button
                type="button"
                aria-current={open === id ? 'page' : undefined}
                onClick={() => goTo(clientPath(id))}
                className={`min-h-11 w-full cursor-pointer truncate rounded-2xl pr-3 pl-12.5 text-left font-medium hover:bg-white/15 aria-[current=page]:bg-signal aria-[current=page]:text-ink ${FOCUS}`}
              >
                {name ?? t('home.noName')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Footer() {
  const { t } = useTranslation()
  const here = usePath()
  const pending = usePending()
  const items: { path: string; label: string; icon: LucideIcon; count?: number }[] = [
    { path: HOME, label: t('nav.clients'), icon: Users },
    { path: PLANS, label: t('nav.plans'), icon: Layers },
    { path: REVIEWS, label: t('nav.reviews'), icon: ClipboardCheck, count: pending },
    { path: INVITE, label: t('nav.invite'), icon: UserPlus },
  ]
  return (
    <nav
      aria-label={t('nav.title')}
      className="fixed inset-x-0 bottom-0 z-30 flex h-(--footer) bg-ink pb-[env(safe-area-inset-bottom)] text-white md:hidden"
    >
      {items.map(({ path, label, icon: Icon, count = 0 }) => (
        <button
          key={path}
          type="button"
          aria-label={count > 0 ? t('nav.waiting', { label, number: count }) : undefined}
          aria-current={here === path ? 'page' : undefined}
          onClick={() => goTo(path)}
          className={`group flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 px-0.5 text-xs font-semibold min-[23rem]:text-sm ${FOCUS}`}
        >
          <span className="relative flex h-8 w-14 items-center justify-center rounded-2xl group-aria-[current=page]:bg-signal group-aria-[current=page]:text-ink">
            <Icon aria-hidden className="size-6" />
            {count > 0 && <span className={`${COUNT} absolute -top-1 -right-1`}>{count}</span>}
          </span>
          <span className="max-w-full truncate">{label}</span>
        </button>
      ))}
    </nav>
  )
}
