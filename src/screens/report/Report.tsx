import { useMutation, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { ConvexError } from 'convex/values'
import { ChevronLeft } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { MAX_COMMENT } from '../../../convex/model/comments'
import {
  CHOICES,
  isMeasured,
  MAX_DETAILS,
  MAX_MEASURED,
  openWeek,
  REPORT_TOPICS,
  type AnswerName,
  type MeasuredAnswer,
  type ReportAnswers,
  type ReportTopic,
} from '../../../convex/model/reports'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { INPUT } from '../../components/classes'
import { Field } from '../../components/Field'
import { Message } from '../../components/Message'
import { Page, PageHeader } from '../../components/Page'
import { ProgressBar } from '../../components/ProgressBar'
import { ChoiceQuestion, RulerQuestion } from '../../components/Question'
import { QuestionCard } from '../../components/QuestionCard'
import type { Scale } from '../../components/Ruler'
import { currentLanguage } from '../../i18n'
import { formatWeek, utcOffset } from '../../lib/dates'
import { EARLIER_REPORTS, goTo, HOME } from '../../lib/path'
import { REPORT_ICONS } from '../../lib/reportIcons'
import { draftsBy } from '../../lib/unsaved'
import { useSaving } from '../../lib/useSaving'
import { useToday } from '../../lib/useToday'

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'

type Mine = NonNullable<FunctionReturnType<typeof api.reports.mine>>
type Entered = { answers: Partial<ReportAnswers>; digestionDetails: string; remark: string }
/** A report being filled in, the card it is at, and which sent version it began from, with what was in it. */
type Draft = Entered & { version: string; began: Entered; step: number }
const textOf = ({ answers, digestionDetails, remark }: Entered) =>
  JSON.stringify([Object.entries(answers).filter(([, answer]) => answer !== undefined).sort(), digestionDetails, remark])

/** Half-filled reports by client and week, so that a look at the earlier ones doesn't lose the answers. */
const drafts = draftsBy<string, Draft>((draft) => textOf(draft) !== textOf(draft.began))

/** A client's report about their week, topic by topic, while it is open. */
export function Report({ clientId }: { clientId: Id<'users'> }) {
  const { t } = useTranslation()
  const week = openWeek(useToday())
  const mine = useQuery(api.reports.mine, week === null ? 'skip' : { weekStart: week })

  if (week === null) {
    return (
      <ReportPage>
        <p className="max-w-3xl slab bg-card-b p-6 text-lg md:p-8 md:text-2xl">{t('report.closed')}</p>
      </ReportPage>
    )
  }
  if (!mine) return <Message>{t('backend.connecting')}</Message>
  return <Filling key={week} id={`${clientId} ${week}`} week={week} mine={mine} />
}

/** The top of the report: which week it is about, how far it is, and the way to the earlier ones. */
function ReportPage({ week, progress, children }: { week?: string; progress?: ReactNode; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <Page isCompact>
      <PageHeader isCompact title={t('report.title')} text={week && formatWeek(week, currentLanguage())} />
      <div className="flex items-center justify-between gap-4 md:-mt-6">
        {progress}
        <button
          type="button"
          onClick={() => goTo(EARLIER_REPORTS)}
          className={`min-h-11 cursor-pointer font-semibold underline underline-offset-4 ${FOCUS}`}
        >
          {t('report.earlier')}
        </button>
      </div>
      {children}
    </Page>
  )
}

const LOOKS: Record<ReportTopic, string> = { fitness: 'bg-card-a', sleep: 'bg-card-c', diet: 'bg-card-b' }
/** The comment's card comes after the topics. */
const COMMENT = REPORT_TOPICS.length

/** Half an hour and half a litre are close enough to remember. */
const SCALES: Record<MeasuredAnswer, Scale> = {
  sleepDuration: { step: 0.5, gap: 24, labelEvery: 1, longEvery: 1, min: 0, max: MAX_MEASURED.sleepDuration },
  water: { step: 0.5, gap: 36, labelEvery: 1, longEvery: 1, min: 0, max: MAX_MEASURED.water },
}
/** Where a ruler rests in the first report, which has no number yet. */
const RESTS: Record<MeasuredAnswer, number> = { sleepDuration: 7, water: 2 }

const isAnswered = (names: readonly AnswerName[], answers: Partial<ReportAnswers>) =>
  names.every((name) => answers[name] !== undefined)
const isComplete = (answers: Partial<ReportAnswers>): answers is ReportAnswers =>
  REPORT_TOPICS.every((topic) => isAnswered(topic.answers, answers))

/** What was sent already, to tell when a newer version came from another device. */
const versionOf = ({ report }: Mine) => JSON.stringify(report)

/** The report as it was sent, or a new one. Only the rulers start at the last numbers; the choices are made anew every week. */
const freshDraft = (mine: Mine): Draft => {
  const began: Entered = {
    answers: mine.report?.answers ?? { ...mine.last },
    digestionDetails: mine.report?.digestionDetails ?? '',
    remark: mine.report?.remark ?? '',
  }
  return { ...began, version: versionOf(mine), began, step: 0 }
}

/** The questions whose answers are offered from the best to the worst; the others go up from the worst, like `CHOICES`. */
const BEST_FIRST: AnswerName[] = ['sleepQuality', 'diet', 'digestion']

/** The deck: a card for each topic, then the comment. Each opens once everything before it is answered. */
function Filling({ id, week, mine }: { id: string; week: string; mine: Mine }) {
  const { t } = useTranslation()
  const coach = useQuery(api.coachings.coach)
  const version = versionOf(mine)
  const [draft, setDraft] = useState<Draft>(() => {
    const kept = drafts.get(id)
    return kept?.version === version ? kept : freshDraft(mine)
  })
  const [hasMoved, setHasMoved] = useState(false)
  const [isClosed, setIsClosed] = useState(false)
  const isHere = useRef(false)
  useEffect(() => {
    isHere.current = true
    return () => {
      isHere.current = false
    }
  }, [])
  const send = useMutation(api.reports.save)
  const { step, answers, digestionDetails, remark } = draft

  const change = (changes: (now: Draft) => Partial<Draft>) =>
    setDraft((now) => {
      const next = { ...now, ...changes(now) }
      drafts.set(id, next)
      return next
    })
  const answer = (name: AnswerName, value: ReportAnswers[AnswerName] | undefined) => {
    if (answers[name] !== value) change((now) => ({ answers: { ...now.answers, [name]: value } }))
  }
  const go = (to: number) => {
    setHasMoved(true)
    change(() => ({ step: to }))
  }
  const { save, state } = useSaving(async () => {
    if (!isComplete(answers)) return
    try {
      await send({ weekStart: week, utcOffset: utcOffset(), answers, digestionDetails, remark })
    } catch (error) {
      // Midnight has passed on the server, whatever this device's clock says.
      if (!(error instanceof ConvexError) || error.data?.code !== 'REPORT_CLOSED') throw error
      setIsClosed(true)
      return
    }
    if (drafts.get(id) === draft) drafts.delete(id)
    // Whoever left while it was being sent stays where they went.
    if (isHere.current) goTo(HOME)
  })
  const isSending = state === 'saving'
  // A newer version came from another device. One's own comes too, just before the page closes.
  if (draft.version !== version && !isSending) setDraft(freshDraft(mine))
  useEffect(() => {
    if (!isSending && drafts.get(id)?.version !== version) drafts.delete(id)
  }, [id, version, isSending])

  const cards = [
    ...REPORT_TOPICS.map(({ topic, answers: names }) => ({
      name: t(`report.topics.${topic}`),
      look: LOOKS[topic],
      isDone: isAnswered(names, answers),
    })),
    { name: t('report.comment'), look: 'bg-panel', isDone: true },
  ]
  const card = cards[step]!
  const firstOpen = cards.findIndex(({ isDone }) => !isDone)
  const topic = REPORT_TOPICS[step]
  const options = <T extends Exclude<AnswerName, MeasuredAnswer>>(name: T) =>
    (BEST_FIRST.includes(name) ? CHOICES[name].toReversed() : CHOICES[name]).map((value) => ({ value, label: t(`report.choices.${value}`) }))

  return (
    <ReportPage week={week} progress={<ProgressBar label={t('report.progress')} done={step} all={cards.length} />}>
      <p aria-live="polite" className="sr-only">
        {t('report.card', { number: step + 1, all: cards.length, name: card.name })}
      </p>
      <div className="flex flex-1 flex-col gap-8 lg:flex-row lg:gap-10">
        <nav aria-label={t('report.cards')} className="hidden w-64 flex-none flex-col gap-2 lg:flex">
          {cards.map(({ name, look, isDone }, index) => (
            <button
              key={name}
              type="button"
              aria-current={index === step ? 'step' : undefined}
              disabled={isSending || (firstOpen !== -1 && index > firstOpen)}
              onClick={() => index !== step && go(index)}
              className={`min-h-16 rounded-2xl px-4 py-3 text-left enabled:cursor-pointer ${FOCUS} ${index === step ? look : isDone && index < COMMENT ? 'bg-panel' : 'bg-quiet'}`}
            >
              <span className="block text-lg font-semibold">{name}</span>
              {t(`report.states.${index === step ? 'now' : index === COMMENT ? 'optional' : isDone ? 'answered' : 'toAnswer'}`)}
            </button>
          ))}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col gap-3 md:gap-4">
          <QuestionCard key={step} card={card} under={cards.slice(step + 1)} isNext={hasMoved}>
            {topic?.answers.map((name) => {
              const label = t(`report.questions.${name}`)
              if (isMeasured(name)) {
                return (
                  <RulerQuestion
                    key={name}
                    name={name}
                    label={label}
                    icon={REPORT_ICONS[name]}
                    unit={t(`report.units.${name}`)}
                    rulerLabel={t('workout.ruler', { what: label })}
                    scale={SCALES[name]}
                    start={answers[name]}
                    rest={answers[name] ?? RESTS[name]}
                    onChange={(value) => answer(name, value ?? undefined)}
                  />
                )
              }
              return (
                <ChoiceQuestion
                  key={name}
                  icon={REPORT_ICONS[name]}
                  label={label}
                  hint={name === 'wellbeing' ? t('report.wellbeingHint') : undefined}
                  options={options(name)}
                  value={answers[name] ?? null}
                  onChange={(value) => answer(name, value)}
                  isEven={CHOICES[name].length === 4}
                  isOnWhite={topic.topic === 'fitness'}
                />
              )
            })}
            {topic?.topic === 'diet' && answers.digestion !== undefined && answers.digestion !== 'fine' && (
              <Field
                label={t('report.details')}
                maxLength={MAX_DETAILS}
                value={digestionDetails}
                onChange={(event) => change(() => ({ digestionDetails: event.target.value }))}
              />
            )}
            {topic && !card.isDone && (
              <p className="mt-auto text-sm md:text-lg">
                {t(topic.answers.length === 2 ? 'report.answerBoth' : 'report.answerAll')}
              </p>
            )}
            {step === COMMENT && (
              <>
                <label className="flex flex-col gap-2 font-semibold md:text-xl">
                  {t('report.remark')}
                  <textarea
                    rows={6}
                    maxLength={MAX_COMMENT}
                    disabled={isSending}
                    value={remark}
                    onChange={(event) => change(() => ({ remark: event.target.value }))}
                    className={`${INPUT} py-3 font-normal`}
                  />
                </label>
                <p className="text-lg">{t('report.canCorrect')}</p>
              </>
            )}
          </QuestionCard>
          {isClosed && <Alert>{t('report.closed')}</Alert>}
          {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
          <div className="flex flex-none gap-3 pt-2">
            {step > 0 && (
              <Button look="quiet" aria-label={t('report.previous')} className="flex-none px-4!" disabled={isSending} onClick={() => go(step - 1)}>
                <ChevronLeft aria-hidden className="size-6" />
              </Button>
            )}
            {step < COMMENT ? (
              <Button look="action" className="flex-1" disabled={!card.isDone} onClick={() => go(step + 1)}>
                {t('report.next')}
              </Button>
            ) : (
              <Button
                look="action"
                className="flex-1"
                disabled={isSending || !isComplete(answers)}
                onClick={() => void save()}
              >
                {/* There may be nobody to send it to. */}
                {t(coach === null ? 'client.save' : 'report.send')}
              </Button>
            )}
          </div>
        </div>
      </div>
    </ReportPage>
  )
}
