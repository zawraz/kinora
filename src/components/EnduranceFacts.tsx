import { useTranslation } from 'react-i18next'
import type { Level } from '../../convex/model/endurance'
import { LEVEL_COLORS } from '../lib/endurance'
import { ENDURANCE_ICONS } from '../lib/quantityIcons'
import { Fact } from './Quantity'

/** A number after its icon; screen readers get the word. */
export function EnduranceFact({ what, className, children }: { what: keyof typeof ENDURANCE_ICONS; className?: string; children: string }) {
  const { t } = useTranslation()
  return (
    <Fact icon={ENDURANCE_ICONS[what]} label={`${t(`endurance.quantities.${what}`)}:`} className={className}>
      {children}
    </Fact>
  )
}

/** A level by its colour and name. */
export function LevelName({ level, className = '' }: { level: Level; className?: string }) {
  const { t } = useTranslation()
  return (
    <span className={`flex items-center gap-1.5 ${className}`}>
      <LevelMark level={level} />
      {t(`endurance.levels.${level}`)}
    </span>
  )
}

export const LevelMark = ({ level, isBig = false }: { level: Level; isBig?: boolean }) => (
  <span aria-hidden data-mark className={`${isBig ? 'size-9' : 'size-4'} flex-none border-2 border-ink ${LEVEL_COLORS[level]}`} />
)
