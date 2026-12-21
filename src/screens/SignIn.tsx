import { useTranslation } from 'react-i18next'
import { CardFan } from '../components/CardFan'
import { GoogleButton } from '../components/GoogleButton'
import { SplitScreen } from '../components/SplitScreen'
import { Title } from '../components/Title'

export function SignIn() {
  const { t } = useTranslation()

  return (
    <SplitScreen picture={<CardFan />}>
      <strong className="text-2xl font-extrabold md:text-3xl">{t('appTitle')}</strong>
      <Title>{t('signIn.title')}</Title>
      <p className="text-lg md:text-2xl">{t('signIn.lead')}</p>
      <div className="mt-auto flex flex-col gap-4 md:mt-4">
        <GoogleButton />
      </div>
    </SplitScreen>
  )
}
