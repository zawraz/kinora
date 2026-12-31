import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Check, GripVertical, Plus } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { MovableList } from '../../components/MovableList'
import { Moving } from '../../components/Moving'

/** `short` is what a phone has room for: the part of the name that sets it apart, or an icon. */
export type Tab = { key: string; name: string; short: ReactNode; isDone: boolean }

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'
const BOX = 'flex h-9 flex-none items-center border-2 border-ink md:h-11'

/** The trainings of a plan as small tabs. The open one has a grip, to move it among the others; the plus adds one. */
export function TrainingTabs({
  tabs,
  shown,
  onShow,
  onMove,
  onAdd,
  last,
}: {
  tabs: Tab[]
  shown: string
  onShow: (key: string) => void
  /** Gets the new order; missing when it can't be changed. */
  onMove?: (keys: string[]) => void
  onAdd?: () => void
  /** Another card of the deck, at the end of the line. */
  last?: Tab
}) {
  const { t } = useTranslation()
  return (
    <div role="group" aria-label={t('client.trainings')} className="flex items-center gap-1.5 md:gap-2">
      <Moving isByHand className="-m-1 flex min-w-0 gap-1.5 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:gap-2">
        <MovableList isRow ids={tabs.map(({ key }) => key)} nameOf={(key) => tabs.find((tab) => tab.key === key)?.name ?? ''} onMove={(keys) => onMove?.(keys)}>
          {tabs.map((tab) => (
            <TrainingTab key={tab.key} tab={tab} isHere={tab.key === shown} canMove={!!onMove && tabs.length > 1} onShow={() => onShow(tab.key)} />
          ))}
        </MovableList>
      </Moving>
      {onAdd && (
        <button
          type="button"
          aria-label={t('client.addTraining')}
          onClick={onAdd}
          className={`${BOX} w-9 cursor-pointer justify-center border-dashed md:w-11 ${FOCUS}`}
        >
          <Plus aria-hidden strokeWidth={3} className="size-5" />
        </button>
      )}
      {last && (
        <button
          type="button"
          aria-label={last.name}
          aria-current={last.key === shown ? 'true' : undefined}
          onClick={() => onShow(last.key)}
          className={`${BOX} ml-auto w-11 cursor-pointer justify-center ${last.key === shown ? 'bg-signal' : 'bg-quiet'} ${FOCUS}`}
        >
          {last.short}
        </button>
      )}
    </div>
  )
}

function TrainingTab({ tab: { key, name, short, isDone }, isHere, canMove, onShow }: { tab: Tab; isHere: boolean; canMove: boolean; onShow: () => void }) {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: key })
  const box = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (isHere) box.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [isHere])
  return (
    <div
      ref={(node) => {
        setNodeRef(node)
        box.current = node
      }}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`${BOX} ${isHere ? 'bg-signal' : 'bg-quiet'} ${isDragging ? 'z-10 shadow-[4px_4px_0_var(--color-ink)]' : ''}`}
    >
      {isHere && canMove && (
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={t('client.moveExercise', { name })}
          className={`flex h-full w-8 cursor-grab touch-none items-center justify-center active:cursor-grabbing ${FOCUS}`}
        >
          <GripVertical aria-hidden className="size-5" />
        </button>
      )}
      <button
        type="button"
        aria-label={name}
        aria-current={isHere ? 'true' : undefined}
        onClick={onShow}
        className={`flex h-full min-w-10 cursor-pointer items-center justify-center gap-1 font-bold whitespace-nowrap md:px-4 md:text-lg ${isHere && canMove ? 'pr-3 md:pl-1' : 'px-3'} ${FOCUS}`}
      >
        <span className="max-w-32 truncate md:hidden">{short}</span>
        <span className="hidden max-w-60 truncate md:block">{name}</span>
        {isDone && <Check aria-hidden strokeWidth={4} className="size-3.5 flex-none" />}
      </button>
    </div>
  )
}
