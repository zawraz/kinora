import { useId, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SIDES, type Side } from '../../../convex/model/bodyFigure'
import { isArrow, isOnFigure, isSamePlace, movedPlace, roundedPlace, type BodyPlace } from '../../../convex/model/bodyPlaces'
import { MAX_POINT_NOTE } from '../../../convex/model/bodyPoints'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { INPUT } from '../../components/classes'
import { Moving } from '../../components/Moving'
import { PointFigure, SideChoice } from '../../components/PointFigure'
import { RemoveInSheet } from '../../components/RemoveInSheet'
import { Said } from '../../components/Said'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { newPointTitle, placeName, placeUnder, pointProblem } from '../../lib/points'
import { useIsPhone } from '../../lib/useIsPhone'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'

/** What someone enters about a point. */
export type PointFields = { place: BodyPlace; note: string }

/** The figure beside what is about it on a computer, above it on a phone. */
function FigureAndText({ figure, children }: { figure: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[auto_1fr] lg:items-center lg:gap-10">
      <div className="flex min-w-0 flex-col gap-2">{figure}</div>
      {children}
    </div>
  )
}

/** Both sides of the figure beside each other; on a phone one of them, with the switch between them. */
function useSides(first: Side) {
  const isPhone = useIsPhone()
  const [side, setSide] = useState(first)
  return {
    isPhone,
    sides: isPhone ? [side] : SIDES,
    setSide,
    choice: isPhone && <SideChoice side={side} onChange={setSide} />,
  }
}

const FIGURES = 'mx-auto flex w-fit gap-4 py-2'
const HEIGHT = 'h-88'

/** What differs from the point as it is: something put back is not a change. */
function withoutUnchanged({ place, note }: Partial<PointFields>, point: PointFields): Partial<PointFields> {
  const isMoved = place && !isSamePlace(place, point.place)
  const isRewritten = note !== undefined && note.trim() !== point.note.trim()
  return { ...(isMoved && { place }), ...(isRewritten && { note }) }
}

/**
 * The form for a new point, or for changing one, which can also be deleted there (`onRemove`). When the
 * point changes elsewhere meanwhile, the form says so; what was changed in it stays, and the rest follows.
 */
