import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { ChevronRight, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { SIDES, type Side } from '../../../convex/model/bodyFigure'
import { isOnFigure, roundedPlace } from '../../../convex/model/bodyPlaces'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { ICON_BUTTON } from '../../components/classes'
import { MapLayout } from '../../components/MapLayout'
import { Moving } from '../../components/Moving'
import { DotMark, PointFigure, SideChoice, type Dot } from '../../components/PointFigure'
import { Said } from '../../components/Said'
import { Sheet } from '../../components/Sheet'
import { ShowMore } from '../../components/ShowMore'
import { currentLanguage } from '../../i18n'
import { dayOf, formatPastDay, formatPastDays } from '../../lib/dates'
import { authorName } from '../../lib/names'
import { middleOf, placeName, placeUnder, pointProblem, pointUnder } from '../../lib/points'
import { useFailure } from '../../lib/useFailure'
import { useFocusAfterLeaving } from '../../lib/useFocusAfterLeaving'
import { useIsPhone } from '../../lib/useIsPhone'
import { useKept } from '../../lib/useKept'
import { useOpenItem, withOpen } from '../../lib/useOpenItem'
import { useToday } from '../../lib/useToday'
import { EarlierPointSheet, PointSheet, type PointFields } from './PointSheet'

export type Points = NonNullable<FunctionReturnType<typeof api.bodyPoints.ofClient>>
type Point = Points['current'][number]
type PointId = Id<'bodyPoints'>

/** How many earlier points come at a time. */
const EARLIER_AT_ONCE = 10
/** How far from its middle a point takes a tap, in rem: 44 px across for a finger, for a mouse only what is drawn. */
const REACH = { finger: 1.375, mouse: 1 }

/** Runs what takes a point off its list, and says meanwhile which ones are on their way (`leaving`). */
function useTakeAway(leave: ReturnType<typeof useFocusAfterLeaving>['leave']) {
  const [leaving, setLeaving] = useState<readonly PointId[]>([])
  /** Another point may be open by the time it is done (`onDone`). */
  const takeAway = async (id: PointId, change: () => Promise<unknown>, onDone: () => void) => {
    setLeaving((ids) => [...ids, id])
    try {
      await leave(id, change)
      onDone()
    } finally {
      setLeaving((ids) => ids.filter((each) => each !== id))
    }
  }
  return { leaving, takeAway }
}

/** The figure with a client's points, the list of them and the earlier ones, for the client and their coach alike. */
export function BodyPoints({ points, viewer }: { points: Points; viewer: 'coach' | 'client' }) {
  const { t } = useTranslation()
  const isPhone = useIsPhone()
  const { id: clientId, current, firstName, hasCoach, hasEarlier } = points
  const [side, setSide] = useState<Side>('front')
  /** The point whose card is open, or on top of it the form that changes it. */
  const [opened, setOpened] = useState<{ id: PointId; isChanging: boolean } | null>(null)
  const [added, setAdded] = useState<(PointFields & { startsOnFigure: boolean }) | null>(null)
  const [said, setSaid] = useState('')
  const { attempt, failureAt } = useFailure(pointProblem)
  const { list, rest, leave, keep } = useFocusAfterLeaving<HTMLElement>()
  const { leaving, takeAway } = useTakeAway(leave)
  /** The open card and the list of the current points; one of them is always shown. */
  const marked = useRef<HTMLDivElement>(null)
  const create = useMutation(api.bodyPoints.create)
  const update = useMutation(api.bodyPoints.update)
  const close = useMutation(api.bodyPoints.close)
  const remove = useMutation(api.bodyPoints.remove)

  const open = useOpenItem(current, opened?.id ?? null)
  const shown = withOpen(current, open, 'newest')
  const dots: Dot[] = shown.map(({ id, place }, index) => ({ id, place, number: index + 1, isOpen: id === open?.id }))
  /** Whether the open point was closed or deleted elsewhere while it is open here. */
  const isGone = open !== undefined && !leaving.includes(open.id) && !current.some(({ id }) => id === open.id)
  // On a computer the open point is in its card instead of the list, which may leave nothing to show there.
  const isListShown = isPhone || !open || shown.length > 1
  /** The current points as they are when a change is done, not when it was begun. */
  const newest = useRef(current)
  useLayoutEffect(() => {
    newest.current = current
  }, [current])
  const numberOf = (id: PointId) => shown.findIndex((point) => point.id === id) + 1

  const openPoint = ({ id, place }: Point) => {
    setOpened({ id, isChanging: false })
    setSide(place.side)
  }
  const closePoint = (id: PointId) => {
    keep(id)
    setOpened(null)
  }
  const openNew = (point: PointFields, startsOnFigure = false) => {
    setOpened(null)
    setSide(point.place.side)
    setAdded({ ...point, startsOnFigure })
  }
  /** Runs a change that takes the point off the map. */
  const takeOffMap = (id: PointId, change: () => Promise<unknown>, done: string) => {
    setSaid('')
    return takeAway(id, change, () => {
      setOpened((now) => (now?.id === id ? null : now))
      setSaid(done)
    })
  }
  const closeForGood = ({ id, place }: Point) =>
    void attempt({ about: id, at: id }, () =>
      takeOffMap(id, () => close({ id }), t('points.wasClosed', { place: placeName(place, t) })),
    )

  const details = open && (
    <PointDetails
      point={open}
      isGone={isGone}
      isLeaving={leaving.includes(open.id)}
      failure={failureAt(open.id)}
      onChange={() => setOpened({ id: open.id, isChanging: true })}
      onClose={() => closeForGood(open)}
    />
  )
  const shared =
    viewer === 'client'
      ? hasCoach && t('points.sharedCoach')
      : firstName
        ? t('points.shared', { name: firstName })
        : t('points.sharedNoName')

  return (
    <>
      <Said text={said} />
      <MapLayout
        map={
          <>
            {isPhone && <SideChoice side={side} dots={dots} onChange={setSide} />}
            <p className="text-center text-lg">{t('points.hint')}</p>
            <div className="flex justify-center gap-4 py-2">
              {(isPhone ? [side] : SIDES).map((each) => (
                <TapFigure
                  key={each}
                  side={each}
                  dots={dots}
                  onPoint={(id) => openPoint(shown.find((point) => point.id === id)!)}
                  onPlace={openNew}
                />
              ))}
            </div>
            {shared && <p className="text-center">{shared}</p>}
          </>
        }
      >
        <Moving ref={marked} tabIndex={-1} className="flex min-w-0 flex-col gap-6 outline-none">
          {open && !isPhone && (
            <PointCard key={open.id} name={placeName(open.place, t)} number={numberOf(open.id)} onClose={() => closePoint(open.id)}>
              {details}
            </PointCard>
          )}
          <Moving
            as="section"
            ref={rest}
            tabIndex={-1}
            hidden={!isListShown}
            className="flex flex-col gap-3 outline-none [&[hidden]]:hidden"
          >
            <h2 className="text-xl font-extrabold md:text-2xl">{t('points.now')}</h2>
            {shown.length === 0 && <p className="text-lg">{t('points.none')}</p>}
            {shown.length > 0 && (
              <Moving as="ul" ref={list} className="flex flex-col gap-2">
                {shown.map((point, index) => {
                  const failure = failureAt(point.id)
                  return (
                    // On a computer the open one is in its card above instead.
                    <Moving
                      as="li"
                      key={point.id}
                      data-id={point.id}
                      tabIndex={-1}
                      hidden={!isPhone && point.id === open?.id}
                      className="flex flex-col gap-2 outline-none [&[hidden]]:hidden"
                    >
                      <PointRow point={point} number={index + 1} onOpen={() => openPoint(point)}>
                        <PointDate point={point} />
                      </PointRow>
                      {failure && point.id !== open?.id && <Alert>{failure}</Alert>}
                    </Moving>
                  )
                })}
              </Moving>
            )}
          </Moving>
        </Moving>
        <EarlierPoints clientId={clientId} hasAny={hasEarlier} elsewhere={marked} onSaid={setSaid} onAgain={openNew} />
      </MapLayout>

      {open && isPhone && !opened?.isChanging && (
        <Sheet key={open.id} title={placeName(open.place, t)} onClose={() => closePoint(open.id)}>
          {details}
        </Sheet>
      )}
      {open && opened?.isChanging && (
        <ChangeSheet
          key={`change-${open.id}`}
          id={open.id}
          point={open}
          number={numberOf(open.id)}
          isGone={isGone}
          onSave={(changes, seen) =>
            attempt({ about: open.id }, async () => {
              setSaid('')
              await update({ id: open.id, ...changes, seen })
              if (newest.current.some(({ id }) => id === open.id)) return
              setSaid(t('points.savedEarlier', { place: placeName(changes.place ?? seen.place, t) }))
            })
          }
          onRemove={() =>
            attempt({ about: open.id }, () => takeOffMap(open.id, () => remove({ id: open.id }), t('points.wasRemoved')))
          }
          // The card is still there beside the figure; on a phone there is only the map to go back to.
          // Deleting closes the card before this runs, and it has to stay closed.
          onClose={() =>
            isPhone
              ? closePoint(open.id)
              : setOpened((now) => (now?.id === open.id ? { id: open.id, isChanging: false } : now))
          }
        />
      )}
      {added && (
        <PointSheet
          point={added}
          number={shown.length + 1}
          startsOnFigure={added.startsOnFigure}
          onSave={(changes) =>
            attempt({ about: 'new' }, async () => {
              const { place, note } = { ...added, ...changes }
              setSaid('')
              await create({ clientId, place, note })
              setSide(place.side)
              setSaid(t('points.wasAdded', { place: placeName(place, t) }))
            })
          }
          onClose={() => setAdded(null)}
        />
      )}
    </>
  )
}

/** The form for a point as it is stored now: once it has left the list, what else changes shows only there. */
function ChangeSheet({ id, point, ...sheet }: { id: PointId } & ComponentProps<typeof PointSheet>) {
  const stored = useKept(useQuery(api.bodyPoints.byId, { id }) ?? undefined)
  return <PointSheet {...sheet} point={stored ?? point} />
}

/** A side of the body to tap: a point on it, or a place for a new one. From the keyboard, the middle. */
function TapFigure({
  side,
  dots,
  onPoint,
  onPlace,
}: {
  side: Side
  dots: Dot[]
  onPoint: (id: string) => void
  onPlace: (point: PointFields, startsOnFigure?: boolean) => void
}) {
  const { t } = useTranslation()
  const tap = (event: MouseEvent<HTMLButtonElement>) => {
    // A key, or a screen reader, has no place to tell.
    if (event.detail === 0) return onPlace({ place: middleOf(side), note: '' }, true)
    const box = event.currentTarget.getBoundingClientRect()
    const isMouse = (event.nativeEvent as PointerEvent).pointerType === 'mouse'
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    const point = pointUnder(dots, event, box, side, REACH[isMouse ? 'mouse' : 'finger'] * rem)
    if (point) return onPoint(point.id)
    const place = roundedPlace(placeUnder(event, box, side))
    if (isOnFigure(place)) onPlace({ place, note: '' })
  }
  return (
    <button
      type="button"
      aria-label={t(`points.addOn.${side}`)}
      onClick={tap}
      className="flex-none cursor-pointer focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
    >
      <PointFigure side={side} dots={dots} className="h-128 max-[22rem]:h-104 lg:h-120" />
    </button>
  )
}

/** The open point beside the figure, on a computer. It takes the focus from the row it was opened with. */
function PointCard({
  name,
  number,
  onClose,
  children,
}: {
  name: string
  number: number
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const titleId = useId()
  const card = useRef<HTMLElement>(null)
  useEffect(() => card.current?.focus(), [])
  return (
    <section ref={card} tabIndex={-1} aria-labelledby={titleId} className="flex min-w-0 flex-col gap-4 slab bg-card-a p-5 outline-none">
      <header className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="flex min-w-0 items-center gap-3 text-2xl font-extrabold">
          <DotMark number={number} isOpen className="size-8 flex-none text-base" />
          <span className="min-w-0 wrap-anywhere">{name}</span>
        </h2>
        <button type="button" aria-label={t('sheet.close')} onClick={onClose} className={`h-12 ${ICON_BUTTON}`}>
          <X aria-hidden className="size-5" />
        </button>
      </header>
      {children}
    </section>
  )
}

/** What is in the card of a point, or in its sheet on a phone, and what can be done with it. */
function PointDetails({
  point,
  isGone,
  isLeaving,
  failure,
  onChange,
  onClose,
}: {
  point: Point
  /** Whether it was closed or deleted elsewhere while it is open here. */
  isGone: boolean
  isLeaving: boolean
  failure: string | null
  onChange: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const button = 'min-h-12! flex-auto px-3! py-2 text-lg!'
  return (
    <Moving className="flex flex-col gap-4">
      <p className="text-lg whitespace-pre-wrap wrap-anywhere">{point.note}</p>
      <p>
        <PointDate point={point} />
      </p>
      {isGone ? (
        <Alert>{t('points.left')}</Alert>
      ) : (
        <>
          {failure && <Alert>{failure}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button className={button} disabled={isLeaving} onClick={onChange}>
              {t('points.change')}
            </Button>
            <Button look="quiet" className={button} disabled={isLeaving} onClick={onClose}>
              {t('points.close')}
            </Button>
          </div>
        </>
      )}
    </Moving>
  )
}

/** When a point was added and by whom, such as "January 12, by Marek". */
function PointDate({ point }: { point: Point }) {
  const { t } = useTranslation()
  const now = useToday()
  const date = formatPastDay(dayOf(point.at), now, currentLanguage())
  return point.isMine
    ? t('points.byMe', { date })
    : t('points.by', { date, name: authorName(t, point.author, point.isAuthorGone) })
}

/** A point in a list, which opens it. The current ones have the number they have on the figure. */
function PointRow({
  point,
  number,
  onOpen,
  children,
}: {
  point: Point
  number?: number
  onOpen: () => void
  /** Its dates. */
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      data-opener
      onClick={onOpen}
      className={`flex min-h-14 w-full cursor-pointer items-center justify-between gap-3 px-4 py-2 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action ${number === undefined ? 'bg-panel' : 'bg-quiet'}`}
    >
      <span className="min-w-0">
        <strong className="flex items-center gap-2 text-lg leading-snug">
          {number !== undefined && <DotMark number={number} className="size-8 flex-none text-base" />}{' '}
          <span className="min-w-0 wrap-anywhere">{placeName(point.place, t)}</span>
        </strong>{' '}
        <span className="line-clamp-4 wrap-anywhere">{point.note}</span> <span className="text-sm">{children}</span>
      </span>
      <ChevronRight aria-hidden className="size-5 flex-none" />
    </button>
  )
}

/**
 * The points that are no longer current, a few at a time; nothing when there are none. One of them can
 * be marked again, as a new point, or deleted.
 */
function EarlierPoints({
  clientId,
  hasAny,
  elsewhere,
  onSaid,
  onAgain,
}: {
  clientId: Id<'users'>
  hasAny: boolean
  /** Gets the focus once the last one is deleted. */
  elsewhere: RefObject<HTMLElement | null>
  /** Gets what has just happened, for a screen reader. */
  onSaid: (text: string) => void
  onAgain: (point: PointFields) => void
}) {
  const { t } = useTranslation()
  const now = useToday()
  const { list, leave, keep } = useFocusAfterLeaving(elsewhere)
  const { leaving, takeAway } = useTakeAway(leave)
  const remove = useMutation(api.bodyPoints.remove)
  const { results, status, loadMore } = usePaginatedQuery(
    api.bodyPoints.earlier,
    hasAny ? { clientId } : 'skip',
    { initialNumItems: EARLIER_AT_ONCE },
  )
  // All that came may be deleted while there are more.
  const isUsedUp = results.length === 0 && status === 'CanLoadMore'
  useEffect(() => {
    if (isUsedUp) loadMore(EARLIER_AT_ONCE)
  }, [isUsedUp, loadMore])
  const [openId, setOpenId] = useState<PointId | null>(null)
  const open = useOpenItem(results, openId)
  const isGone =
    open !== undefined &&
    !leaving.includes(open.id) &&
    // Those loading again are not gone.
    !(hasAny && status === 'LoadingFirstPage') &&
    !results.some(({ id }) => id === open.id)
  // They are sorted by when they were closed.
  const dated = (point: (typeof results)[number]) => ({ ...point, date: new Date(point.closedAt).toISOString() })
  const shown = withOpen(results.map(dated), open && dated(open), 'newest')
  const datesOf = ({ at, closedAt }: { at: number; closedAt: number }) =>
    formatPastDays(dayOf(at), dayOf(closedAt), now, currentLanguage())

  if (!hasAny && !open) return null
  return (
    <Moving as="section" isStill={status === 'LoadingFirstPage'} className="flex flex-col gap-3">
      <h2 className="text-xl font-extrabold md:text-2xl">{t('points.earlier')}</h2>
      <Moving as="ul" isStill={status === 'LoadingFirstPage'} ref={list} className="flex flex-col gap-2">
        {shown.map((point) => (
          <li key={point.id} data-id={point.id} tabIndex={-1} className="outline-none">
            <PointRow point={point} onOpen={() => setOpenId(point.id)}>
              {datesOf(point)}
            </PointRow>
          </li>
        ))}
      </Moving>
      <ShowMore list={list} status={status} onMore={() => loadMore(EARLIER_AT_ONCE)} />
      {open && (
        <EarlierPointSheet
          key={open.id}
          point={open}
          dates={
            open.isMine
              ? t('points.byMe', { date: datesOf(open) })
              : t('points.by', { date: datesOf(open), name: authorName(t, open.author, open.isAuthorGone) })
          }
          isGone={isGone}
          onAgain={() => {
            setOpenId(null)
            onAgain({ place: open.place, note: open.note })
          }}
          onRemove={() => {
            onSaid('')
            return takeAway(open.id, () => remove({ id: open.id }), () => {
              setOpenId((now) => (now === open.id ? null : now))
              onSaid(t('points.wasRemoved'))
            })
          }}
          onClose={() => {
            keep(open.id)
            setOpenId(null)
          }}
        />
      )}
    </Moving>
  )
}
