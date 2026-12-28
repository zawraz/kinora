import { CircleQuestionMark } from 'lucide-react'
import type { ComponentProps } from 'react'

/** Right after a name, on the line of its last word: opens what explains it. Black while that is open. */
export function QuestionMark({ label, className = '', ...props }: { label: string } & ComponentProps<'button'>) {
  return (
    // With the word joiner, the line can't break before the button.
    <span className="whitespace-nowrap">
      {'\u2060'}
      <button
        type="button"
        aria-label={label}
        title={label}
        className={`group inline-flex size-11 cursor-pointer items-center justify-center align-top focus-visible:outline-3 focus-visible:outline-action ${className}`}
        {...props}
      >
        <CircleQuestionMark
          aria-hidden
          className="size-6 group-aria-pressed:fill-ink group-aria-pressed:[&>path]:stroke-white md:size-7"
        />
      </button>
    </span>
  )
}
