import { Gauge, HeartPulse, Repeat, Route, Timer } from 'lucide-react'
import type { ComponentType } from 'react'
import { Barbell } from '../components/Barbell'
import type { Quantity } from './progress'

type Icon = ComponentType<{ className?: string }>

/** One icon for each thing that is counted, the same everywhere. */
export const QUANTITY_ICONS: Record<Quantity, Icon> = {
  kg: Barbell,
  reps: Repeat,
  seconds: Timer,
}

/** The same for what is measured in endurance. */
export const ENDURANCE_ICONS: Record<'count' | 'time' | 'pulse' | 'distance' | 'pace', Icon> = {
  count: Repeat,
  time: Timer,
  pulse: HeartPulse,
  distance: Route,
  pace: Gauge,
}
