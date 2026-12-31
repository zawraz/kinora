import { useMutation, useQuery } from 'convex/react'
import { ChevronDown, Pencil, Plus, Star } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { Field } from '../../components/Field'
import {
  FILTER_NAMES,
  FILTERS,
  searchLibrary,
  withOwn,
  type Filter,
  type LibraryExercise,
  type Search,
} from '../../lib/library'
import { useIsNarrow } from '../../lib/useIsPhone'
import { useSaving } from '../../lib/useSaving'
import { useTraitNames } from './useTraitNames'
import { INPUT } from '../../components/classes'
import { Moving } from '../../components/Moving'

const PAGE = 30
/** A button reached with the keyboard is scrolled clear of the part that stays at the bottom. */
const ABOVE_FOOTER = 'scroll-mb-44 md:scroll-mb-28'
const ICON_BUTTON = `${ABOVE_FOOTER} flex w-12 flex-none cursor-pointer items-center justify-center rounded-2xl focus-visible:outline-3 focus-visible:outline-action`

/** Not `disabled`, which would take the keyboard focus away from the exercise just picked. */
const OFF = 'aria-disabled:cursor-default aria-disabled:opacity-60'

/**
 * Finds an exercise by name and filters, in the library and among the coach's own, and marks
 * favorites. The way to create an own one stays at the bottom, however long the list is.
 */
export function LibraryPicker({
  search,
  onSearch,
  onPick,
  pending,
  hasFailed,
  onOwn,
}: {
  search: Search
  onSearch: (search: Search) => void
  onPick: (exercise: LibraryExercise) => void
  /** The picked exercise while it is being added; nothing else can be picked or changed then. */
  pending: LibraryExercise | null
  /** Whether what was to happen with the picked exercise failed. */
  hasFailed: boolean
  /** To change one of the coach's own exercises, or to create one. */
  onOwn: (id?: Id<'ownExercises'>) => void
}) {
  const { t } = useTranslation()
  const library = useQuery(api.library.list)
  const own = useQuery(api.ownExercises.list)
  const favoriteIds = useQuery(api.favorites.list)
  const setFavorite = useMutation(api.favorites.set)
  const { save: mark, state: marking } = useSaving(setFavorite)
  const [areFiltersOpen, setFiltersOpen] = useState(false)
  const [shown, setShown] = useState(PAGE)
  const filtersId = useId()
  // Only a phone folds them.
  const folds = useIsNarrow()
  const chosen = FILTER_NAMES.filter((filter) => search[filter]).length + (search.onlyFavorites ? 1 : 0)
  const all = useMemo(() => library && own && withOwn(library, own), [library, own])
  const favorites = useMemo(() => favoriteIds && new Set<string>(favoriteIds), [favoriteIds])
  const found = all && favorites && searchLibrary(all, search, favorites)

  const change = (next: Search) => {
    onSearch(next)
    setShown(PAGE)
  }

  return (
    <div className="flex flex-col gap-6">
      <Field
        label={t('library.search')}
        type="search"
        placeholder="Squat"
        autoComplete="off"
        value={search.text}
        onChange={(event) => change({ ...search, text: event.target.value })}
      />
      <Moving className="flex flex-col gap-4">
        <button
          type="button"
          aria-expanded={areFiltersOpen}
          aria-controls={filtersId}
          onClick={() => setFiltersOpen(!areFiltersOpen)}
          className="flex min-h-11 cursor-pointer items-center gap-2 self-start rounded-xl text-lg font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action md:hidden"
        >
          {chosen > 0 ? t('library.filtersChosen', { number: chosen }) : t('library.filters')}
          <ChevronDown aria-hidden className={`size-5 motion-safe:transition-transform motion-safe:duration-(--time-close) motion-safe:ease-fade ${areFiltersOpen ? 'rotate-180' : ''}`} />
        </button>
        {(areFiltersOpen || !folds) && (
          <div id={filtersId} className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            {FILTER_NAMES.map((filter) => (
              <FilterSelect
                key={filter}
                filter={filter}
                value={search[filter] ?? ''}
                onChange={(value) => change({ ...search, [filter]: value || undefined })}
              />
            ))}
            <label className="col-span-full flex min-h-11 cursor-pointer items-center gap-3 justify-self-start text-lg font-semibold">
              <input
                type="checkbox"
                checked={search.onlyFavorites ?? false}
                onChange={(event) => change({ ...search, onlyFavorites: event.target.checked || undefined })}
                className="size-6 cursor-pointer accent-action focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
              />
              {t('library.favorites')}
            </label>
          </div>
        )}
      </Moving>
      {!found ? (
        <p role="status" className="text-lg md:text-xl">
          {t('library.loading')}
        </p>
      ) : (
        <>
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-6">
            <p role="status" className="text-lg font-semibold md:text-xl">
              {found.length > 0 ? t('library.found', { number: found.length }) : t('library.nothing')}
            </p>
            {chosen > 0 && (
              <button
                type="button"
                onClick={() => change({ text: search.text })}
                className="min-h-11 cursor-pointer rounded-xl font-semibold underline underline-offset-4 focus-visible:outline-3 focus-visible:outline-action md:text-lg"
              >
                {t('library.clear')}
              </button>
            )}
          </div>
          <ul className="grid gap-2 md:grid-cols-2 md:gap-3">
            {found.slice(0, shown).map((exercise) => (
              <Row
                key={exercise.id}
                exercise={exercise}
                isFavorite={favorites.has(exercise.id)}
                isPending={exercise.id === pending?.id}
                isOff={!!pending}
                onPick={() => onPick(exercise)}
                onMark={(isFavorite) => void mark({ exerciseId: exercise.id, isFavorite })}
                onOwn={onOwn}
              />
            ))}
          </ul>
          {found.length > shown && (
            <Button look="quiet" className={`self-center ${ABOVE_FOOTER}`} onClick={() => setShown(shown + PAGE)}>
              {t('library.more')}
            </Button>
          )}
        </>
      )}
      <Moving className="sticky bottom-0 z-10 -mx-6 -mb-6 flex flex-col gap-3 border-t-3 border-ink bg-panel px-6 py-4 md:-mx-10 md:-mb-10 md:px-10">
        {/* Here it is seen from any place in the list. */}
        {(hasFailed || marking === 'failed') && <Alert>{t('client.failed')}</Alert>}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <p className="text-lg leading-snug">
            {pending ? (
              <strong className="wrap-anywhere">{t('client.adding', { name: pending.name })}</strong>
            ) : (
              <>
                <strong>{t('own.notFound')}</strong> {t('own.notFoundText')}
              </>
            )}
          </p>
          <Button
            look="quiet"
            aria-disabled={!!pending}
            className={`flex-auto px-3! md:flex-none md:px-6! ${OFF}`}
            onClick={() => !pending && onOwn()}
          >
            <span className="flex items-center justify-center gap-2">
              <Plus aria-hidden className="size-5 flex-none" />
              {t('own.add')}
            </span>
          </Button>
        </div>
      </Moving>
    </div>
  )
}

