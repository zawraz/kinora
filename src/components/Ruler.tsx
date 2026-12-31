import { CircleX } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentType, type KeyboardEvent, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { marksBetween, numberAt, placeOf, stepFrom, stretchAt, stretchesOf, type Stretch } from '../lib/rulerSteps'
import { isOutside, type Range } from '../lib/targets'
import { Warning } from './Warning'

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'

/**
 * How a ruler is marked: a mark every `step`, `gap` pixels apart, a number every `labelEvery`, the
 * longest marks every `longEvery` and middling ones every `midEvery`.
 */
export type Scale = {
  step: number
  gap: number
  labelEvery: number
  longEvery: number
  midEvery?: number
  min: number
  max: number
  /** Where the marks change further on, from the nearest: the bigger the number, the bigger the steps. */
  further?: Stretch[]
  /** How far Page Up and Page Down go, when not to the next number. */
  pageBy?: number
  /** When the steps are what counts, not whole units: every mark is as long as those, and dragging and keys stop only at steps, also at the ends. */
  isOnlySteps?: boolean
  /** What the numbers under the marks look like, when not as they are. */
  labelOf?: (value: number) => string
}
/** How a ruler's numbers are typed and said, when not as plain ones. */
export type Written = {
  textOf: (value: number) => string
  /** Where a value really is, when the ruler counts it rounded. */
  exact: (value: number) => number
  /** The number typed; NaN when it isn't one, or not yet. */
  read: (text: string) => number
  /** Where the ruler stands while it is being typed; NaN for where it rests. */
  near: (text: string) => number
  /** What is typed as it should be, just as long. */
  tidy: (text: string) => string
  /** For screen readers. */
  inWords: (value: number) => string
  /** What the browser says about text that isn't a number, which stops the form. */
  refusal: string
  /** The same about a number outside the scale. */
  outOfReach: (min: number, max: number) => string
}
/**
 * Usual numbers, as small buttons under a long ruler: they move it there, to go on from. An empty field stays
 * empty until the ruler is moved by hand.
 */
export type Starts = {
  values: number[]
  /** What the buttons are called together. */
  label: string
  /** What the empty ruler says to a screen reader once it was moved there. */
  atText: (value: string) => string
}
/** Marks drawn either side of the needle: more than fit, so none appear at the edges as it moves. */
const AROUND = 40

/** To the nearest step within the scale. Numbers go down to 0.01, or to three places on a ruler that is finer. */
const round = (value: number, { step, min, max }: Scale) =>
  Math.min(max, Math.max(min, Number((Math.round(value / step) * step).toFixed(step < 0.01 ? 3 : 2))))
/** The same where dragging and keys stop. */
const toStep = (value: number, scale: Scale) => {
  const { min, max } = scale
  const { step } = stretchAt(scale, value)
  if (!scale.isOnlySteps) return round(value, { ...scale, step })
  const steps = Math.min(Math.floor(max / step + 1e-9), Math.max(Math.ceil(min / step - 1e-9), Math.round(value / step)))
  return Number((steps * step).toFixed(2))
}
const isEvery = (value: number, every: number | undefined) =>
  !!every && Math.abs(value / every - Math.round(value / every)) < 1e-9

/**
 * Room for all of a long number: a digit takes two thirds of the font's size, a point or a colon
 * half of that. In `em`, as `ch` comes out wrong while the font's files are loading. Past 8 digits
 * the field stops growing.
 */
function roomFor(text: string) {
  const digits = text.replace(/\D/g, '').length
  return `${(Math.min(digits + (text.length - digits) / 2, 8) * 0.69).toFixed(2)}em`
}

/**
 * A number set by dragging a ruler under a fixed needle, like a scale; the number above it can be
 * typed in too. Without a `start` it begins empty and has to be set. The field is a form field by
 * `name`; `onChange` follows every change, typed, dragged or cleared with the button beside it.
 */
