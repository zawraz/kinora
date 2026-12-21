export const pl = {
  appTitle: 'Kinora',
  backend: {
    connecting: 'Łączenie z serwerem…',
    missing: 'Brak serwera: ustaw VITE_CONVEX_URL',
  },
  signIn: {
    title: 'Trening karta po karcie',
    lead: 'Trener układa plan, a Ty odkrywasz kolejne karty.',
    google: 'Kontynuuj z Google',
    errors: {
      cancelled: 'Logowanie zostało anulowane.',
      expired: 'Logowanie trwało zbyt długo. Spróbuj jeszcze raz.',
      failed: 'Nie udało się zalogować. Spróbuj jeszcze raz.',
    },
  },
  chooseRole: {
    title: 'Jak chcesz korzystać z Kinory?',
    coach: { title: 'Prowadzę treningi', text: 'Układam plany i śledzę postępy podopiecznych.' },
    client: { title: 'Trenuję', text: 'Ćwiczę według planu od trenera.' },
    permanent: 'Tego wyboru nie można później zmienić.',
    failed: 'Nie udało się zapisać wyboru. Spróbuj jeszcze raz.',
  },
  roleSwitch: { label: 'Widok administratora', coach: 'Trener', client: 'Podopieczny' },
  home: {
    greeting: 'Cześć, {{name}}!',
    greetingNoName: 'Cześć!',
    coach: 'Tu pojawią się Twoi podopieczni i ich plany.',
    client: 'Tu pojawi się Twój następny trening.',
    signOut: 'Wyloguj się',
  },
  billing: {
    yourPlan: 'Twój abonament',
    plans: { free: 'darmowy, bez limitów' },
  },
}

/** The shape every language has to fill. */
export type Messages = typeof pl
