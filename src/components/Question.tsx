import { useId, type ComponentProps, type ComponentType } from 'react'
import { Ruler } from './Ruler'

/** A question on a `QuestionCard`, answered with one tap. No answer is chosen until there is a `value`. */
export function ChoiceQuestion<T extends string>({
  icon: Icon,
  label,
  hint,
  options,
  value,
  onChange,
  isEven = false,
  isOnWhite = false,
}: {
  icon?: ComponentType<{ className?: string }>
  label: string
  /** A line under the answers. */
  hint?: string
  options: { value: T; label: string }[]
  value: T | null
  onChange: (value: T) => void
  /** Four short answers in equal columns, two by two on a phone; otherwise each is as wide as its words. */
  isEven?: boolean
  /** For a white card, where white answers wouldn't show. */
  isOnWhite?: boolean
}) {
  const hintId = useId()
  return (
    <div role="group" aria-label={label} aria-describedby={hint && hintId} className="flex flex-col gap-2">
      <span aria-hidden className="flex items-center gap-2 font-semibold md:text-xl">
        {Icon && <Icon className="size-5 flex-none md:size-6" />}
        {label}
      </span>
      <div className={isEven ? 'grid grid-cols-2 gap-2 sm:grid-cols-4' : 'flex flex-wrap gap-2'}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className={`min-h-11 cursor-pointer rounded-xl font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white ${isEven ? 'px-0.5' : 'px-4'} ${isOnWhite ? 'bg-quiet' : 'bg-white'}`}
          >
            {option.label}
          </button>
        ))}
      </div>
      {hint && <p id={hintId} className="text-sm md:text-base">{hint}</p>}
    </div>
  )
}

/** A question on a `QuestionCard`, answered with a number on a ruler. */
export function RulerQuestion(props: ComponentProps<typeof Ruler>) {
  return (
    <div className="flex flex-col gap-1">
      <span aria-hidden className="font-semibold md:text-xl">
        {props.label}
      </span>
      <Ruler {...props} />
    </div>
  )
}
