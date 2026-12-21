const CARDS = [
  'bg-card-warmup -translate-x-14 -rotate-14',
  'bg-card-a -translate-x-5 -rotate-5',
  'bg-card-c translate-x-5 rotate-5',
  'bg-card-b translate-x-14 rotate-14',
]

/** The fanned deck: decoration only. */
export function CardFan() {
  return (
    <div aria-hidden className="relative mx-auto h-56 w-36 md:h-80 md:w-52">
      {CARDS.map((card) => (
        <div key={card} className={`absolute inset-x-0 inset-y-4 rounded-3xl ${card}`} />
      ))}
    </div>
  )
}
