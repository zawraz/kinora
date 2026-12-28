import { useMutation } from 'convex/react'
import { CircleCheck } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Paces } from '../../../convex/model/endurance'
import type { Role } from '../../../convex/model/roles'
import type { LevelTests } from '../../../convex/model/tests'
import { Block } from '../../components/Block'
import { Button } from '../../components/Button'
import { Page, PageHeader } from '../../components/Page'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import type { Training } from '../../lib/progress'
import { useToday } from '../../lib/useToday'
import { EachPart, Totals } from './DoneNumbers'
import { NumbersSheet } from './NumbersSheet'
import { PlannedCard } from './PlannedCard'

/** How a training's endurance went, next to what was planned. The client can correct it. */
export function ResultScreen({
  training: { id, name, endurance },
  step,
  paces,
  tests,
  viewer,
  text,
  home,
}: {
  training: Training
  /** The step of the plan it was done in. */
  step: string
  paces?: Paces
  tests?: LevelTests
  viewer: Role
  /** The line under the training's name. */
  text?: string
  home: string
}) {
  const { t } = useTranslation()
  const now = useToday()
  const save = useMutation(api.endurance.save)
  // A place among the parts, or all of it.
  const [open, setOpen] = useState<number | 'all' | null>(null)
  const done = endurance?.done
  const canChange = viewer === 'client'

  return (
    <Page>
      <PageHeader title={name} text={text} backTo={home} />
      {!done ? (
        <p className="slab bg-card-a p-6 text-lg">{t('endurance.noResult')}</p>
      ) : (
        <div className="flex flex-col gap-6 lg:flex-row-reverse lg:items-start lg:gap-10">
          <div className="lg:w-88 lg:flex-none">
            <Block title={t('endurance.howItWent')}>
              <p className="flex items-center gap-2 font-semibold md:text-lg">
                <CircleCheck aria-hidden className="size-5 flex-none" />
                {t('client.completedOn', { day: formatPastDay(done.date, now, currentLanguage()) })}
              </p>
              <Totals done={done} />
              {canChange && !done.parts && (
                <Button look="quiet" className="self-start" onClick={() => setOpen('all')}>
                  {t('endurance.change')}
                </Button>
              )}
            </Block>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-6">
            {done.parts && (
              <Block title={t('endurance.eachPart')}>
                <EachPart done={done} onChange={canChange ? setOpen : undefined} />
              </Block>
            )}
            <PlannedCard parts={done.planned} paces={paces} />
          </div>
        </div>
      )}
      {done && open !== null && (
        <NumbersSheet
          key={open}
          done={done}
          place={open === 'all' ? undefined : open}
          last={endurance.last}
          paces={paces}
          tests={tests}
          onSave={({ planned, meters, seconds, pulse, parts }) =>
            save({ id, step, date: done.date, done: { planned, meters, seconds, pulse, parts }, isComplete: false })
          }
          onClose={() => setOpen(null)}
        />
      )}
    </Page>
  )
}