export function PointSheet({
  point,
  number,
  isGone = false,
  startsOnFigure = false,
  onSave,
  onRemove,
  onClose,
}: {
  /** As it is now: it may change while the form is open. */
  point: PointFields
  /** The one it has on the map, or will have. */
  number: number
  /** Whether it was closed or deleted elsewhere while the form is open. */
  isGone?: boolean
  /** For a point that was not put where it should be yet. */
  startsOnFigure?: boolean
  /**
   * Gets only what was changed here, so that a change made elsewhere meanwhile stays, and the point as
   * it was `seen` when that was saved.
   */
  onSave: (changes: Partial<PointFields>, seen: PointFields) => Promise<unknown>
  onRemove?: () => Promise<unknown>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const [original] = useState(point)
  const [changes, setChanges] = useState<Partial<PointFields>>({})
  const [seen, setSeen] = useState(point)
  if (!isSamePlace(point.place, seen.place) || point.note !== seen.note) {
    setSeen(point)
    // What was put back as it was follows the change too.
    setChanges(withoutUnchanged(changes, seen))
  }
  const { place, note } = { ...point, ...changes }
  const { isPhone, sides, setSide, choice } = useSides(place.side)
  const [said, setSaid] = useState('')
  const [isMissing, setIsMissing] = useState(false)
  const close = useWhileHere(onClose)
  const { save, state, problem } = useSaving(
    async () => {
      await onSave(withoutUnchanged(changes, point), { place: point.place, note: point.note })
      close()
    },
    (error) => pointProblem(error, t),
  )
  const failure = (isMissing ? t('points.empty') : problem) ?? (isGone ? t('points.left') : null)
  const changedElsewhere = [
    !isSamePlace(point.place, original.place) && t('points.changedPlace', { place: placeName(point.place, t) }),
    point.note !== original.note && t('points.changedNote', { note: point.note }),
  ].filter((change) => change !== false)
  // On a phone the note would bring up the keyboard, over the figure.
  const isFigureFirst = startsOnFigure || isPhone

  const move = (to: BodyPlace) => {
    // What would be changed while it is being saved would be lost once it is.
    if (state === 'saving') return
    setChanges((before) => ({ ...before, place: to }))
    setSide(to.side)
    setSaid(placeName(to, t))
  }
  const onTap = (event: MouseEvent, side: Side) => {
    const tapped = roundedPlace(placeUnder(event, event.currentTarget.getBoundingClientRect(), side))
    if (isOnFigure(tapped)) move(tapped)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (!isArrow(event.key)) return
    event.preventDefault()
    move(movedPlace(place, event.key))
  }

  return (
    <Sheet title={onRemove ? placeName(place, t) : newPointTitle(place, t)} keepOpen onClose={onClose}>
      <Said text={said} />
      <FigureAndText
        figure={
          <>
            {choice}
            {/* An application, so that a screen reader leaves the arrow keys to it. */}
            <div
              role="application"
              tabIndex={0}
              aria-label={`${t('points.where')}: ${placeName(place, t)}`}
              aria-describedby={`${id}-keys`}
              data-autofocus={isFigureFirst || undefined}
              onKeyDown={onKeyDown}
              className={`${FIGURES} focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action`}
            >
              {sides.map((side) => (
                <div key={side} data-side={side} className="cursor-pointer" onClick={(event) => onTap(event, side)}>
                  <PointFigure side={side} dots={[{ id: 'open', place, number, isOpen: true }]} className={HEIGHT} />
                </div>
              ))}
            </div>
            <p id={`${id}-keys`} className="sr-only">
              {t('points.keys')}
            </p>
          </>
        }
      >
        <div className="flex min-w-0 flex-col gap-6">
          <Moving
            as="form"
            onSubmit={(event) => {
              event.preventDefault()
              // `required` lets spaces through.
              const isEmpty = note.trim() === ''
              setIsMissing(isEmpty)
              if (!isEmpty) void save()
            }}
            className="flex flex-col gap-5"
          >
            <div className="flex flex-col gap-2">
              <label htmlFor={`${id}-note`} className="font-semibold md:text-xl">
                {t('points.note')}
              </label>
              <textarea
                id={`${id}-note`}
                rows={3}
                required
                maxLength={MAX_POINT_NOTE}
                // `disabled` would lose the focus.
                readOnly={state === 'saving'}
                value={note}
                onChange={(event) => {
                  const { value } = event.target
                  setIsMissing(false)
                  setChanges((before) => ({ ...before, note: value }))
                }}
                className={`${INPUT} py-3`}
                data-autofocus={!isFigureFirst || undefined}
              />
            </div>
            <p>{t('points.move')}</p>
            {/* While it is being saved, the change is the one made here. */}
            {changedElsewhere.length > 0 && state !== 'saving' && (
              <Alert>
                <span className="whitespace-pre-wrap wrap-anywhere">
                  {t('points.changed', { changes: changedElsewhere.join('. ') })}
                </span>
              </Alert>
            )}
            {failure && <Alert>{failure}</Alert>}
            <SaveButtons state={state} />
          </Moving>
          {onRemove && (
            <RemoveInSheet
              label={t('points.remove')}
              warning={t('points.removeWarning')}
              onRemove={async () => {
                await onRemove()
                close()
              }}
            />
          )}
        </div>
      </FigureAndText>
    </Sheet>
  )
}

/** A point that is no longer current: where it was, its note and its dates, and the ways to mark it again or delete it. */
export function EarlierPointSheet({
  point: { place, note },
  dates,
  isGone,
  onAgain,
  onRemove,
  onClose,
}: {
  point: PointFields
  /** When it was current, and who added it. */
  dates: string
  /** Whether it was deleted elsewhere while it is open here. It can still be marked again. */
  isGone: boolean
  onAgain: () => void
  /** Closes the sheet once it is done. */
  onRemove: () => Promise<unknown>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { sides, choice } = useSides(place.side)
  const name = placeName(place, t)
  return (
    <Sheet title={name} onClose={onClose}>
      <FigureAndText
        figure={
          <>
            {choice}
            <div role="img" aria-label={`${t('points.where')}: ${name}`} className={FIGURES}>
              {sides.map((side) => (
                <PointFigure key={side} side={side} dots={[{ id: 'earlier', place, isOpen: true }]} className={HEIGHT} />
              ))}
            </div>
          </>
        }
      >
        <Moving className="flex min-w-0 flex-col gap-4">
          <p className="text-lg whitespace-pre-wrap wrap-anywhere md:text-xl">{note}</p>
          <p>{dates}</p>
          <Button className="lg:self-start" onClick={onAgain}>
            {t('points.again')}
          </Button>
          <p>{t('points.againHint')}</p>
          {isGone ? (
            <Alert>{t('points.gone')}</Alert>
          ) : (
            <RemoveInSheet label={t('points.remove')} warning={t('points.removeEarlierWarning')} onRemove={onRemove} />
          )}
        </Moving>
      </FigureAndText>
    </Sheet>
  )
}
