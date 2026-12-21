import { useQuery } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'

/** The signed-in user's billing plan. */
export function YourPlan() {
  const { t } = useTranslation()
  const plan = useQuery(api.billing.current)
  return plan ? (
    <p className="md:text-xl">
      {t('billing.yourPlan')}: <strong>{t(`billing.plans.${plan.id}`)}</strong>
    </p>
  ) : null
}
