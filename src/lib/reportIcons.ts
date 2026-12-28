import { BatteryCharging, BedDouble, GlassWater, Moon, Smile, Utensils } from 'lucide-react'
import type { ComponentType } from 'react'
import type { AnswerName } from '../../convex/model/reports'
import { Liver } from '../components/Liver'

/** One icon for each answer of the weekly report, the same everywhere. */
export const REPORT_ICONS: Record<AnswerName, ComponentType<{ className?: string }>> = {
  wellbeing: Smile,
  recovery: BatteryCharging,
  sleepDuration: Moon,
  sleepQuality: BedDouble,
  diet: Utensils,
  water: GlassWater,
  digestion: Liver,
}
