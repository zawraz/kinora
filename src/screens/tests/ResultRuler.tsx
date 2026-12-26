import { useTranslation } from 'react-i18next'
import type { Numbers, Quantity } from '../../../convex/model/tests'
import { Ruler } from '../../components/Ruler'
import { TEST_ICONS } from '../../lib/quantityIcons'
import { quantityName, rulerOf, type Test } from '../../lib/tests'
import { useRulerStart } from '../../lib/useRulerStart'

/** What was set on the rulers of a test; null for one that was emptied or can't be right. */
export type Typed = Partial<Record<Quantity, number | null>>

/** The rulers for everything a test measures; all of them have to be set. */
export function ResultRulers({
  test,
  saved,
  last,
  onType,
}: {
  test: Test
  /** Where they start, followed until they are touched; none leaves them empty. */
  saved?: Numbers
  /** The last result, marked on the rulers. */
  last?: Numbers
  /** Only what the person sets, in base units. */
  onType: (what: Quantity, value: number | null) => void
}) {
  return test.measures.map(({ what }) => (
    <ResultRuler key={what} test={test} what={what} saved={saved?.[what]} last={last?.[what]} onType={(value) => onType(what, value)} />
  ))
}

function ResultRuler({
  test,
  what,
  saved,
  last,
  onType,
}: {
  test: Test
  what: Quantity
  saved: number | undefined
  last: number | undefined
  onType: (value: number | null) => void
}) {
  const { t } = useTranslation()
  const { base, rest, scale, unit, precision } = rulerOf(test, what, last)
  const { isTouched, ruler } = useRulerStart(saved === undefined ? null : saved / base)
  const name = quantityName(test, what, t)
  return (
    <div className="flex flex-col gap-1">
      {/* The icon says only what it is, not which minutes count. */}
      {name !== t(`tests.quantities.${what}`) && (
        <span aria-hidden className="font-semibold">
          {name}
        </span>
      )}
      <Ruler
        name={what}
        label={name}
        icon={TEST_ICONS[what]}
        unit={unit}
        rulerLabel={t('workout.ruler', { what: name })}
        scale={scale}
        precision={precision}
        start={ruler.start ?? undefined}
        round={ruler.round}
        rest={ruler.start ?? rest}
        last={last === undefined ? undefined : last / base}
        lastLabel={t('workout.lastTime')}
        isWhole={Number.isInteger(precision)}
        onTouch={ruler.onTouch}
        onChange={(value) => {
          ruler.onChange(value)
          if (isTouched) onType(value === null ? null : Math.round(value * base))
        }}
      />
    </div>
  )
}
