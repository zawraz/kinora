import { useMutation, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { CalendarClock, Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { addDays } from '../../convex/model/dates'
import { MAX_DAYS_AHEAD, MAX_ITEM, type Deadline } from '../../convex/model/notebook'
import { Alert } from '../components/Alert'
import { INPUT } from '../components/classes'
import { Field } from '../components/Field'
import { Moving } from '../components/Moving'
import { InlineOffer, NotificationOffer } from '../components/NotificationOffer'
import { Leaving } from '../components/Leaving'
import { Page } from '../components/Page'
import { RemoveInSheet } from '../components/RemoveInSheet'
import { Said } from '../components/Said'
import { TickRow } from '../components/TickRow'
import { TimeLeft } from '../components/TimeLeft'
import { Title } from '../components/Title'
import { SaveButtons } from '../components/SaveButtons'
import { Sheet } from '../components/Sheet'
import { currentLanguage } from '../i18n'
import { useArmed } from '../lib/armed'
import { deadlineFrom, deadlineText, draftOf, notebookProblem, useNow, type DeadlineDraft } from '../lib/notebook'
import { useDeadlineOffer } from '../lib/notificationOffers'
import { useUnsaved } from '../lib/unsaved'
import { useFailure, type Failures } from '../lib/useFailure'
import { useFocusAfterLeaving } from '../lib/useFocusAfterLeaving'
import { useOpenItem } from '../lib/useOpenItem'
import { useSaving } from '../lib/useSaving'
import { useToday } from '../lib/useToday'
import { useWhileHere } from '../lib/useWhileHere'

type Item = NonNullable<FunctionReturnType<typeof api.notebook.mine>>['items'][number]

/** A coach's notes: things to do, some with a deadline, which only they see. */
export function Notebook() {
  const { t } = useTranslation()
  const notebook = useQuery(api.notebook.mine)
  const [said, setSaid] = useState('')
  const failures = useFailure(notebookProblem)
  const offer = useDeadlineOffer()
  return (
    <Page>
      <div className="flex max-w-4xl flex-col gap-1">
        <Title>{t('notebook.title')}</Title>
        <p className="text-lg md:text-xl">{t('notebook.private')}</p>
      </div>
      {notebook && (
        <div className="flex max-w-4xl flex-col slab bg-card-c p-4 md:p-6">
          <Said text={said} />
          <NewItem {...failures} onSay={setSaid} onDeadline={offer.onDeadline} />
          <InlineOffer isOpen={offer.isOpen}>
            <div className="pt-4">
              <div className="border-3 border-ink bg-panel p-4">
                <NotificationOffer isCoach onAnswered={offer.onAnswered} />
              </div>
            </div>
          </InlineOffer>
          <div className="pt-6">
            <Items {...notebook} {...failures} onSay={setSaid} onDeadline={offer.onDeadline} />
          </div>
        </div>
      )}
    </Page>
  )
}

/** The items to tick off, change and delete, and the button that clears the ticked ones. */
function Items({
  items,
  hasMoreTicked,
  newestTickedAt,
  attempt,
  failureAt,
  onSay,
  onDeadline,
}: {
  items: Item[]
  hasMoreTicked: boolean
  newestTickedAt: number | null
  onSay: (text: string) => void
  onDeadline: () => void
} & Failures) {
  const { t } = useTranslation()
  const now = useNow()
  const { list, rest, leave, keep } = useFocusAfterLeaving<HTMLDivElement>()
  const setTicked = useMutation(api.notebook.setTicked)
  const update = useMutation(api.notebook.update)
  const remove = useMutation(api.notebook.remove)
  const clearTicked = useMutation(api.notebook.clearTicked)
  const [changed, setChanged] = useState<Id<'notebookItems'> | null>(null)
  const open = useOpenItem(items, changed)
  const ticked = items.filter(({ isTicked }) => isTicked)

  const tick = ({ id, isTicked }: Item) =>
    void attempt({ about: id, at: 'items' }, async () => {
      onSay('')
      // Ticking moves the item down; the focus stays on its box.
      keep(id, '[role="checkbox"]')
      await setTicked({ id, isTicked: !isTicked })
    })
  const clear = useSaving((upTo: number) =>
    attempt({ about: 'ticked', at: 'items' }, async () => {
      onSay('')
      // The first one may stay, when it was unticked meanwhile.
      await leave(ticked[0]!.id, () => clearTicked({ upTo }), { mayStay: true })
      onSay(t('notebook.wasCleared'))
    }),
  )
  const failure = failureAt('items')

  return (
    <Moving ref={rest} tabIndex={-1} className="flex flex-col gap-4 outline-none empty:-mb-4">
      {failure && <Alert>{failure}</Alert>}
      {items.length > 0 && (
        <Moving as="ul" ref={list} className="grid gap-2">
          {items.map((item) => (
            <li key={item.id} data-id={item.id} tabIndex={-1} className="flex min-w-0 outline-none">
              <TickRow
                text={item.text}
                note={item.deadline && <DueLine deadline={item.deadline} isTicked={item.isTicked} now={now} />}
                isTicked={item.isTicked}
                onTick={() => tick(item)}
                opening={{ label: t('notebook.change', { name: item.text }), onOpen: () => setChanged(item.id) }}
              />
            </li>
          ))}
        </Moving>
      )}
      {ticked.length > 0 && (
        <ClearTicked
          number={`${ticked.length}${hasMoreTicked ? '+' : ''}`}
          newest={newestTickedAt!}
          isSaving={clear.state === 'saving'}
          onClear={(upTo) => void clear.save(upTo)}
        />
      )}
      {open && (
        <NoteSheet
          key={open.id}
          item={open}
          onSave={async (text, deadline) => {
            await attempt({ about: open.id }, () => update({ id: open.id, text, deadline }))
            if (deadline && deadline.at !== open.deadline?.at) onDeadline()
          }}
          onRemove={() =>
            attempt({ about: open.id }, async () => {
              onSay('')
              await leave(open.id, () => remove({ id: open.id }))
              onSay(t('notebook.wasRemoved'))
            })
          }
          onClose={() => {
            keep(open.id)
            setChanged(null)
          }}
        />
      )}
    </Moving>
  )
}

/** When a note is due, under its text. Only one that is due already stands out. */
function DueLine({ deadline, isTicked, now }: { deadline: Deadline; isTicked: boolean; now: number }) {
  const { t } = useTranslation()
  const isDue = !isTicked && deadline.at <= now
  return (
    <span className={`mt-0.5 inline-flex items-center gap-1.5 ${isDue ? 'bg-signal px-1.5 font-semibold' : ''}`}>
      <CalendarClock aria-hidden className="size-4 flex-none" />
      {t(isDue ? 'notebook.overdue' : 'notebook.due', { when: deadlineText(deadline, now, currentLanguage(), t) })}
    </span>
  )
}

const LINK =
  'flex min-h-11 cursor-pointer items-center gap-2 self-start font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action'

/**
 * The deadline of a note: a button until there is one, then its day and hour, and a button that takes it
 * away. Each fades out as the other comes in, and the focus goes along. `kept` is the day it has already,
 * which may have passed; any other one is today or later.
 */
function DeadlineFields({
  draft,
  kept,
  onChange,
}: {
  draft: DeadlineDraft | null
  kept?: string
  onChange: (draft: DeadlineDraft | null) => void
}) {
  const { t } = useTranslation()
  const today = useToday()
  const isOpen = draft !== null
  // What wasn't needed yet isn't there, and the last day and hour stay while they fade out.
  const [startedOpen] = useState(isOpen)
  const [wasSwitched, setWasSwitched] = useState(false)
  if (isOpen !== startedOpen && !wasSwitched) setWasSwitched(true)
  const [last, setLast] = useState(draft)
  if (draft && draft !== last) setLast(draft)
  const shown = draft ?? last
  const fields = useRef<HTMLDivElement>(null)
  const add = useRef<HTMLButtonElement>(null)
  const isPressed = useRef(false)
  useEffect(() => {
    if (!isPressed.current) return
    isPressed.current = false
    if (isOpen) fields.current?.querySelector('input')?.focus()
    else add.current?.focus()
  }, [isOpen])
  const change = (next: DeadlineDraft | null) => {
    isPressed.current = true
    onChange(next)
  }
  return (
    // The room around what fades is for the outline of the focus, which would be cut off.
    <div className="-m-1.5">
      {(!startedOpen || wasSwitched) && (
        <Leaving isGone={isOpen} isNew={startedOpen}>
          <div className="p-1.5">
            <button ref={add} type="button" onClick={() => change({ day: addDays(today, 1), hour: '' })} className={LINK}>
              <CalendarClock aria-hidden className="size-5 flex-none" />
              {t('notebook.addDeadline')}
            </button>
          </div>
        </Leaving>
      )}
      {shown && (
        <Leaving isGone={!isOpen} isNew={!startedOpen}>
          <div ref={fields} className="flex flex-col gap-2 p-1.5">
            <div className="grid items-end gap-3 min-[23rem]:grid-cols-2 md:max-w-xl md:gap-4 max-md:[&_input]:px-2.5">
              <Field
                label={t('notebook.day')}
                type="date"
                value={shown.day}
                // Without a deadline, what is left here mustn't stop the form.
                min={!isOpen ? undefined : kept !== undefined && kept < today ? kept : today}
                max={isOpen ? addDays(today, MAX_DAYS_AHEAD) : undefined}
                onChange={(event) => onChange({ ...shown, day: event.target.value })}
                required={isOpen}
              />
              <Field label={t('notebook.hour')} type="time" value={shown.hour} onChange={(event) => onChange({ ...shown, hour: event.target.value })} />
            </div>
            <button type="button" onClick={() => change(null)} className={LINK}>
              <X aria-hidden className="size-5 flex-none" />
              {t('notebook.removeDeadline')}
            </button>
          </div>
        </Leaving>
      )}
    </div>
  )
}

/** The text of a note. It grows with what is written, so that all of it shows. Enter saves, as in a box of one line. */
function NoteField({ label, className = '', ...props }: { label: string } & ComponentProps<'textarea'>) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <label htmlFor={id} className="font-semibold md:text-xl">
        {label}
      </label>
      <textarea
        id={id}
        rows={1}
        required
        maxLength={MAX_ITEM}
        onKeyDown={(event) => {
          // With a composed character, Enter only ends that one.
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
          event.preventDefault()
          event.currentTarget.form?.requestSubmit()
        }}
        className={`${INPUT} field-sizing-content resize-none py-[0.6875rem] ${className}`}
        {...props}
      />
    </div>
  )
}

