import { useOauth, useSignInWithGoogle, type OauthFlowError } from '@convex-dev/auth/methods/google/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { Alert } from './Alert'
import { Button } from './Button'
import { Moving } from './Moving'

type FlowError = OauthFlowError['error']

const ERROR_TEXT = {
  ACCESS_DENIED: 'signIn.errors.cancelled',
  EXPIRED: 'signIn.errors.expired',
  INVALID_FLOW: 'signIn.errors.failed',
  OTHER_ERROR: 'signIn.errors.failed',
} as const satisfies Record<FlowError, string>

/** Signs in with Google, which then returns to the screen the button is on. */
export function GoogleButton() {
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
    <Moving className="flex flex-col gap-4">
      {error && <Alert>{t(ERROR_TEXT[error])}</Alert>}
      <Button onClick={() => void start()}>{t('signIn.google')}</Button>
    </Moving>
  )
}
