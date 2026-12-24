/**
 * The top edge of a card further down a deck: a thin strip with a small name. The card in front
 * covers the rest, as it comes later on the page.
 */
export function Peek({ name, className }: { name: string; className: string }) {
  return (
    <div aria-hidden className={`relative truncate border-3 border-b-0 border-ink px-3 pt-0.5 pb-3 text-xs leading-4 font-semibold ${className}`}>
      {name}
    </div>
  )
}
