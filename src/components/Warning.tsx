import { TriangleAlert } from 'lucide-react'

/** The yellow sign beside a number that is not what the coach asked for. The words are for whoever uses it. */
export function Warning({ className = '' }: { className?: string }) {
  return <TriangleAlert aria-hidden className={`flex-none fill-signal text-ink ${className}`} />
}
