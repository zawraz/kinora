/** A few choices side by side, one of them on. They wrap where there is no room. */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 self-start rounded-2xl border-3 border-ink bg-white p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="min-h-11 cursor-pointer rounded-xl px-4 font-semibold focus-visible:outline-3 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white md:text-lg"
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
