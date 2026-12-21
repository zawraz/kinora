import { useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { videoOf } from '../../../convex/model/videos'
import type { ExerciseStart } from '../../lib/library'

/** How to do an exercise: videos, pictures and steps. Shows nothing when there are none. */
export function Guide({ libraryId, ownId }: Pick<ExerciseStart, 'libraryId' | 'ownId'>) {
  if (ownId) return <OwnGuide id={ownId} />
  return libraryId ? <LibraryGuide id={libraryId} /> : null
}

function OwnGuide({ id }: { id: Id<'ownExercises'> }) {
  const guide = useQuery(api.ownExercises.get, { id })
  return guide ? <GuideSection {...guide} /> : null
}

function LibraryGuide({ id }: { id: Id<'library'> }) {
  const guide = useQuery(api.library.guide, { id })
  return guide ? <GuideSection {...guide} videos={[]} language="en" /> : null
}

function GuideSection({
  instructions,
  images: links,
  videos,
  language,
}: Pick<NonNullable<FunctionReturnType<typeof api.ownExercises.get>>, 'instructions' | 'images' | 'videos'> & {
  /** Of the steps, when it is known. */
  language?: string
}) {
  const { t } = useTranslation()
  const [broken, setBroken] = useState<string[]>([])
  const images = links.filter((image) => !broken.includes(image))
  const players = videos.flatMap((link) => videoOf(link) ?? [])
  if (images.length === 0 && instructions.length === 0 && players.length === 0) return null

  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-xl font-bold md:text-2xl">{t('library.howTo')}</h3>
      {players.length > 0 && (
        <div className="flex flex-wrap items-start gap-3">
          {players.map(({ site, embedUrl, isUpright }, index) => (
            <iframe
              key={embedUrl}
              src={embedUrl}
              title={t('library.video', { site, number: index + 1 })}
              loading="lazy"
              allow="encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              // YouTube refuses to play without knowing the site it is on.
              referrerPolicy="strict-origin-when-cross-origin"
              className={`w-full rounded-2xl bg-quiet ${isUpright ? 'aspect-9/16 max-w-80' : 'aspect-video max-w-2xl'}`}
            />
          ))}
        </div>
      )}
      <div className="flex flex-col gap-6 md:flex-row md:gap-10">
        {images.length > 0 && (
          <div className="grid flex-1 grid-cols-2 gap-2 self-start">
            {images.map((image, index) => (
              <img
                key={image}
                src={image}
                alt={t('library.picture', { number: index + 1 })}
                onError={() => setBroken((before) => [...before, image])}
                className="aspect-3/2 w-full rounded-2xl bg-quiet object-contain"
              />
            ))}
          </div>
        )}
        {instructions.length > 0 && (
          <ol
            lang={language}
            className="flex max-w-prose flex-1 list-decimal flex-col gap-2 pl-6 text-lg wrap-anywhere marker:font-bold"
          >
            {instructions.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}
