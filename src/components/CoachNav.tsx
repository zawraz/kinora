import { useQuery } from 'convex/react'
import {
  ChevronDown,
  ClipboardCheck,
  House,
  Layers,
  MessageCircle,
  PanelLeftClose,
  PanelLeftOpen,
  UserPlus,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useId, useRef, useState, type ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { MAX_COMMENTS_SHOWN } from '../../convex/model/comments'
import {
  clientPath,
  goTo,
  HOME,
  INVITE,
  openedClient,
  partOf,
  PLANS,
  REVIEWS,
  usePath,
  type ClientPart,
} from '../lib/path'
import { remarkCount } from '../lib/remarks'
import { Barbell } from './Barbell'

const PANE_KEY = 'kinora:pane'
const FOCUS = 'focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-signal'
const ITEM = `flex min-h-12 w-full min-w-0 cursor-pointer items-center gap-3 rounded-2xl px-3.5 text-left text-lg font-semibold hover:bg-white/15 aria-[current=page]:bg-signal aria-[current=page]:text-ink ${FOCUS}`

/** How many reviews wait for the coach. */
const usePending = () => useQuery(api.reviews.queue)?.length ?? 0

const COUNT = 'flex h-6 min-w-6 flex-none items-center justify-center rounded-full bg-signal px-1.5 text-sm font-bold text-ink ring-2 ring-ink'

type Icon = ComponentType<{ className?: string }>

/** The parts of an open client. `short` is for the footer, where there is little room. */
const PARTS = [
  { part: 'about', label: 'client.parts.about', short: 'client.parts.about', icon: UserRound },
  { part: 'plan', label: 'client.parts.plan', short: 'nav.plan', icon: Barbell },
  { part: 'comments', label: 'client.parts.comments', short: 'client.parts.comments', icon: MessageCircle },
] as const satisfies { part: ClientPart; label: string; short: string; icon: Icon }[]

/** The client whose page is open, with their parts and what waits in each; null on any other screen. */
function useOpenClient() {
  const { t } = useTranslation()
  const opened = openedClient(usePath())
  const clients = useQuery(api.coachings.clients)
  const newComments = useQuery(api.comments.freshCount, opened ? { clientId: opened.id } : 'skip') ?? 0
  if (!opened) return null
  const { id, page } = opened
  const client = clients?.find((each) => each.id === id)
  return {
    id,
    name: client && (client.name ?? t('home.noName')),
    parts: PARTS.map(({ part, label, short, icon }) => ({
      path: clientPath(id, part),
      label: t(label),
      short: t(short),
      icon: icon as Icon,
      /** As it is shown; missing when nothing waits there. */
      count: part === 'comments' && newComments > 0 ? remarkCount(newComments, undefined, MAX_COMMENTS_SHOWN) : undefined,
      // A page opened from a part keeps that part marked.
      current: page === part ? ('page' as const) : partOf(page) === part ? ('true' as const) : undefined,
    })),
  }
}
type Part = NonNullable<ReturnType<typeof useOpenClient>>['parts'][number]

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
      <PaneItem path={HOME} label={t('nav.home')} icon={House} isClosed={isClosed} isMarked={false} />
      <div role="separator" className="mx-3.5 my-2 flex-none border-t-2 border-white/40" />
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
  isMarked = true,
}: {
  path: string
  label: string
  icon: LucideIcon
  isClosed: boolean
  /** How many things wait there; nothing is shown for none. */
  count?: number
  /** Whether it is marked while its screen is open; not when another item for the same screen is. */
  isMarked?: boolean
}) {
  const { t } = useTranslation()
  const here = usePath()
  const fullLabel = count > 0 ? t('nav.waiting', { label, number: count }) : label
  return (
    <button
      type="button"
      aria-label={fullLabel}
      title={isClosed ? fullLabel : undefined}
      aria-current={isMarked && here === path ? 'page' : undefined}
      onClick={() => goTo(path)}
      className={`relative ${ITEM}`}
    >
      <Icon aria-hidden className="size-6 flex-none" />
      {!isClosed && <span className="truncate">{label}</span>}
      {count > 0 && <span className={`${COUNT} ${isClosed ? 'absolute top-0 right-0' : 'ml-auto'}`}>{count}</span>}
    </button>
  )
}

