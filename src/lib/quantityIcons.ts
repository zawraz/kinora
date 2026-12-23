import { Repeat, Timer } from 'lucide-react'
import type { ComponentType } from 'react'
import { Barbell } from '../components/Barbell'
import type { Quantity } from './progress'

/** One icon for each thing that is counted, the same everywhere. */
export const QUANTITY_ICONS: Record<Quantity, ComponentType<{ className?: string }>> = {
  kg: Barbell,
  reps: Repeat,
  seconds: Timer,
}
