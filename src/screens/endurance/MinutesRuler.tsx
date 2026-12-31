import { useTranslation } from 'react-i18next'
import { Ruler, type Scale } from '../../components/Ruler'
import { minutesAndSeconds } from '../../lib/minutes'
import { ENDURANCE_ICONS } from '../../lib/quantityIcons'

/** A length in minutes on a ruler; whole seconds outside it. */
export function MinutesRuler({
  name,
  label,
  scale,
  seconds,
  last,
  rest,
  isOptional,
  starts,
  onChange,
}: {
  name: string
  label: string
  scale: Scale
  seconds: number | null
  last: number | undefined
  /** Where it rests while it is empty, in seconds too. */
  rest: number
  isOptional?: boolean
  /** Usual times to move the ruler to, in minutes. */
  starts?: number[]
  onChange: (seconds: number | null) => void
}) {
  const { t } = useTranslation()
  const minutes = (each: number) => Number((each / 60).toFixed(2))
  return (
    <Ruler
      name={name}
      label={label}
      icon={ENDURANCE_ICONS.time}
      unit="min"
      rulerLabel={t('workout.ruler', { what: label })}
      scale={scale}
      start={seconds === null ? undefined : minutes(seconds)}
      rest={minutes(rest)}
      last={last === undefined ? undefined : minutes(last)}
      lastLabel={t('workout.lastTime')}
      written={minutesAndSeconds(t)}
      isOptional={isOptional}
      starts={starts && { values: starts, label: t('tests.startNear'), atText: (time) => t('tests.startsAt', { time }) }}
      onChange={(value) => onChange(value === null ? null : Math.round(value * 60))}
    />
  )
}
