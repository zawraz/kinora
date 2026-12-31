import { useTranslation } from 'react-i18next'
import type { Mark as MarkKind } from '../../convex/model/unsaved'

const LOOKS = { added: 'bg-ink text-white', changed: 'bg-signal', removed: 'bg-white' } as const satisfies Record<MarkKind, string>

/** Says after a name what will happen to it once the plan is saved. */
export function Mark({ kind }: { kind: MarkKind }) {
  const { t } = useTranslation()
  return (
    <span className={`ml-2 inline-block border-2 border-ink px-1.5 align-[0.1em] font-sans text-sm tracking-normal ${LOOKS[kind]}`}>
      {t(`unsaved.marks.${kind}`)}
    </span>
  )
}
