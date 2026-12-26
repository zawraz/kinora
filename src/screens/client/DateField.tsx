import { useId, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { EARLIEST_DATE } from '../../../convex/model/dates'
import { Field } from '../../components/Field'
import { useToday } from '../../lib/useToday'

/** The day of a measurement, with what there is to say about it, such as that it is taken. */
export function DateField({
  date,
  latest,
  onChange,
  note,
  startsHere = false,
  isWide = false,
}: {
  date: string
  /** The last day that can be chosen, when it is after today. */
  latest?: string
  onChange: (date: string) => void
  note: ReactNode
  /** Whether the keyboard focus starts here, in a sheet. */
  startsHere?: boolean
  /** As wide as what it is in, for one in a column. */
  isWide?: boolean
}) {
  const { t } = useTranslation()
  const now = useToday()
  const id = useId()
  return (
    <div className="flex flex-col">
      <Field
        label={t('measurements.date')}
        type="date"
        value={date}
        min={EARLIEST_DATE}
        max={latest !== undefined && latest > now ? latest : now}
        onChange={(event) => onChange(event.target.value)}
        required
        aria-describedby={id}
        className={isWide ? '' : 'md:max-w-xs'}
        data-autofocus={startsHere || undefined}
      />
      {/* Always there, so that a screen reader says what comes. */}
      <p id={id} role="status" className={note ? 'pt-2 font-semibold' : ''}>
        {note}
      </p>
    </div>
  )
}
