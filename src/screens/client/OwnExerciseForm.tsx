import { useMutation, useQuery } from 'convex/react'
import { X } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { BODY_PARTS, type BodyPart } from '../../../convex/model/bodyParts'
import {
  MAX_IMAGES,
  MAX_LINK,
  MAX_STEP,
  MAX_STEPS,
  MAX_VIDEOS,
  type OwnFields,
} from '../../../convex/model/ownExercises'
import { MAX_NAME } from '../../../convex/model/trainings'
import { isPictureLink, videoOf } from '../../../convex/model/videos'
import { BodyMap } from '../../components/BodyMap'
import { Button } from '../../components/Button'
import { Field } from '../../components/Field'
import { Moving } from '../../components/Moving'
import { RemoveInSheet } from '../../components/RemoveInSheet'
import { SaveButtons } from '../../components/SaveButtons'
import { itemsOf } from '../../lib/itemsOf'
import { FILTER_NAMES, FILTERS, type LibraryExercise } from '../../lib/library'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { useTraitNames } from './useTraitNames'
import { INPUT } from '../../components/classes'
import { useSheetTop } from '../../lib/useSheetTop'

type Props = {
  /** Not once the form is gone, such as after "Cancel" while it was saving. */
  onSaved: (exercise: LibraryExercise) => void
  onCancel: () => void
  onRemoved: () => void
}

/** Adds an exercise to the coach's own ones, or changes or deletes the given one, for every plan. */
export function OwnExerciseForm({ id, ...props }: Props & { id?: Id<'ownExercises'> }) {
  return id ? <Existing id={id} {...props} /> : <Form {...props} />
}

function Existing({ id, ...props }: Props & { id: Id<'ownExercises'> }) {
  const { t } = useTranslation()
  const own = useQuery(api.ownExercises.get, { id })
  if (own) return <Form own={{ id, fields: own }} {...props} />
  return (
    <p role="status" className="text-lg md:text-xl">
      {t(own === null ? 'client.missing.deleted' : 'own.loading')}
    </p>
  )
}

/** Everything but the muscles, which have the body map. */
const TRAITS = FILTER_NAMES.filter((name) => name !== 'muscle')
const ROLES = ['primary', 'secondary'] as const

