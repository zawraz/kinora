/** What the server answers to the headers of Progress and Contact: a coach and a client with nothing waiting. By the query's name. */
export const HEADER: Record<string, unknown> = {
  'coachings:coach': { name: 'Anna Kowal' },
  'coachings:clients': [{ id: 'u2', name: 'Marek Lis' }],
  'comments:freshCount': 0,
  'reports:mine': undefined,
  'reports:newest': null,
}
