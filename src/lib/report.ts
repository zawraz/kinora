import type { FunctionReturnType } from 'convex/server'
import type { TFunction } from 'i18next'
import type { api } from '../../convex/_generated/api'
import {
  CHOICES,
  isMeasured,
  scoreOf,
  type AnswerName,
  type MeasuredAnswer,
  type ReportAnswers,
} from '../../convex/model/reports'
import type { Language } from '../i18n'
import { formatNumber } from './progress'
import { levelsAround, type TrendLevel, type TrendPoint } from './trend'

export type Report = NonNullable<FunctionReturnType<typeof api.reports.ofClient>>['reports'][number]

/** How far apart the numbers beside a graph are at least. */
const STEPS: Record<MeasuredAnswer, number> = { sleepDuration: 1, water: 0.5 }

const measureText = (name: MeasuredAnswer, value: number, t: TFunction, language: Language) =>
  `${formatNumber(value, language)} ${t(`report.units.${name}`)}`

/** An answer in words, or a number with its unit. */
export const answerText = (name: AnswerName, answers: ReportAnswers, t: TFunction, language: Language): string =>
  isMeasured(name) ? measureText(name, answers[name], t, language) : t(`report.choices.${answers[name]}`)

/** One answer over time, for a `TrendChart`: the possible answers beside it, or round numbers around those given. */
export function trendOf(
  name: AnswerName,
  reports: Pick<Report, 'weekStart' | 'answers'>[],
  t: TFunction,
  language: Language,
): { points: TrendPoint[]; levels: TrendLevel[] } {
  const points = reports.map(({ weekStart, answers }) => ({ day: weekStart, value: scoreOf(name, answers) }))
  const levels = isMeasured(name)
    ? levelsAround(points.map(({ value }) => value), STEPS[name]).map((value) => ({ value, label: measureText(name, value, t, language) }))
    : CHOICES[name].map((choice, value) => ({ value, label: t(`report.shortChoices.${choice}`) }))
  return { points, levels }
}