function Form({
  own,
  onSaved,
  onCancel,
  onRemoved,
}: Props & { own?: { id: Id<'ownExercises'>; fields: OwnFields } }) {
  const { t } = useTranslation()
  const nameOf = useTraitNames()
  const form = useSheetTop<HTMLFormElement>()
  const start = own?.fields
  const [name, setName] = useState(start?.name ?? '')
  const [primary, setPrimary] = useState(start?.primary ?? [])
  const [secondary, setSecondary] = useState(start?.secondary ?? [])
  const [role, setRole] = useState<(typeof ROLES)[number]>('primary')
  const [traits, setTraits] = useState<Partial<Pick<OwnFields, (typeof TRAITS)[number]>>>(
    start ? Object.fromEntries(TRAITS.map((trait) => [trait, start[trait]])) : {},
  )
  const [instructions, setInstructions] = useState(start?.instructions ?? [''])
  const [images, setImages] = useState(start?.images ?? [])
  const [videos, setVideos] = useState(start?.videos ?? [])
  const create = useMutation(api.ownExercises.create)
  const update = useMutation(api.ownExercises.update)
  const remove = useMutation(api.ownExercises.remove)

  const goOn = useWhileHere(onSaved)
  const leave = useWhileHere(onRemoved)
  const { save, state } = useSaving(async () => {
    // The form can't be sent before every trait is chosen.
    const fields = { ...traits, name, primary, secondary, instructions, images, videos } as OwnFields
    if (own) await update({ id: own.id, fields })
    const id = own ? own.id : await create({ fields })
    goOn({ ...fields, name: name.trim(), id, isOwn: true })
  })

  const toggle = (part: BodyPart) => {
    const without = (parts: BodyPart[]) => parts.filter((each) => each !== part)
    const wasOn = (role === 'primary' ? primary : secondary).includes(part)
    const withPart = (parts: BodyPart[]) => [...without(parts), part]
    setPrimary(role === 'primary' && !wasOn ? withPart : without)
    setSecondary(role === 'secondary' && !wasOn ? withPart : without)
  }

  return (
    <>
      <Moving
        as="form"
        ref={form}
        className="flex flex-col gap-6 md:gap-8"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <div inert={state === 'saving'} className="flex min-w-0 flex-col gap-6 md:gap-8">
          <Field
            label={t('client.exerciseName')}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            pattern=".*\S.*"
            maxLength={MAX_NAME}
            autoFocus={!own}
          />
          <fieldset className="min-w-0">
            <legend className="pb-3 font-semibold md:text-xl">{t('own.muscles')}</legend>
            <div className="flex flex-col items-center gap-6 md:flex-row">
              <BodyMap
                fillOf={(part) =>
                  primary.includes(part) ? 'fill-action' : secondary.includes(part) ? 'fill-map-1' : 'fill-white'
                }
                onToggle={toggle}
                className="h-64 md:h-80"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-4">
                <div role="group" aria-label={t('own.muscles')} className="flex flex-wrap gap-1 self-start rounded-2xl bg-quiet p-1">
                  {ROLES.map((each) => (
                    <button
                      key={each}
                      type="button"
                      aria-pressed={role === each}
                      onClick={() => setRole(each)}
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl px-3 sm:px-4 font-semibold focus-visible:outline-3 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white md:text-lg"
                    >
                      <span
                        aria-hidden
                        className={`size-3.5 rounded-full ring-2 ring-white ${each === 'primary' ? 'bg-action' : 'bg-map-1'}`}
                      />
                      {t(`own.${each}`)}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {BODY_PARTS.map((part) => {
                    const chosen = ROLES.find((each) => (each === 'primary' ? primary : secondary).includes(part))
                    return (
                      <button
                        key={part}
                        type="button"
                        aria-pressed={!!chosen}
                        aria-label={
                          chosen ? `${t(`bodyParts.${part}`)}, ${t(`own.${chosen}`).toLowerCase()}` : undefined
                        }
                        onClick={() => toggle(part)}
                        className={`min-h-11 cursor-pointer rounded-xl px-4 font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action ${chosen === 'primary' ? 'bg-action text-white' : chosen ? 'bg-map-1' : 'bg-quiet'}`}
                      >
                        {t(`bodyParts.${part}`)}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
            {TRAITS.map((trait) => (
              <label key={trait} className="flex min-w-0 flex-col gap-1 font-semibold">
                {t(`library.filterNames.${trait}`)}
                <select
                  required
                  value={traits[trait] ?? ''}
                  onChange={(event) => setTraits({ ...traits, [trait]: event.target.value })}
                  className={`${INPUT} cursor-pointer font-normal`}
                >
                  <option value="" disabled>
                    {t('own.choose')}
                  </option>
                  {FILTERS[trait].map((value) => (
                    <option key={value} value={value}>
                      {nameOf(trait, value)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <List
            kind="Step"
            label={t('own.steps')}
            items={instructions}
            onChange={setInstructions}
            max={MAX_STEPS}
            maxLength={MAX_STEP}
          />
          <List
            kind="Image"
            label={t('own.images')}
            items={images}
            onChange={setImages}
            max={MAX_IMAGES}
            maxLength={MAX_LINK}
            problemWith={(link) => (isPictureLink(link) ? '' : t('own.imageHint'))}
            preview={(link) => <Preview key={link} link={link} />}
          />
          <List
            kind="Video"
            label={t('own.videos')}
            items={videos}
            onChange={setVideos}
            max={MAX_VIDEOS}
            maxLength={MAX_LINK}
            problemWith={(link) => (videoOf(link) ? '' : t('own.videoHint'))}
          />
        </div>
        <SaveButtons state={state} onBack={onCancel} />
      </Moving>
      {own && (
        <RemoveInSheet
          label={t('own.remove')}
          warning={t('own.removeWarning')}
          onRemove={async () => {
            await remove({ id: own.id })
            leave()
          }}
        />
      )}
    </>
  )
}

let lastRow = 0

/** Steps or links, each in its own box. Empty ones are left out when saving. */
function List({
  kind,
  label,
  items,
  onChange,
  max,
  maxLength,
  problemWith = () => '',
  preview,
}: {
  kind: 'Step' | 'Image' | 'Video'
  label: string
  items: string[]
  onChange: (items: string[]) => void
  max: number
  maxLength: number
  /** What is wrong with a link; empty when nothing is. */
  problemWith?: (link: string) => string
  preview?: (link: string) => ReactNode
}) {
  const { t } = useTranslation()
  const id = useId()
  // So that the one that is taken out is the one that leaves.
  const [keys, setKeys] = useState(() => items.map(() => ++lastRow))
  const rows = useRef<HTMLDivElement>(null)
  /** The place of the one that was taken out: the focus goes to the button of the next one, which is there now. */
  const takenOut = useRef<number | null>(null)
  useLayoutEffect(() => {
    if (takenOut.current === null) return
    itemsOf(rows.current)[takenOut.current]?.querySelector('button')?.focus()
    takenOut.current = null
  }, [keys])
  const takeOut = (index: number) => {
    takenOut.current = index
    setKeys(keys.toSpliced(index, 1))
    onChange(items.toSpliced(index, 1))
  }
  const add = () => {
    setKeys([...keys, ++lastRow])
    onChange([...items, ''])
  }
  const nameOf = { Step: 'own.step', Image: 'own.image', Video: 'own.video' } as const
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="pb-3 font-semibold md:text-xl">{label}</legend>
      <Moving ref={rows} className="flex flex-col gap-3 empty:hidden">
        {items.map((item, index) => {
          const problem = item.trim() ? problemWith(item) : ''
          const props = {
            'aria-label': t(nameOf[kind], { number: index + 1 }),
            'aria-describedby': problem ? `${id}-${index}` : undefined,
            'aria-invalid': !!problem,
            value: item,
            maxLength,
            onChange: (event: { target: { value: string } }) => onChange(items.with(index, event.target.value)),
          }
          return (
            <Moving key={keys[index]} className="flex flex-col gap-2">
              <div className="flex items-start gap-2">
                {kind === 'Step' ? (
                  <textarea rows={2} {...props} className={`${INPUT} field-sizing-content py-3`} />
                ) : (
                  <input
                    type="url"
                    placeholder="https://"
                    // The browser keeps the form from being sent, and says why.
                    ref={(input) => input?.setCustomValidity(problem)}
                    {...props}
                    className={INPUT}
                  />
                )}
                <button
                  type="button"
                  aria-label={t(`own.remove${kind}`, { number: index + 1 })}
                  onClick={() => takeOut(index)}
                  className="flex size-14 flex-none cursor-pointer items-center justify-center rounded-2xl bg-quiet focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
                >
                  <X aria-hidden className="size-5" />
                </button>
              </div>
              {problem && <p key="problem" id={`${id}-${index}`}>{problem}</p>}
              {!problem && item.trim() && preview?.(item.trim())}
            </Moving>
          )
        })}
      </Moving>
      {items.length < max && (
        <Button look="quiet" className="self-start" onClick={add}>
          {t(`own.add${kind}`)}
        </Button>
      )}
    </fieldset>
  )
}

/** The picture behind a link, or that there is none. */
function Preview({ link }: { link: string }) {
  const { t } = useTranslation()
  const [isBroken, setIsBroken] = useState(false)
  if (isBroken) return <p>{t('own.imageBroken')}</p>
  return (
    <img
      src={link}
      alt=""
      onError={() => setIsBroken(true)}
      className="aspect-3/2 w-40 rounded-2xl bg-quiet object-contain"
    />
  )
}
