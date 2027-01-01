import type { ComponentType, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { currentLanguage } from '../i18n'
import { formatSets, setsApart, type Exercise, type Quantity, type Result } from '../lib/progress'
import { QUANTITY_ICONS } from '../lib/quantityIcons'

/** The icon in place of the word, which screen readers still get. */
export function QuantityName({ quantity, className = 'size-6' }: { quantity: Quantity; className?: string }) {
  const { t } = useTranslation()
  const Icon = QUANTITY_ICONS[quantity]
  return (
    <>
      <Icon aria-hidden className={`flex-none ${className}`} />
      <span className="sr-only">{t(`client.quantities.${quantity}`)}</span>
    </>
  )
}

/** A number or two after an icon; `label` says to screen readers what the icon shows. */
export function Fact({
  icon: Icon,
  label,
  className = '',
  children,
}: {
  icon: ComponentType<{ className?: string }>
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <span className={`relative flex min-w-0 items-center gap-1.5 ${className}`}>
      <Icon aria-hidden className="size-4.5 flex-none" />
      <span className="sr-only">{label} </span>
      <span className="min-w-0">{children}</span>
    </span>
  )
}

/** What was done: the reps or the time, then the weight or the resistance. Sets with different weights stay together. */
export function SetsDone({ sets, measure }: { sets: Result['sets']; measure: Exercise['measure'] }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const hasLevel = sets[0]?.level !== undefined
  const { amounts, weight } = setsApart(sets, measure, language) ?? { amounts: formatSets(sets, measure, language) }
  return (
    <span className="flex flex-wrap items-center gap-x-3">
      <Fact icon={QUANTITY_ICONS[measure]} label={`${t(`client.quantities.${measure}`)}:`}>
        {amounts}
      </Fact>
      {weight && (
        <Fact icon={QUANTITY_ICONS[hasLevel ? 'level' : 'kg']} label={t(hasLevel ? 'workout.resistanceOf' : 'workout.weight')}>
          {weight}
        </Fact>
      )}
    </span>
  )
}
