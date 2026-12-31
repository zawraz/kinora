import { useTranslation } from 'react-i18next'
import { Button } from '../../components/Button'
import { Moving } from '../../components/Moving'
import { goTo, planPath } from '../../lib/path'
import type { ClientPage } from '../../lib/progress'

/** What the coach has begun to prepare for the client, or has ready for after this plan. */
export function PreparedNotice({ client: { draft, next } }: { client: ClientPage }) {
  const { t } = useTranslation()
  if (!draft && !next) return null
  return (
    <Moving as="ul" data-moves className="flex flex-col gap-3">
      {[
        { id: next, text: t('plans.nextReady'), action: t('plans.open') },
        { id: draft, text: t('plans.draftOpen'), action: t('plans.finishDraft') },
      ].map(
        ({ id, text, action }) =>
          id && (
            <li key={id} className="flex flex-wrap items-center justify-between gap-4 slab bg-card-c p-5">
              <p className="min-w-0 flex-[1_1_16rem] text-lg md:text-xl">{text}</p>
              <Button className="flex-auto md:flex-none" onClick={() => goTo(planPath(id))}>
                {action}
              </Button>
            </li>
          ),
      )}
    </Moving>
  )
}
