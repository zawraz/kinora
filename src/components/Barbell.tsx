/** A barbell lying level: lucide's own is tilted, and hard to tell apart when small. */
export function Barbell({ className = '' }: { className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M2 10v4M5.5 7v10M5.5 12h13M18.5 7v10M22 10v4" />
    </svg>
  )
}
