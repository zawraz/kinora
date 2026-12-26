import { Copy } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { TestFields as Fields } from '../../../convex/model/ownTests'
import { useIsPhone } from '../../lib/useIsPhone'
import { TestFields } from './TestFields'

/** What a client's copy of a test is like, for their coach to adjust. */
export function ForClient({
  firstName,
  fields,
  hasOwn = false,
  isByList = false,
  onChange,
}: {
  /** The client's, as the coach calls them. */
  firstName: string | null
  fields: Fields
  /** Whether it is being made from one of the coach's own tests, which is then said to stay as it is. */
  hasOwn?: boolean
  /** Whether it opens by a list: beside it, or below it on phones. It then comes into sight. */
  isByList?: boolean
  onChange: (fields: Fields) => void
}) {
  const { t } = useTranslation()
  const heading = useRef<HTMLHeadingElement>(null)
  const isPhone = useIsPhone()
  useEffect(() => {
    if (!isByList) return
    // Not returned: newer browsers give a promise here, which the effect would take for its cleanup.
    heading.current?.scrollIntoView?.({ block: isPhone ? 'start' : 'nearest' })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <h3 ref={heading} className="scroll-mt-4 text-xl font-extrabold wrap-anywhere md:text-2xl">
        {firstName ? t('tests.for', { name: firstName }) : t('tests.forNoName')}
      </h3>
      <TestFields fields={fields} onChange={onChange} />
      {hasOwn && (
        <p className="flex items-start gap-3 bg-quiet p-4 md:text-lg">
          <Copy aria-hidden className="mt-0.5 size-6 flex-none" />
          {firstName ? t('tests.copy', { name: firstName }) : t('tests.copyNoName')}
        </p>
      )}
    </>
  )
}
