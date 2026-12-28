/** Someone running, for endurance; drawn like `Barbell`, as lucide has none. */
export function Runner({ className = '' }: { className?: string }) {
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
      <circle cx="16" cy="4" r="2" />
      <path d="M5.5 11 8 7.5l5 .5-2.5 6 4.5 2.5-1.5 5M10.5 14 9 18H4M13 8l2.5 3.5H19" />
    </svg>
  )
}
