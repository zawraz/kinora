import { Gauge, HeartPulse, Hourglass, Repeat, Route, SlidersHorizontal, Timer } from 'lucide-react'
import type { ComponentType } from 'react'
import { Barbell } from '../components/Barbell'
import type { ShownQuantity } from '../../convex/model/tests'
import type { Quantity } from './progress'

type Icon = ComponentType<{ className?: string }>

/** One icon for each thing that is counted, the same everywhere. */
export const QUANTITY_ICONS: Record<Quantity, Icon> = {
  kg: Barbell,
  /** A machine's resistance. */
  level: SlidersHorizontal,
  reps: Repeat,
  seconds: Timer,
}

/** The rest between two sets. */
export const REST_ICON: Icon = Hourglass

/** The same for what is measured in endurance. */
export const ENDURANCE_ICONS: Record<'count' | 'time' | 'pulse' | 'distance' | 'pace', Icon> = {
  count: Repeat,
  time: Timer,
  pulse: HeartPulse,
  distance: Route,
  pace: Gauge,
}

/** The same for what a test measures. The speed is the pace said another way. */
export const TEST_ICONS: Record<ShownQuantity, Icon> = {
  distance: ENDURANCE_ICONS.distance,
  time: ENDURANCE_ICONS.time,
  weight: QUANTITY_ICONS.kg,
  reps: QUANTITY_ICONS.reps,
  pulse: ENDURANCE_ICONS.pulse,
  speed: ENDURANCE_ICONS.pace,
  pace: ENDURANCE_ICONS.pace,
}