function Row({
  exercise,
  isFavorite,
  isPending,
  isOff,
  onPick,
  onMark,
  onOwn,
}: {
  exercise: LibraryExercise
  isFavorite: boolean
  /** Whether this one is being added. */
  isPending: boolean
  /** Whether nothing can be picked or changed now. */
  isOff: boolean
  onPick: () => void
  onMark: (isFavorite: boolean) => void
  onOwn: (id: Id<'ownExercises'>) => void
}) {
  const { t } = useTranslation()
  const { name, primary, equipment } = exercise
  const isOwn = 'isOwn' in exercise
  return (
    <li className={`flex min-h-16 rounded-2xl ${isPending ? 'bg-signal' : 'bg-quiet'}`}>
      <button
        type="button"
        aria-disabled={isOff}
        onClick={() => !isOff && onPick()}
        className={`${ABOVE_FOOTER} ${isPending ? 'aria-disabled:cursor-default' : OFF} flex min-w-0 flex-1 cursor-pointer flex-col justify-center rounded-2xl py-3 pl-4 text-left focus-visible:outline-3 focus-visible:outline-action`}
      >
        <strong lang={isOwn ? undefined : 'en'} className="text-lg leading-snug wrap-anywhere md:text-xl">
          {name}
        </strong>
        <span>
          {[
            ...(isOwn ? [t('own.mark')] : []),
            ...primary.map((part) => t(`bodyParts.${part}`)),
            t(`library.values.equipment.${equipment}`),
          ].join(', ')}
        </span>
      </button>
      {isOwn && (
        <button
          type="button"
          aria-label={t('library.changeOwn', { name })}
          aria-disabled={isOff}
          onClick={() => !isOff && onOwn(exercise.id)}
          className={`${ICON_BUTTON} ${OFF}`}
        >
          <Pencil aria-hidden className="size-5" />
        </button>
      )}
      <button
        type="button"
        aria-label={t('library.favorite', { name })}
        aria-pressed={isFavorite}
        onClick={() => onMark(!isFavorite)}
        className={ICON_BUTTON}
      >
        <Star aria-hidden className={`size-6 ${isFavorite ? 'fill-action text-action' : ''}`} />
      </button>
    </li>
  )
}

function FilterSelect({ filter, value, onChange }: { filter: Filter; value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation()
  const nameOf = useTraitNames()
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {t(`library.filterNames.${filter}`)}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`${INPUT} cursor-pointer ${value ? 'font-semibold' : ''}`}
      >
        <option value="">{t('library.any')}</option>
        {FILTERS[filter].map((each) => (
          <option key={each} value={each}>
            {nameOf(filter, each)}
          </option>
        ))}
      </select>
    </div>
  )
}
