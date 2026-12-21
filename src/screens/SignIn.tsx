import { useOauth, useSignInWithGoogle, type OauthFlowError } from '@convex-dev/auth/methods/google/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { Button } from '../components/Button'
import { CardFan } from '../components/CardFan'

type FlowError = OauthFlowError['error']

const ERROR_TEXT = {
  ACCESS_DENIED: 'signIn.errors.cancelled',
  EXPIRED: 'signIn.errors.expired',
  INVALID_FLOW: 'signIn.errors.failed',
  OTHER_ERROR: 'signIn.errors.failed',
} as const satisfies Record<FlowError, string>

export function SignIn() {
  const { t } = useTranslation()
  const { signIn } = useSignInWithGoogle(api.auth)
  // What went wrong before leaving for Google, and what went wrong on the way back.
  const [startError, setStartError] = useState<FlowError | null>(null)
  const { flowError } = useOauth()
  const error = startError ?? flowError?.error

  const start = async () => {
    setStartError(null)
    const result = await signIn()
    if (result.status === 'error') {
      console.error('Google sign-in failed to start:', result.userError.cause)
      setStartError(result.userError.error)
    }
  }

  return (
    <main className="flex min-h-dvh flex-col md:flex-row">
      <section className="flex flex-col justify-center overflow-hidden px-6 pt-10 md:flex-1 md:bg-panel md:p-12">
        <CardFan />
      </section>
      <section className="flex flex-1 flex-col justify-center p-6 md:p-12">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 md:max-w-xl md:flex-none md:gap-7">
          <strong className="text-2xl font-extrabold md:text-3xl">{t('appTitle')}</strong>
          <h1 className="text-4xl leading-tight md:text-5xl lg:text-6xl font-extrabold tracking-tight text-balance">{t('signIn.title')}</h1>
          <p className="text-lg md:text-2xl">{t('signIn.lead')}</p>
          <div className="mt-auto flex flex-col gap-4 md:mt-4">
            {error && (
              <p role="alert" className="rounded-2xl bg-card-warmup p-4 md:text-xl">
                {t(ERROR_TEXT[error])}
              </p>
            )}
            <Button onClick={() => void start()}>{t('signIn.google')}</Button>
          </div>
        </div>
      </section>
    </main>
  )
}
