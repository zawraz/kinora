import { useTranslation } from 'react-i18next'
import type { Numbers, Quantity } from '../../../convex/model/tests'
import { Ruler } from '../../components/Ruler'
import { minutesAndSeconds } from '../../lib/minutes'
import { TEST_ICONS } from '../../lib/quantityIcons'
import { enteredIn, quantityName, rulerOf, type Test } from '../../lib/tests'
import { useRulerStart } from '../../lib/useRulerStart'

/** Where a time in minutes can start when there is no last one: a tap instead of a long drag. */
const START_MINUTES = [5, 15, 40]

/** The rulers for everything a test measures; all of them have to be set, but for what was added to it after the result. */
export function ResultRulers({
  test,
  saved,
  last,
  onType,
}: {
  test: Test
  /** The result that is corrected: where they start, followed until they are touched. None leaves them empty. */
  saved?: Numbers
  /** The last result, marked on the rulers. */
  last?: Numbers
  /** Only what the person sets, in base units. */
  onType: (what: Quantity, value: number | null) => void
}) {
  return enteredIn(test, saved).map(({ what, isOptional }) => (
    <ResultRuler key={what} test={test} what={what} isOptional={isOptional} isNew={saved === undefined} saved={saved?.[what]} last={last?.[what]} onType={(value) => onType(what, value)} />
  ))
}

function ResultRuler({
  test,
  what,
  isOptional,
  isNew,
  saved,
  last,
  onType,
}: {
  test: Test
  what: Quantity
  isOptional: boolean
  /** Whether it is a new result, not one that is corrected. */
  isNew: boolean
  saved: number | undefined
  last: number | undefined
  onType: (value: number | null) => void
}) {
  const { t } = useTranslation()
  const { base, rest, scale, unit, precision, inUnit } = rulerOf(test, what, last)
  // In base units, so that it stays the same when the coach changes the unit meanwhile.
  const { isTouched, ruler } = useRulerStart(saved ?? null, undefined, unit)
  const start = ruler.start === null ? undefined : inUnit(ruler.start)
  const name = quantityName(test, what, t)
  return (
    <Ruler
      name={what}
      label={name}
      // The icon says only what it is, not which minutes count.
      isLabelShown={name !== t(`tests.quantities.${what}`)}
      icon={TEST_ICONS[what]}
      unit={unit}
      rulerLabel={t('workout.ruler', { what: name })}
      scale={scale}
      precision={precision}
      written={unit === 'min' ? minutesAndSeconds(t) : undefined}
      start={start}
      round={ruler.round}
      rest={start ?? rest}
      last={last === undefined ? undefined : inUnit(last)}
      lastLabel={t('workout.lastTime')}
      isOptional={isOptional}
      isWhole={Number.isInteger(precision)}
      starts={
        isNew && unit === 'min' && last === undefined
          ? { values: START_MINUTES, label: t('tests.startNear'), atText: (time) => t('tests.startsAt', { time }) }
          : undefined
      }
      onTouch={ruler.onTouch}
      onChange={(shown) => {
        const value = shown === null ? null : Math.round(shown * base)
        ruler.onChange(value)
        if (isTouched) onType(value)
      }}
    />
  )
}
