/** The bar in an armed button that runs down in `time`, what is left to press again. The button is `relative`. */
export function TimeLeft({ time, look = 'bg-signal' }: { time: number; look?: 'bg-signal' | 'bg-ink' }) {
  return (
    <span
      aria-hidden
      style={{ animationDuration: `${time}ms` }}
      className={`absolute inset-x-0 bottom-0 h-1.5 origin-left motion-safe:animate-disarm ${look}`}
    />
  )
}