export function Ruler({
  name,
  label,
  isLabelShown = false,
  icon: Icon,
  unit,
  rulerLabel,
  scale,
  start,
  round: givenRound,
  rest,
  last,
  lastLabel,
  range,
  outsideLabel,
  isWhole = false,
  isOptional = false,
  isSetInPlace = false,
  precision,
  written,
  starts,
  onChange,
  onTouch,
}: {
  name: string
  /** Said by the icon on the screen, and in words to screen readers. */
  label: string
  /** In words above the ruler too, where the icon doesn't say it all. */
  isLabelShown?: boolean
  /** Leave it out where there is nothing to tell apart, as with a single ruler under its title. */
  icon?: ComponentType<{ className?: string }>
  /** Shown after the number, such as "kg". */
  unit: string
  /** What the ruler is called for screen readers, beside the field's own label. */
  rulerLabel: string
  scale: Scale
  /** The number it starts with; none leaves the field empty, to be filled in. */
  start: number | undefined
  /** When it changes, the ruler takes the new `start`, whatever was set, and keeps the focus it may have. */
  round?: number
  /** Where the ruler rests while the field is empty. */
  rest: number
  /** What was done the round before, marked on the ruler to go by. */
  last?: number
  /** The mark's words, such as "last time"; needed with `last`. */
  lastLabel?: string
  /** What the coach asked for; a number outside it gets a warning sign. */
  range?: Range
  /** The sign's words; needed with `range`. */
  outsideLabel?: string
  /** Whole numbers only, such as reps; otherwise decimals and a minus. */
  isWhole?: boolean
  /** Whether a form can be sent while it is empty. */
  isOptional?: boolean
  /** While it is empty, a tap, Enter or Space takes the number it rests at, for where that is a likely one, such as the last time's. */
  isSetInPlace?: boolean
  /** The finest that can be typed, such as 0.1 or 10, when that matters; the browser refuses anything between. */
  precision?: number
  /** For numbers that aren't typed as plain ones, such as 7:34. */
  written?: Written
  starts?: Starts
  /** The number after a change, and at the start; null while there is none that will do. */
  onChange?: (value: number | null) => void
  /** Whenever the person sets or types anything, also what isn't a number that will do yet. */
  onTouch?: () => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const slider = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const textOf = written?.textOf ?? String
  const startText = start === undefined ? '' : textOf(start)
  const [text, setText] = useState(startText)
  const [shownRound, setShownRound] = useState(givenRound)
  // Where one of the `starts` moved the empty ruler, and where it glides there from.
  const [at, setAt] = useState<number | null>(null)
  const [glidesFrom, setGlidesFrom] = useState<number | null>(null)
  if (givenRound !== shownRound) {
    setAt(null)
    setGlidesFrom(null)
    setShownRound(givenRound)
    setText(startText)
  }
  const typed = text.trim() === '' ? NaN : written ? written.read(text) : Number(text.replace(',', '.'))
  const isInReach = typed >= scale.min && typed <= scale.max
  const near = Number.isFinite(typed) || !written ? typed : written.near(text)
  const value = Number.isFinite(near) ? round(near, { ...scale, step: Math.min(0.01, precision ?? 0.01) }) : (at ?? rest)
  const here = written?.exact(value) ?? value
  const isWarning = Number.isFinite(typed) && isOutside(range, typed)
  const drag = useRef<{ x: number; from: number; hasMoved: boolean } | null>(null)

  useEffect(() => {
    onChange?.(isInReach ? typed : null)
  }, [text]) // eslint-disable-line react-hooks/exhaustive-deps

  // The browser checks plain numbers by itself.
  const refusal =
    !written || text === '' || isInReach ? '' : Number.isFinite(typed) ? written.outOfReach(scale.min, scale.max) : written.refusal
  useLayoutEffect(() => field.current!.setCustomValidity(refusal), [refusal])

  // A finger that is on the ruler already moves it on from the new number.
  useLayoutEffect(() => {
    if (drag.current) drag.current.from = value
  }, [shownRound]) // eslint-disable-line react-hooks/exhaustive-deps

  const say = written?.inWords ?? String
  const enter = (next: string) => {
    setText(next)
    setGlidesFrom(null)
    onTouch?.()
  }
  const set = (next: number) => enter(textOf(toStep(next, scale)))
  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId)
    let from = value
    if (glidesFrom !== null) {
      // It stops under the finger, wherever it got to.
      const moved = /^matrix\((?:[^,]+,){4}([^,]+)/.exec(getComputedStyle(strip.current!).transform)?.[1]
      if (moved !== undefined) from = round(numberAt(scale, -Number(moved)), { ...scale, step: 0.01 })
      setGlidesFrom(null)
      setAt(from)
    }
    drag.current = { x: event.clientX, from, hasMoved: false }
  }
  const startAt = (next: number) => {
    if (text !== '') enter(textOf(next))
    // Where it stands already there is nowhere to glide.
    setGlidesFrom(next === here ? null : here)
    setAt(next)
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    drag.current.hasMoved = true
    // The ruler follows the finger, so moving it left brings bigger numbers under the needle.
    set(numberAt(scale, placeOf(scale, drag.current.from) + drag.current.x - event.clientX))
  }
  /** Empties the field and leaves the ruler where it is. */
  const clear = () => {
    setAt(value)
    enter('')
    // The button goes. Not to the field, which would open a phone's keyboard.
    slider.current!.focus({ preventScroll: true })
  }
  const canSetHere = isSetInPlace && text === ''
  const stop = () => {
    drag.current = null
  }
  const up = () => {
    // A quick flick may end before what it set is rendered, so an empty field alone doesn't mean a tap.
    if (drag.current && !drag.current.hasMoved && canSetHere) set(value)
    stop()
  }
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    if (canSetHere && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault()
      return set(value)
    }
    const by = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 } as const)[event.key]
    const far = { PageUp: 1, PageDown: -1 }[event.key]
    if (by === undefined && far === undefined) return
    event.preventDefault()
    set(by !== undefined ? stepFrom(scale, value, by) : value + far! * (scale.pageBy ?? stretchAt(scale, value, far! < 0).labelEvery))
  }

  /** For what moves with the ruler. */
  const moving = {
    className: `absolute inset-y-0 left-1/2 w-0 ${
      glidesFrom === null ? '' : 'motion-safe:transition-transform motion-safe:duration-(--time-glide) motion-safe:ease-glide'
    }`,
    style: { transform: `translateX(${-placeOf(scale, here)}px)` },
  }
  // While it glides, also all there is on the way.
  const ends = [here, glidesFrom ?? here].map((value) => placeOf(scale, value))
  const around = AROUND * Math.max(...stretchesOf(scale).map(({ gap }) => gap))
  const marks = marksBetween(scale, Math.min(...ends) - around, Math.max(...ends) + around).filter(
    ({ mark }) => mark >= scale.min && mark <= scale.max,
  )

  return (
    <div className="flex flex-col gap-1.5 tight:max-md:gap-0.5">
      {isLabelShown && (
        <label htmlFor={id} className="self-start font-semibold">
          {label}
        </label>
      )}
      {/* The sides are equally wide, so the number stays over the needle. */}
      <div className="relative grid grid-cols-[1fr_auto_1fr] items-end gap-x-1">
        <span className="flex items-center gap-0.5 pb-2 md:pb-3 short:pb-2 tiny:pb-1 tight:pb-0.5">
          {isLabelShown ? (
            Icon && <Icon className="size-6 flex-none" />
          ) : (
            <label htmlFor={id}>
              {Icon && <Icon className="size-6 flex-none" />}
              <span className="sr-only">{label}</span>
            </label>
          )}
          {isWarning && (
            <span id={`${id}-outside`} title={outsideLabel}>
              <Warning className="size-6" />
              <span className="sr-only">{outsideLabel}</span>
            </span>
          )}
        </span>
        <input
          ref={field}
          id={id}
          aria-describedby={isWarning ? `${id}-outside` : undefined}
          name={name}
          type={written ? 'text' : 'number'}
          autoComplete={written ? 'off' : undefined}
          // No inputMode for the weight: phone keyboards for decimals have no minus.
          inputMode={written ? 'decimal' : isWhole ? 'numeric' : undefined}
          {...(!written && { min: scale.min, max: scale.max, step: precision ?? (isWhole ? 1 : 'any') })}
          required={!isOptional}
          placeholder="–"
          value={text}
          onChange={({ target }) => {
            const tidy = written?.tidy(target.value) ?? target.value
            if (tidy !== target.value) {
              // Here rather than by React, which would put the cursor at the end.
              const at = target.selectionStart
              target.value = tidy
              target.setSelectionRange(at, at)
            }
            enter(tidy)
          }}
          style={{ minWidth: roomFor(text) }}
          className={`h-11 w-24 ${isWhole ? 'md:w-16' : 'md:w-22'} in-data-fit:max-md:h-10 border-0 border-b-3 border-dashed border-ink bg-transparent px-0 text-center text-2xl font-extrabold md:h-13 md:text-[1.75rem] short:h-10 short:text-2xl tiny:h-8 tiny:text-xl tight:h-7.5 tight:text-xl [appearance:textfield] placeholder:text-ink/50 [&::-webkit-inner-spin-button]:appearance-none ${FOCUS}`}
        />
        <span aria-hidden className="pb-1.5 text-lg leading-7 font-semibold md:pb-2.5 md:text-base short:pb-1.5 tiny:pb-0.5 tight:pb-0 tight:max-md:text-base">
          {unit}
        </span>
        {/* Over the row, so that nothing moves when it comes and goes. */}
        {text !== '' && (
          <button
            type="button"
            aria-label={t('ruler.clear', { what: label })}
            title={t('ruler.clearShort')}
            onClick={clear}
            className={`absolute -top-1 right-0 -bottom-0.5 flex min-w-11 cursor-pointer items-center justify-end motion-safe:animate-fade ${FOCUS}`}
          >
            <CircleX aria-hidden className="size-6 tight:max-md:size-5.5" />
          </button>
        )}
      </div>
      <div>
        <div
          ref={slider}
          role="slider"
          tabIndex={0}
          aria-label={rulerLabel}
          aria-valuemin={scale.min}
          aria-valuemax={scale.max}
          aria-valuenow={value}
          aria-valuetext={`${text !== '' ? say(value) : at !== null && starts ? starts.atText(say(at)) : '–'}${last === undefined ? '' : `, ${lastLabel}: ${say(last)}`}`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={stop}
          onKeyDown={key}
          className={`relative h-16 cursor-ew-resize tiny:h-15 tight:max-md:h-12.5 alone:max-md:h-12 touch-none overflow-hidden border-3 border-ink bg-white select-none ${FOCUS}`}
        >
          <div ref={strip} data-strip aria-hidden onTransitionEnd={() => setGlidesFrom(null)} {...moving}>
            {marks.map(({ at, mark, stretch }) => {
              const isLabel = isEvery(at, stretch.labelEvery)
              const height = isEvery(at, stretch.longEvery)
                ? 'h-5 tight:max-md:h-3.5'
                : isEvery(at, stretch.midEvery)
                  ? 'h-4 tight:max-md:h-3'
                  : scale.isOnlySteps || isEvery(mark, 1)
                    ? 'h-3.5 tight:max-md:h-2.5'
                    : 'h-2'
              return (
                <span key={mark} data-mark className="absolute top-0 left-0" style={{ transform: `translateX(${placeOf(scale, at)}px)` }}>
                  <span className={`absolute top-0 -ml-px block w-0.5 bg-ink ${height}`} />
                  {isLabel && (
                    <span className="absolute top-5 -translate-x-1/2 text-sm whitespace-nowrap font-bold tight:max-md:top-3.5 tight:max-md:text-xs">
                      {scale.labelOf ? scale.labelOf(mark) : mark < 0 ? `−${-mark}` : mark}
                    </span>
                  )}
                </span>
              )
            })}
          </div>
          <span
            data-needle
            aria-hidden
            className={`absolute -inset-y-0.75 left-1/2 -ml-0.75 w-1.5 border-x-2 border-ink ${text === '' ? 'bg-white' : 'bg-signal'}`}
          />
          {/* Over the needle, which would cut its words. */}
          {last !== undefined && (
            <div data-strip-over aria-hidden {...moving}>
              {ends.some((end) => Math.abs(placeOf(scale, last) - end) <= around) && (
                <span
                  className="absolute bottom-0.5 left-0 flex flex-col items-center"
                  style={{ transform: `translateX(calc(-50% + ${placeOf(scale, written?.exact(last) ?? last)}px))` }}
                >
                  <span className="size-0 border-x-5 border-b-5 border-x-transparent border-b-ink" />
                  <span className="bg-ink px-1.5 text-[0.6875rem] leading-4 font-bold whitespace-nowrap text-white tight:max-md:leading-3.5">{lastLabel}</span>
                </span>
              )}
            </div>
          )}
        </div>
        {starts && (
          <div role="group" aria-label={starts.label} className="flex gap-2 pt-2">
            {starts.values.map((each) => (
              <button
                key={each}
                type="button"
                aria-label={say(each)}
                onClick={() => startAt(each)}
                className="h-8 min-w-0 flex-1 cursor-pointer bg-quiet text-sm font-semibold focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-action"
              >
                {textOf(each)}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
