import { ArrowDown, ArrowUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { AnswerChanges, AnswerName } from '../../convex/model/reports'
import { Badge } from './Badge'

/**
 * That an answer of the weekly report is worse or better than the week before: an arrow, black when
 * it is worse. The word is written beside it, or only said by a screen reader.
 */
export function ChangeBadge({ change, isWritten = false }: { change: NonNullable<AnswerChanges[AnswerName]>; isWritten?: boolean }) {
  const { t } = useTranslation()
  const word = t(`report.${change}`)
  const look = { icon: change === 'worse' ? ArrowDown : ArrowUp, isDark: change === 'worse' }
  return isWritten ? <Badge {...look} word={word} /> : <Badge {...look} label={word} />
}