/** Changes a note and its deadline, or deletes it. */
function NoteSheet({
  item,
  onSave,
  onRemove,
  onClose,
}: {
  item: Item
  onSave: (text: string, deadline: Deadline | null) => Promise<unknown>
  onRemove: () => Promise<unknown>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(item.text)
  const [draft, setDraft] = useState(item.deadline && draftOf(item.deadline))
  const close = useWhileHere(onClose)
  const { save, state, problem } = useSaving(
    async () => {
      await onSave(text, draft && deadlineFrom(draft))
      close()
    },
    (error) => notebookProblem(error, t),
  )
  return (
    <Sheet title={t('notebook.changeTitle')} keepOpen onClose={onClose}>
      <Moving
        as="form"
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          if (text.trim() && state !== 'saving') void save()
        }}
      >
        <NoteField
          label={t('notebook.text')}
          className="min-h-28"
          value={text}
          onChange={(event) => setText(event.target.value)}
          readOnly={state === 'saving'}
          data-autofocus
        />
        <DeadlineFields draft={draft} kept={item.deadline ? draftOf(item.deadline).day : undefined} onChange={setDraft} />
        {problem && <Alert>{problem}</Alert>}
        <SaveButtons state={state} />
      </Moving>
      <RemoveInSheet
        label={t('notebook.remove')}
        warning={t('notebook.removeWarning')}
        onRemove={async () => {
          await onRemove()
          close()
        }}
      />
    </Sheet>
  )
}

