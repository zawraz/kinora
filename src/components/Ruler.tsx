import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentType, type KeyboardEvent, type PointerEvent } from 'react'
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
}
/** How a ruler's numbers are typed and said, when not as plain ones. */
export type Written = {
  textOf: (value: number) => string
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
/** Marks drawn either side of the needle: more than fit, so none appear at the edges as it moves. */
const AROUND = 40

/** To the nearest step within the scale. Numbers go down to 0.01, or to three places on a ruler that is finer. */
const round = (value: number, { step, min, max }: Scale) =>
  Math.min(max, Math.max(min, Number((Math.round(value / step) * step).toFixed(step < 0.01 ? 3 : 2))))
const isEvery = (value: number, every: number | undefined) =>
  !!every && Math.abs(value / every - Math.round(value / every)) < 1e-9

/**
 * A number set by dragging a ruler under a fixed needle, like a scale; the number above it can be
 * typed in too. Without a `start` it begins empty and has to be set. The field is a form field by
 * `name`; `onChange` follows every change, typed or dragged.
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
  precision,
  written,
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
  /** The finest that can be typed, such as 0.1 or 10, when that matters; the browser refuses anything between. */
  precision?: number
  /** For numbers that aren't typed as plain ones, such as 7:34. */
  written?: Written
  /** The number after a change, and at the start; null while there is none that will do. */
  onChange?: (value: number | null) => void
  /** Whenever the person sets or types anything, also what isn't a number that will do yet. */
  onTouch?: () => void
}) {
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const textOf = written?.textOf ?? String
  const startText = start === undefined ? '' : textOf(start)
  const [text, setText] = useState(startText)
  const [shownRound, setShownRound] = useState(givenRound)
  if (givenRound !== shownRound) {
    setShownRound(givenRound)
    setText(startText)
  }
  const typed = text.trim() === '' ? NaN : written ? written.read(text) : Number(text.replace(',', '.'))
  const isInReach = typed >= scale.min && typed <= scale.max
  const near = Number.isFinite(typed) || !written ? typed : written.near(text)
  const value = Number.isFinite(near) ? round(near, { ...scale, step: Math.min(0.01, precision ?? 0.01) }) : rest
  const isWarning = Number.isFinite(typed) && isOutside(range, typed)
  const drag = useRef<{ x: number; from: number } | null>(null)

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
    onTouch?.()
  }
  const set = (next: number) => enter(textOf(round(next, scale)))
  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId)
    drag.current = { x: event.clientX, from: value }
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    // The ruler follows the finger, so moving it left brings bigger numbers under the needle.
    set(drag.current.from + ((drag.current.x - event.clientX) / scale.gap) * scale.step)
  }
  const up = () => {
    drag.current = null
  }
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key]
    const far = { PageUp: 1, PageDown: -1 }[event.key]
    if (by === undefined && far === undefined) return
    event.preventDefault()
    set(value + (by !== undefined ? by * scale.step : far! * scale.labelEvery))
  }

  const first = Math.ceil((value - AROUND * scale.step) / scale.step) * scale.step
  const marks = Array.from({ length: 2 * AROUND + 1 }, (_, place) => Number((first + place * scale.step).toFixed(2))).filter(
    (mark) => mark >= scale.min && mark <= scale.max,
  )

  return (
    <div className="flex flex-col gap-1.5 tight:max-md:gap-0.5">
      {isLabelShown && (
        <label htmlFor={id} className="self-start font-semibold">
          {label}
        </label>
      )}
      {/* The sides are equally wide, so the number stays over the needle. */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-x-1.5">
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
          className={`h-11 w-24 in-data-fit:max-md:h-10 border-0 border-b-3 border-dashed border-ink bg-transparent px-0 text-center text-2xl font-extrabold md:h-13 md:w-22 md:text-[1.75rem] short:h-10 short:text-2xl tiny:h-8 tiny:text-xl tight:h-7.5 tight:text-xl [appearance:textfield] placeholder:text-ink/50 [&::-webkit-inner-spin-button]:appearance-none ${FOCUS}`}
        />
        <span aria-hidden className="pb-1.5 text-lg leading-7 font-semibold md:pb-2.5 short:pb-1.5 tiny:pb-0.5 tight:pb-0 tight:max-md:text-base">
          {unit}
        </span>
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={rulerLabel}
        aria-valuemin={scale.min}
        aria-valuemax={scale.max}
        aria-valuenow={value}
        aria-valuetext={`${text === '' ? '–' : say(value)}${last === undefined ? '' : `, ${lastLabel}: ${say(last)}`}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={key}
        className={`relative h-16 cursor-ew-resize tiny:h-15 tight:max-md:h-12.5 alone:max-md:h-12 touch-none overflow-hidden border-3 border-ink bg-white select-none ${FOCUS}`}
      >
        {marks.map((mark) => {
          const isLabel = isEvery(mark, scale.labelEvery)
          const height = isEvery(mark, scale.longEvery)
            ? 'h-5 tight:max-md:h-3.5'
            : isEvery(mark, scale.midEvery)
              ? 'h-4 tight:max-md:h-3'
              : isEvery(mark, 1)
                ? 'h-3.5 tight:max-md:h-2.5'
                : 'h-2'
          return (
            <span
              key={mark}
              aria-hidden
              className="absolute top-0 left-1/2"
              style={{ transform: `translateX(${((mark - value) / scale.step) * scale.gap}px)` }}
            >
              <span className={`absolute top-0 -ml-px block w-0.5 bg-ink ${height}`} />
              {isLabel && (
                <span className="absolute top-5 -translate-x-1/2 text-sm font-bold tight:max-md:top-3.5 tight:max-md:text-xs">
                  {mark < 0 ? `−${-mark}` : mark}
                </span>
              )}
            </span>
          )
        })}
        {last !== undefined && Math.abs(last - value) <= AROUND * scale.step && (
          <span
            aria-hidden
            className="absolute bottom-0.5 left-1/2 z-10 flex flex-col items-center"
            style={{ transform: `translateX(calc(-50% + ${((last - value) / scale.step) * scale.gap}px))` }}
          >
            <span className="size-0 border-x-5 border-b-5 border-x-transparent border-b-ink" />
            <span className="bg-ink px-1.5 text-[0.6875rem] leading-4 font-bold whitespace-nowrap text-white tight:max-md:leading-3.5">{lastLabel}</span>
          </span>
        )}
        <span
          aria-hidden
          className={`absolute -inset-y-0.75 left-1/2 -ml-0.75 w-1.5 border-x-2 border-ink ${text === '' ? 'bg-white' : 'bg-signal'}`}
        />
      </div>
    </div>
  )
}
