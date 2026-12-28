import { useTranslation } from 'react-i18next'
import type { Level } from '../../../convex/model/endurance'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import { formatPace } from '../../lib/endurance'
import { clientPath, goTo } from '../../lib/path'
import type { PlanView } from '../../lib/plan'
import { useToday } from '../../lib/useToday'

/** What the client's latest test says about a level, and the way to their tests. Nothing for a template. */
export function TestHint({
  plan: { client, tests },
  level,
  onLeave,
}: {
  plan: Pick<PlanView, 'client' | 'tests'>
  level: Level
  /** Before the tests are opened, to keep what is filled in. */
  onLeave: () => void
}) {
  const { t } = useTranslation()
  const now = useToday()
  if (!client) return null
  const found = tests?.[level]
  const name = client.name?.trim().split(/\s+/)[0]
  const numbers = found && [
    ...(found.pulse === undefined ? [] : [t('endurance.bpm', { number: found.pulse })]),
    ...(found.pace === undefined ? [] : [formatPace(found.pace)]),
  ]
  return (
    <div className="flex flex-col items-start">
      {found && numbers && (
        <p>
          {t(`tests.builtIn.${found.test}.${name ? 'hint' : 'hintNoName'}`, { name, date: formatPastDay(found.date, now, currentLanguage()) })}{' '}
          <strong>{numbers.join(', ')}</strong>
        </p>
      )}
      <button
        type="button"
        onClick={() => {
          onLeave()
          goTo(clientPath(client.id, 'tests'))
        }}
        className="min-h-11 cursor-pointer font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
      >
        {t('tests.title')}
      </button>
    </div>
  )
}
