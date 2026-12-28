import { useTranslation } from 'react-i18next'
import { numberOf, type Numbers } from '../../../convex/model/tests'
import { NumberRow, NumberRows } from '../../components/NumberRows'
import { currentLanguage } from '../../i18n'
import { TEST_ICONS } from '../../lib/quantityIcons'
import { numberText, quantityName, type Test } from '../../lib/tests'

/** The pace or speed that what is on the rulers gives; nothing for a test without one. */
export function WorkedOut({ test, numbers }: { test: Test; numbers: Numbers }) {
  const { t } = useTranslation()
  const what = test.workedOut
  if (!what) return null
  const value = numberOf(test, numbers, what)
  return (
    <NumberRows>
      <NumberRow
        icon={TEST_ICONS[what]}
        label={quantityName(test, what, t)}
        value={value === null ? '–' : numberText(test, what, value, t, currentLanguage())}
      />
    </NumberRows>
  )
}