/**
 * Deletes the ticked items together, on a second press: they can't be brought back. Only those ticked
 * by the first press go. While it is saving, presses do nothing, and the button keeps the focus.
 */
function ClearTicked({
  number,
  newest,
  isSaving,
  onClear,
}: {
  number: string
  /** When the last of them was ticked. */
  newest: number
  isSaving: boolean
  onClear: (upTo: number) => void
}) {
  const { t } = useTranslation()
  const upTo = useRef(newest)
  const { isArmed, press, onKeyDown, time } = useArmed(() => onClear(upTo.current))
  const armed = t('notebook.clearArmed')
  return (
    <>
      <button
        type="button"
        aria-disabled={isSaving}
        onKeyDown={onKeyDown}
        onClick={() => {
          if (isSaving) return
          if (!isArmed) upTo.current = newest
          press()
        }}
        className="relative min-h-11 cursor-pointer self-start font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action aria-disabled:opacity-60"
      >
        {isArmed ? armed : t('notebook.clear', { number })}
        {isArmed && <TimeLeft time={time} />}
      </button>
      <p aria-live="polite" className="sr-only">
        {isArmed ? armed : ''}
      </p>
    </>
  )
}

/** The form for one more item. It empties once the item is saved, and keeps the focus. */
function NewItem({ attempt, failureAt, onSay, onDeadline }: { onSay: (text: string) => void; onDeadline: () => void } & Failures) {
  const { t } = useTranslation()
  const create = useMutation(api.notebook.create)
  const [text, setText] = useState('')
  const [draft, setDraft] = useState<DeadlineDraft | null>(null)
  useUnsaved(text !== '' || draft !== null)
  const input = useRef<HTMLTextAreaElement>(null)
  const { save, state } = useSaving((sent: string) =>
    attempt({ about: 'new', at: 'form' }, async () => {
      onSay('')
      const deadline = draft && deadlineFrom(draft)
      await create({ text: sent, deadline })
      setDraft(null)
      if (deadline) onDeadline()
      // What was typed meanwhile stays.
      setText((now) => (now === sent ? '' : now))
      onSay(t('notebook.added', { name: sent.trim() }))
      // The plus has the focus when it was pressed.
      if (input.current?.form?.contains(document.activeElement)) input.current.focus()
    }),
  )
  const failure = failureAt('form')
  return (
    <Moving>
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          if (state !== 'saving' && text.trim()) void save(text)
        }}
      >
        <div className="flex items-end gap-2">
          <NoteField
            ref={input}
            label={t('notebook.new')}
            placeholder={t('notebook.placeholder')}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <button
            type="submit"
            aria-label={t('notebook.add')}
            className="flex size-14 flex-none cursor-pointer items-center justify-center border-3 border-ink bg-ink text-white focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action"
          >
            <Plus aria-hidden className="size-5" />
          </button>
        </div>
        <DeadlineFields draft={draft} onChange={setDraft} />
      </form>
      {failure && <Alert>{failure}</Alert>}
    </Moving>
  )
}
