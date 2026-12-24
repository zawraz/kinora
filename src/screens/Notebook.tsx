import { useMutation, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { NotebookPen, Plus } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { MAX_ITEM } from '../../convex/model/notebook'
import { Alert } from '../components/Alert'
import { Block } from '../components/Block'
import { Field } from '../components/Field'
import { Remove } from '../components/Remove'
import { Said } from '../components/Said'
import { TickRow } from '../components/TickRow'
import { useArmed } from '../lib/armed'
import { notebookProblem } from '../lib/notebook'
import { useFocusAfterLeaving } from '../lib/useFocusAfterLeaving'
import { useOpenItem } from '../lib/useOpenItem'
import { useSaving } from '../lib/useSaving'
import { useWhileHere } from '../lib/useWhileHere'
import { NameSheet } from './NameSheet'

type Item = NonNullable<FunctionReturnType<typeof api.notebook.mine>>['items'][number]

/** A coach's notebook on their home screen: things to do, which only they see. */
export function Notebook() {
  const { t } = useTranslation()
  const notebook = useQuery(api.notebook.mine)
  const [said, setSaid] = useState('')
  if (!notebook) return null
  return (
    <Block title={t('notebook.title')} icon={NotebookPen} look="bg-card-c">
      <Said text={said} />
      <Items {...notebook} onSay={setSaid} />
      <NewItem onSay={setSaid} />
      <p>{t('notebook.private')}</p>
    </Block>
  )
}

/** The items to tick off, change and delete, and the button that clears the ticked ones. */
function Items({
  items,
  hasMoreTicked,
  onSay,
}: {
  items: Item[]
  hasMoreTicked: boolean
  onSay: (text: string) => void
}) {
  const { t } = useTranslation()
  const { list, rest, leave, keep } = useFocusAfterLeaving<HTMLDivElement>()
  const setTicked = useMutation(api.notebook.setTicked)
  const update = useMutation(api.notebook.update)
  const remove = useMutation(api.notebook.remove)
  const clearTicked = useMutation(api.notebook.clearTicked)
  const [changed, setChanged] = useState<Id<'notebookItems'> | null>(null)
  const open = useOpenItem(items, changed)
  const ticked = items.filter(({ isTicked }) => isTicked)

  const tick = useSaving(
    async ({ id, isTicked }: Item) => {
      onSay('')
      // Ticking moves the item down; the focus stays on its box.
      keep(id, '[role="checkbox"]')
      await setTicked({ id, isTicked: !isTicked })
    },
    (error) => notebookProblem(error, t),
  )
  const clear = useSaving(async () => {
    onSay('')
    await leave(ticked[0]!.id, () => clearTicked({}))
    onSay(t('notebook.wasCleared'))
  })
  const failure = tick.problem ?? (tick.state === 'failed' || clear.state === 'failed' ? t('client.failed') : null)

  return (
    <div ref={rest} tabIndex={-1} className="flex flex-col gap-4 outline-none empty:-mb-4">
      {failure && <Alert>{failure}</Alert>}
      {items.length > 0 && (
        <ul ref={list} className="grid gap-2 lg:grid-cols-2">
          {items.map((item) => (
            <li key={item.id} data-id={item.id} tabIndex={-1} className="flex min-w-0 outline-none">
              <TickRow
                text={item.text}
                isTicked={item.isTicked}
                onTick={() => void tick.save(item)}
                opening={{ label: t('notebook.change', { name: item.text }), onOpen: () => setChanged(item.id) }}
              />
            </li>
          ))}
        </ul>
      )}
      {ticked.length > 0 && (
        <ClearTicked
          number={`${ticked.length}${hasMoreTicked ? '+' : ''}`}
          disabled={clear.state === 'saving'}
          onClear={() => void clear.save()}
        />
      )}
      {open && (
        <ItemSheet
          key={open.id}
          initial={open.text}
          onSave={(text) => update({ id: open.id, text })}
          onRemove={async () => {
            onSay('')
            await leave(open.id, () => remove({ id: open.id }))
            onSay(t('notebook.wasRemoved'))
          }}
          onClose={() => {
            keep(open.id)
            setChanged(null)
          }}
        />
      )}
    </div>
  )
}

/** Deletes the ticked items together, on a second press: they can't be brought back. */
function ClearTicked({ number, disabled, onClear }: { number: string; disabled: boolean; onClear: () => void }) {
  const { t } = useTranslation()
  const { isArmed, press } = useArmed(onClear)
  const armed = t('notebook.clearArmed')
  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={press}
        className="relative min-h-11 cursor-pointer self-start font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action disabled:opacity-60"
      >
        {isArmed ? armed : t('notebook.clear', { number })}
        {/* What is left of the time to press again. */}
        {isArmed && <span aria-hidden className="absolute inset-x-0 bottom-0 h-1.5 origin-left bg-signal motion-safe:animate-disarm" />}
      </button>
      <p aria-live="polite" className="sr-only">
        {isArmed ? armed : ''}
      </p>
    </>
  )
}

/** The form for one more item. It empties once the item is saved, and keeps the focus. */
function NewItem({ onSay }: { onSay: (text: string) => void }) {
  const { t } = useTranslation()
  const create = useMutation(api.notebook.create)
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const { save, state, problem } = useSaving(
    async (sent: string) => {
      onSay('')
      await create({ text: sent })
      // What was typed meanwhile stays.
      setText((now) => (now === sent ? '' : now))
      onSay(t('notebook.added', { name: sent.trim() }))
      // The plus has the focus when it was pressed.
      if (input.current?.form?.contains(document.activeElement)) input.current.focus()
    },
    (error) => notebookProblem(error, t),
  )
  const failure = problem ?? (state === 'failed' ? t('client.failed') : null)
  return (
    <>
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (state !== 'saving') void save(text)
        }}
      >
        <Field
          ref={input}
          className="flex-1"
          label={t('notebook.new')}
          placeholder={t('notebook.placeholder')}
          value={text}
          onChange={(event) => setText(event.target.value)}
          required
          pattern=".*\S.*"
          maxLength={MAX_ITEM}
          autoComplete="off"
        />
        <button
          type="submit"
          aria-label={t('notebook.add')}
          className="flex size-14 flex-none cursor-pointer items-center justify-center border-3 border-ink bg-ink text-white focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action"
        >
          <Plus aria-hidden className="size-5" />
        </button>
      </form>
      {failure && <Alert>{failure}</Alert>}
    </>
  )
}

/** The form for changing an item, which can also be deleted there. */
function ItemSheet({
  initial,
  onSave,
  onRemove,
  onClose,
}: {
  initial: string
  onSave: (text: string) => Promise<unknown>
  onRemove: () => Promise<unknown>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const close = useWhileHere(onClose)
  return (
    <NameSheet
      title={t('notebook.changeTitle')}
      label={t('notebook.text')}
      initial={initial}
      maxLength={MAX_ITEM}
      problemOf={(error) => notebookProblem(error, t)}
      onSave={onSave}
      onClose={onClose}
    >
      <Remove
        label={t('notebook.remove')}
        warning={t('notebook.removeWarning')}
        onRemove={async () => {
          await onRemove()
          close()
        }}
      />
    </NameSheet>
  )
}
