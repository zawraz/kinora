import { useMutation, useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { stepsOf } from '../../convex/model/cycles'
import { Button } from '../components/Button'
import { Title } from '../components/Title'
import { goTo, planPath } from '../lib/path'
import { NameSheet } from './NameSheet'

/** The coach's plans that belong to no client yet, to give to any of them. */
export function Plans() {
  const { t } = useTranslation()
  const templates = useQuery(api.programs.templates)
  const create = useMutation(api.programs.createTemplate)
  const [isAdding, setIsAdding] = useState(false)

  return (
    <main className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-6 p-6 md:gap-8 md:px-12 min-[150rem]:max-w-[132rem]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Title>{t('plans.title')}</Title>
        <Button look="action" onClick={() => setIsAdding(true)}>
          {t('plans.add')}
        </Button>
      </div>
      {templates?.length === 0 && (
        <p className="rounded-3xl bg-card-c p-6 text-lg md:p-10 md:text-2xl">{t('plans.empty')}</p>
      )}
      {templates && templates.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] md:gap-4">
          {templates.map(({ id, name, cycle, trainings }) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => goTo(planPath(id))}
                className="flex size-full min-h-36 cursor-pointer flex-col gap-3 rounded-3xl bg-card-c p-5 text-left focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action"
              >
                <strong className="text-xl wrap-anywhere md:text-2xl">{name ?? t('home.noName')}</strong>
                <span className="text-lg font-semibold">{t('cycle.rounds', { number: stepsOf(cycle).length })}</span>
                <span className="wrap-anywhere">{trainings.length > 0 ? trainings.join(', ') : t('plans.noTrainings')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {isAdding && (
        <NameSheet
          title={t('plans.new')}
          label={t('plans.name')}
          onSave={async (name) => goTo(planPath(await create({ name })))}
          onClose={() => setIsAdding(false)}
        />
      )}
    </main>
  )
}
