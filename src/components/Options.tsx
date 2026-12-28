import type { ReactNode } from 'react'

/**
 * A few choices under their name, each a button of its own; the one that is on is black. They wrap
 * where there is no room. `Choice` is the tighter one, in a frame, without a name on the screen.
 */
export function Options<T extends string>({
  label,
  options,
  value,
  onChange,
  look = 'bg-white',
  isBig = false,
}: {
  label: string
  options: { value: T; label: string; mark?: ReactNode }[]
  value: T
  onChange: (value: T) => void
  /** How the others look. */
  look?: string
  /** For the main choice of a form: outlined, as tall as a button, and together as wide as the form. */
  isBig?: boolean
}) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-col gap-2">
      <span aria-hidden className="font-semibold md:text-xl">
        {label}
      </span>
      <div className={`flex flex-wrap ${isBig ? 'gap-1.5 max-[24rem]:gap-1 md:gap-2' : 'gap-2'}`}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className={`flex cursor-pointer items-center justify-center gap-1.5 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white aria-pressed:[&_[data-mark]]:border-white ${isBig ? 'min-h-14 flex-auto border-2 border-ink px-2 font-bold max-[24rem]:gap-1 max-[24rem]:px-1 max-[24rem]:text-sm md:text-lg' : 'min-h-11 px-4'} ${look}`}
          >
            {option.mark}
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}
