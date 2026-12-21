import { useQuery } from 'convex/react'
import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { Button } from '../../components/Button'
import { Field, INPUT } from '../../components/Field'
import { FILTER_NAMES, FILTERS, searchLibrary, type Filter, type LibraryExercise, type Search } from '../../lib/library'

const PAGE = 30

/** Finds an exercise in the library by name and filters; or lets the coach type their own. */
export function LibraryPicker({
  search,
  onSearch,
  onPick,
  onType,
}: {
  search: Search
  onSearch: (search: Search) => void
  onPick: (exercise: LibraryExercise) => void
  onType: () => void
}) {
  const { t } = useTranslation()
  const library = useQuery(api.library.list)
  const [areFiltersOpen, setFiltersOpen] = useState(false)
  const [shown, setShown] = useState(PAGE)
  const filtersId = useId()
  const chosen = FILTER_NAMES.filter((filter) => search[filter]).length
  const found = library && searchLibrary(library, search)

  const change = (next: Search) => {
    onSearch(next)
    setShown(PAGE)
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end">
        <Field
          label={t('library.search')}
          type="search"
          placeholder="Squat"
          autoComplete="off"
          value={search.text}
          onChange={(event) => change({ ...search, text: event.target.value })}
          className="flex-1"
        />
        <Button look="quiet" onClick={onType}>
          {t('library.typeOwn')}
        </Button>
      </div>
      <div className="flex flex-col gap-4">
        <button
          type="button"
          aria-expanded={areFiltersOpen}
          aria-controls={filtersId}
          onClick={() => setFiltersOpen(!areFiltersOpen)}
          className="flex min-h-11 cursor-pointer items-center gap-2 self-start rounded-xl text-lg font-semibold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action md:hidden"
        >
          {chosen > 0 ? t('library.filtersChosen', { number: chosen }) : t('library.filters')}
          <ChevronDown aria-hidden className={`size-5 ${areFiltersOpen ? 'rotate-180' : ''}`} />
        </button>
        <div
          id={filtersId}
          className={`${areFiltersOpen ? 'grid' : 'hidden'} grid-cols-2 gap-3 md:grid md:grid-cols-3 lg:grid-cols-6`}
        >
          {FILTER_NAMES.map((filter) => (
            <FilterSelect
              key={filter}
              filter={filter}
              value={search[filter] ?? ''}
              onChange={(value) => change({ ...search, [filter]: value || undefined })}
            />
          ))}
        </div>
      </div>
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
              <li key={exercise.id}>
                <button
                  type="button"
                  onClick={(event) => {
                    // The form takes the place of a list that may be scrolled far down.
                    event.currentTarget.closest('dialog')!.scrollTop = 0
                    onPick(exercise)
                  }}
                  className="flex h-full min-h-16 w-full cursor-pointer flex-col justify-center rounded-2xl bg-quiet px-4 py-3 text-left focus-visible:outline-3 focus-visible:outline-action"
                >
                  <strong lang="en" className="text-lg leading-snug wrap-anywhere md:text-xl">
                    {exercise.name}
                  </strong>
                  <span>
                    {[
                      ...exercise.primary.map((part) => t(`bodyParts.${part}`)),
                      t(`library.values.equipment.${exercise.equipment}`),
                    ].join(', ')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {found.length > shown && (
            <Button look="quiet" className="self-center" onClick={() => setShown(shown + PAGE)}>
              {t('library.more')}
            </Button>
          )}
        </>
      )}
    </div>
  )
}

function FilterSelect({ filter, value, onChange }: { filter: Filter; value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation()
  const id = useId()
  // Each filter has its own set of values, which the types can't follow through a loop.
  const nameOf = (each: string) =>
    t((filter === 'muscle' ? `bodyParts.${each}` : `library.values.${filter}.${each}`) as 'bodyParts.abs')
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
            {nameOf(each)}
          </option>
        ))}
      </select>
    </div>
  )
}
