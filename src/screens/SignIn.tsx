import { useTranslation } from 'react-i18next'
import { CardFan } from '../components/CardFan'
import { GoogleButton } from '../components/GoogleButton'
import { Refusal } from '../components/Refusal'
import { SplitScreen } from '../components/SplitScreen'
import { Title } from '../components/Title'
import { useIsAccountDeleted } from '../lib/accountDeleted'

export function SignIn() {
  const { t } = useTranslation()
  const isAccountDeleted = useIsAccountDeleted()

  return (
    <SplitScreen picture={<CardFan />}>
      <Title>{t('signIn.title')}</Title>
      <p className="text-lg md:text-2xl">{t('signIn.lead')}</p>
      {isAccountDeleted && <Refusal>{t('account.deleted')}</Refusal>}
      <div className="mt-auto flex flex-col gap-4 md:mt-4">
        <GoogleButton />
      </div>
    </SplitScreen>
  )
}
