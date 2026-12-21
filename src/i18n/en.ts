import type { Messages } from './pl'

export const en: Messages = {
  appTitle: 'Kinora',
  backend: {
    connecting: 'Connecting to the server…',
    missing: 'No server: set VITE_CONVEX_URL',
  },
  signIn: {
    title: 'Training, card by card',
    lead: 'Your coach writes the plan, you turn over the next card.',
    google: 'Continue with Google',
    errors: {
      cancelled: 'Sign-in was cancelled.',
      expired: 'Sign-in took too long. Try again.',
      failed: 'Sign-in failed. Try again.',
    },
  },
  chooseRole: {
    title: 'How will you use Kinora?',
    coach: { title: 'I coach', text: 'I write plans and follow my clients’ progress.' },
    client: { title: 'I train', text: 'I follow a plan from my coach.' },
    permanent: 'This can’t be changed later.',
    failed: 'Your choice wasn’t saved. Try again.',
  },
  roleSwitch: { label: 'Admin view', coach: 'Coach', client: 'Client' },
  home: {
    greeting: 'Hi, {{name}}!',
    greetingNoName: 'Hi!',
    coach: 'Your clients and their plans will appear here.',
    client: 'Your next workout will appear here.',
    signOut: 'Sign out',
  },
  billing: {
    yourPlan: 'Your subscription',
    plans: { free: 'free, unlimited' },
  },
}