/** The way to the client cards, with a list of the clients that folds away to the open one. */
function MyClients({ isClosed }: { isClosed: boolean }) {
  const { t } = useTranslation()
  const clients = useQuery(api.coachings.clients) ?? []
  const open = useOpenClient()
  const listId = useId()
  const [isFolded, setIsFolded] = useState(false)
  const hasList = !isClosed && clients.length > 0
  const shown = isFolded ? clients.filter(({ id }) => id === open?.id) : clients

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
      {hasList && shown.length > 0 && (
        // Only a list longer than the window scrolls, on its own.
        <ul id={listId} className="flex min-h-0 flex-col gap-0.5 overflow-y-auto">
          {shown.map(({ id, name }) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => goTo(clientPath(id))}
                className={`min-h-11 w-full cursor-pointer truncate rounded-2xl pr-3 pl-12.5 text-left hover:bg-white/15 ${open?.id === id ? 'font-extrabold' : 'font-medium'} ${FOCUS}`}
              >
                {name ?? t('home.noName')}
              </button>
              {open?.id === id && <Parts key={id} label={open.name} parts={open.parts} isClosed={false} />}
            </li>
          ))}
        </ul>
      )}
      {isClosed && open && <Parts label={open.name} parts={open.parts} isClosed />}
    </div>
  )
}

/** The parts of the open client, with a line beside them; in a closed pane only their icons. */
function Parts({ label, parts, isClosed }: { label: string | undefined; parts: Part[]; isClosed: boolean }) {
  const { t } = useTranslation()
  const list = useRef<HTMLUListElement>(null)
  // In a list longer than the window, the open client may be out of sight.
  useEffect(() => {
    // In braces: browsers may return a promise here, which React would take for a cleanup.
    list.current?.scrollIntoView?.({ block: 'nearest' })
  }, [])
  return (
    <ul
      ref={list}
      aria-label={label}
      className={`flex flex-none flex-col gap-0.5 border-l-2 border-white/40 ${isClosed ? 'mb-1 pl-1' : 'mt-0.5 mb-3 ml-16 pl-2'}`}
    >
      {parts.map(({ path, label, icon: Icon, count, current }) => {
        const fullLabel = count ? t('nav.waiting', { label, number: count }) : label
        return (
          <li key={path}>
            <button
              type="button"
              aria-label={fullLabel}
              title={isClosed ? fullLabel : undefined}
              aria-current={current}
              onClick={() => goTo(path)}
              className={`relative flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-2xl text-left font-medium hover:bg-white/15 aria-[current]:bg-signal aria-[current]:text-ink ${isClosed ? 'justify-center' : 'px-2.5'} ${FOCUS}`}
            >
              <Icon className="size-5 flex-none" />
              {!isClosed && <span className="truncate">{label}</span>}
              {count && <span className={`${COUNT} ${isClosed ? 'absolute top-0 right-0' : 'ml-auto'}`}>{count}</span>}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** The usual ways around the app, or the parts of the open client in their place. */
function Footer() {
  const { t } = useTranslation()
  const here = usePath()
  const pending = usePending()
  const open = useOpenClient()
  const usual = [
    { path: HOME, label: t('nav.clients'), icon: Users, count: undefined },
    { path: PLANS, label: t('nav.plans'), icon: Layers, count: undefined },
    { path: REVIEWS, label: t('nav.reviews'), icon: ClipboardCheck, count: pending || undefined },
    { path: INVITE, label: t('nav.invite'), icon: UserPlus, count: undefined },
  ].map((item) => ({ ...item, icon: item.icon as Icon, current: here === item.path ? ('page' as const) : undefined }))
  const items = open ? open.parts.map(({ short, ...part }) => ({ ...part, label: short })) : usual
  return (
    <nav
      aria-label={open?.name ?? t('nav.title')}
      className="fixed inset-x-0 bottom-0 z-30 flex h-(--footer) bg-ink pb-[env(safe-area-inset-bottom)] text-white md:hidden"
    >
      {items.map(({ path, label, icon: Icon, count, current }) => (
        <button
          key={path}
          type="button"
          aria-label={count ? t('nav.waiting', { label, number: count }) : undefined}
          aria-current={current}
          onClick={() => goTo(path)}
          className={`group flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 px-0.5 text-xs font-semibold min-[23rem]:text-sm ${FOCUS}`}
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
