import { useQuery } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'

/** The signed-in user's billing plan, in their menu; nothing before they choose a role. */
export function YourPlan({ id }: { id: string }) {
  const { t } = useTranslation()
  const plan = useQuery(api.billing.current)
  return plan ? (
    <p id={id} className="mx-2 mb-2 border-b border-grid px-2 pt-2 pb-3">
      {t('billing.yourPlan')}: <strong>{t(`billing.plans.${plan.id}`)}</strong>
    </p>
  ) : null
}
