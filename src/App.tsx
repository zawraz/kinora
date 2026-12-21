import { useQuery } from 'convex/react'
import { Dumbbell } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { api } from '../convex/_generated/api'

function BackendStatus() {
  const { t } = useTranslation()
  const status = useQuery(api.status.get)
  return <p role="status">{t(status === 'ok' ? 'backend.connected' : 'backend.connecting')}</p>
}

export default function App({ online }: { online: boolean }) {
  const { t } = useTranslation()
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-gray-900 p-6 text-gray-100">
      <Dumbbell aria-hidden className="size-12 text-emerald-400" />
      <h1 className="text-3xl font-semibold">{t('appTitle')}</h1>
      <p className="text-gray-400">{t('tagline')}</p>
      {online ? <BackendStatus /> : <p role="status">{t('backend.missing')}</p>}
    </main>
  )
}
