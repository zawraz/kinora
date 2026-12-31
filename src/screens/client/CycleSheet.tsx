import { useMutation } from 'convex/react'
import type { TFunction } from 'i18next'
import { useState, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { MAX_GOAL, MAX_STEPS, type Cycle, type Mesocycle } from '../../../convex/model/cycles'
import { MAX_NAME } from '../../../convex/model/trainings'
import { Button } from '../../components/Button'
import { Choice } from '../../components/Choice'
import { Field } from '../../components/Field'
import { Moving } from '../../components/Moving'
import { RemoveInSheet } from '../../components/RemoveInSheet'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { hasTrainings, isPrepared, type PlanView } from '../../lib/plan'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'

/**
 * How the plan is spread over time. The kind can change only until the client has begun. A plan that is
 * being prepared is also deleted here, and named if it is a template.
 */
export function CycleSheet({
  plan,
  naming,
  remove,
  onClose,
}: {
  plan: PlanView
  naming?: { name: string; onRename: (name: string) => Promise<unknown> }
  remove?: ComponentProps<typeof RemoveInSheet>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { cycle, steps, current, shown, trainings } = plan
  // What the client has begun can't be taken away.
  const isCurrentBegun = shown === current && trainings.some(({ decision }) => decision)
  const begun = steps.filter(({ key, finishedOn }) => finishedOn || (key === current && isCurrentBegun)).map(({ key }) => key)

  const [name, setName] = useState(naming?.name ?? '')
  const [kind, setKind] = useState(cycle.kind)
  const [repeats, setRepeats] = useState(String(cycle.kind === 'simple' ? cycle.repeats : steps.length))
  const [blocks, setBlocks] = useState(() =>
    cycle.kind === 'periodized' ? cycle.mesocycles.map(toBlock) : defaultBlocks(t),
  )
  const setCycle = useMutation(api.programs.setCycle)
  const close = useWhileHere(onClose)
  const { save, state } = useSaving(async () => {
    const next: Cycle =
      kind === 'simple' ? { kind, repeats: Number(repeats) } : { kind, mesocycles: toMesocycles(blocks) }
    if (naming && name !== naming.name) await naming.onRename(name)
    await setCycle({ plan: plan.of, cycle: next })
    close()
  })

  return (
    <Sheet title={t(isPrepared(plan) ? 'client.editPlan' : 'cycle.title')} keepOpen onClose={onClose}>
      <Moving
        as="form"
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <Moving inert={state === 'saving'} className="flex min-w-0 flex-col gap-6">
          {naming && (
            <Field
              label={t('plans.name')}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              pattern=".*\S.*"
              maxLength={MAX_NAME}
            />
          )}
          {begun.length === 0 ? (
            <Choice
              label={t('cycle.kind')}
              options={(['simple', 'periodized'] as const).map((value) => ({ value, label: t(`cycle.kinds.${value}`) }))}
              value={kind}
              onChange={setKind}
            />
          ) : (
            <p className="max-w-3xl rounded-2xl bg-quiet p-4 text-lg">{t('cycle.kindIsSet')}</p>
          )}
          <p key={kind} className="max-w-3xl text-lg md:text-xl">
            {t(kind === 'simple' ? 'cycle.simpleText' : 'cycle.periodizedText')}
          </p>
          {kind === 'simple' ? (
            <Field
              className="max-w-xs"
              label={t('cycle.repeats')}
              type="number"
              inputMode="numeric"
              min={Math.max(1, begun.length)}
              max={MAX_STEPS}
              step={1}
              required
              value={repeats}
              onChange={(event) => setRepeats(event.target.value)}
            />
          ) : (
            <Mesocycles blocks={blocks} begun={begun} onChange={setBlocks} />
          )}
          {hasTrainings(plan) && kind === 'periodized' && (
            <p className="max-w-3xl text-lg">
              {t(cycle.kind === 'simple' ? 'cycle.toPeriodized' : 'cycle.removedWeeks')}
            </p>
          )}
          {hasTrainings(plan) && kind === 'simple' && cycle.kind === 'periodized' && (
            <p className="max-w-3xl text-lg">{t('cycle.toSimple')}</p>
          )}
        </Moving>
        <SaveButtons state={state} />
      </Moving>
      {remove && <RemoveInSheet {...remove} />}
    </Sheet>
  )
}

/** A mesocycle while it is being changed. A week keeps its key, also when it is taken out and put back. */
interface Block {
  id: number
  name: string
  goal: string
  weeks: string
  isLighter: boolean[]
  keys: string[]
}

let lastBlock = 0
const toBlock = ({ name, goal, microcycles }: Mesocycle): Block => ({
  id: ++lastBlock,
  name,
  goal,
  weeks: String(microcycles.length),
  isLighter: microcycles.map(({ isLighter }) => isLighter),
  keys: microcycles.map(({ key }) => key),
})

/** Three weeks of building up and a lighter one. */
const newBlock = (name: string, goal: string): Block => ({
  id: ++lastBlock,
  name,
  goal,
  weeks: '4',
  isLighter: [false, false, false, true],
  keys: [],
})

const defaultBlocks = (t: TFunction) =>
  (['hypertrophy', 'strength', 'power'] as const).map((each) =>
    newBlock(t(`cycle.defaults.${each}.name`), t(`cycle.defaults.${each}.goal`)),
  )

const weeksIn = ({ weeks }: Block) => Math.min(MAX_STEPS, Math.max(0, Math.floor(Number(weeks)) || 0))

function toMesocycles(blocks: Block[]): Mesocycle[] {
  let last = Math.max(0, ...blocks.flatMap(({ keys }) => keys.map(Number)))
  return blocks.map((block) => ({
    name: block.name,
    goal: block.goal,
    microcycles: Array.from({ length: weeksIn(block) }, (_, index) => ({
      key: block.keys[index] ?? String(++last),
      isLighter: block.isLighter[index] ?? false,
    })),
  }))
}

function Mesocycles({
  blocks,
  begun,
  onChange,
}: {
  blocks: Block[]
  /** The keys of the weeks the client has begun. */
  begun: string[]
  onChange: (blocks: Block[]) => void
}) {
  const { t } = useTranslation()
  const all = blocks.reduce((sum, block) => sum + weeksIn(block), 0)
  const begunIn = ({ keys }: Block) => keys.filter((key) => begun.includes(key)).length
  const change = (id: number, fields: Partial<Block>) =>
    onChange(blocks.map((block) => (block.id === id ? { ...block, ...fields } : block)))

  return (
    <Moving className="flex flex-col gap-4">
      <Moving as="ol" className="grid gap-4 lg:grid-cols-2">
        {blocks.map((block, index) => {
          const weeks = weeksIn(block)
          // Nothing new can come before what the client has already begun.
          const isPast = blocks.slice(index + 1).some((later) => begunIn(later) > 0)
          const least = isPast ? block.keys.length : Math.max(1, begunIn(block))
          return (
            <li key={block.id}>
              <Moving as="fieldset" className="flex h-full min-w-0 flex-col gap-4 slab bg-panel p-4 md:p-5">
                <legend className="float-left text-xl font-bold md:text-2xl">
                  {t('cycle.mesocycle', { number: index + 1 })}
                </legend>
                <Field
                  label={t('cycle.mesocycleName')}
                  value={block.name}
                  onChange={(event) => change(block.id, { name: event.target.value })}
                  required
                  pattern=".*\S.*"
                  maxLength={MAX_NAME}
                />
                <Field
                  label={t('cycle.goal')}
                  value={block.goal}
                  onChange={(event) => change(block.id, { goal: event.target.value })}
                  maxLength={MAX_GOAL}
                />
                <Field
                  className="max-w-xs"
                  label={t('cycle.weekCount')}
                  type="number"
                  inputMode="numeric"
                  min={least}
                  max={isPast ? least : Math.max(least, MAX_STEPS - (all - weeks))}
                  step={1}
                  required
                  value={block.weeks}
                  onChange={(event) => change(block.id, { weeks: event.target.value })}
                />
                <LighterWeeks
                  weeks={weeks}
                  isLighter={block.isLighter}
                  onChange={(isLighter) => change(block.id, { isLighter })}
                />
                {blocks.length > 1 && !isPast && begunIn(block) === 0 && (
                  <button
                    type="button"
                    onClick={() => onChange(blocks.filter(({ id }) => id !== block.id))}
                    className="min-h-11 cursor-pointer self-start rounded-xl text-left font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-action"
                  >
                    {t('cycle.removeMesocycle', { number: index + 1 })}
                  </button>
                )}
              </Moving>
            </li>
          )
        })}
      </Moving>
      <Moving className="flex flex-wrap items-center gap-4">
        {all < MAX_STEPS && (
          <Button
            look="quiet"
            onClick={() => onChange([...blocks, { ...newBlock('', ''), weeks: String(Math.min(4, MAX_STEPS - all)) }])}
          >
            {t('cycle.addMesocycle')}
          </Button>
        )}
        <p aria-live="polite" className="text-lg font-semibold">
          {t('cycle.weeks', { number: all })}
        </p>
      </Moving>
    </Moving>
  )
}

/** A switch for each week of a mesocycle. */
function LighterWeeks({
  weeks,
  isLighter,
  onChange,
}: {
  weeks: number
  isLighter: boolean[]
  onChange: (isLighter: boolean[]) => void
}) {
  const { t } = useTranslation()
  const toggle = (week: number) =>
    onChange(
      Array.from({ length: Math.max(weeks, isLighter.length) }, (_, each) => (isLighter[each] ?? false) !== (each === week)),
    )
  return (
    <div role="group" aria-label={t('cycle.lighterWeeks')} className="flex flex-col gap-2">
      <span aria-hidden className="text-lg font-semibold">
        {t('cycle.lighterWeeks')}
      </span>
      <Moving className="flex flex-wrap gap-2">
        {Array.from({ length: weeks }, (_, week) => (
          <button
            key={week}
            type="button"
            aria-label={t('cycle.weekNumber', { number: week + 1 })}
            aria-pressed={isLighter[week] ?? false}
            onClick={() => toggle(week)}
            className="size-11 cursor-pointer rounded-xl bg-white text-lg font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white"
          >
            {week + 1}
          </button>
        ))}
      </Moving>
    </div>
  )
}
