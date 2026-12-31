/** What the app calls its version: the number, and outside production also the commit it was built from. */
export const versionName = (number: string, commit: string | null) => (commit ? `${number} (${commit.slice(0, 7)})` : number)
