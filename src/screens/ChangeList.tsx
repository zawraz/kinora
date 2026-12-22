import { useTranslation } from 'react-i18next'
import type { PlanChange } from '../../convex/model/planChanges'

/** What a coach changed in a client's plan, in words. */
export function ChangeList({ changes }: { changes: PlanChange[] }) {
  const { t } = useTranslation()
  return (
    <ul className="flex list-disc flex-col gap-1 pl-6 text-lg">
      {changes.map(({ kind, what, name }, index) => (
        <li key={index} className="wrap-anywhere">
          {what === 'training' || what === 'exercise'
            ? t(`review.${what}.${kind}`, { name: name || t('home.noName') })
            : t(`review.${what}`)}
        </li>
      ))}
    </ul>
  )
}
