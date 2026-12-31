import { useId, type ComponentProps, type ComponentType } from 'react'
import { INPUT } from './classes'

/** A text box under its name. With an `icon`, that is shown instead and the name is for screen readers. */
export function Field({
  label,
  icon: Icon,
  unit,
  className = '',
  ...props
}: { label: string; icon?: ComponentType<{ className?: string }>; unit?: string } & ComponentProps<'input'>) {
  const id = useId()
  const input = <input id={id} className={INPUT} {...props} />
  return (
    <div className={`flex min-w-0 flex-col gap-2 ${className}`}>
      <label htmlFor={id} className={`font-semibold md:text-xl ${Icon ? 'relative flex min-h-6 items-center md:min-h-7' : ''}`}>
        {Icon ? (
          <>
            <Icon aria-hidden className="size-6 flex-none" />
            <span className="sr-only">{label}</span>
          </>
        ) : (
          label
        )}
      </label>
      {unit ? <WithUnit unit={unit}>{input}</WithUnit> : input}
    </div>
  )
}

/** A text box with its unit after it. */
export function WithUnit({ unit, unitClass = '', children }: { unit: string; unitClass?: string; children: ComponentProps<'div'>['children'] }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      {children}
      <span aria-hidden className={`flex-none font-semibold md:text-lg md:leading-6 ${unitClass}`}>
        {unit}
      </span>
    </div>
  )
}
