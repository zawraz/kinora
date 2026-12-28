import { ArrowDown, ArrowUp } from 'lucide-react'
import { currentLanguage } from '../i18n'
import { weightText } from '../lib/weights'
import { Badge } from './Badge'

/** How much more or less a max is than the one before, such as "+2.5 kg"; nothing when it is the same, or the first. */
export function MaxChange({ kg, before }: { kg: number; before: number | undefined }) {
  if (before === undefined || kg === before) return null
  const isMore = kg > before
  return <Badge icon={isMore ? ArrowUp : ArrowDown} isDark={!isMore} word={`${isMore ? '+' : '−'}${weightText(Math.abs(kg - before), currentLanguage())}`} />
}
