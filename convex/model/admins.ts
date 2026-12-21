/**
 * Whether someone signing in is an admin: their address is on the comma-separated list and Google
 * says it is really theirs.
 */
export function isAdminProfile(
  profile: { email?: string; emailVerified: boolean },
  adminEmails: string | undefined,
): boolean {
  if (!profile.email || !profile.emailVerified) return false
  const admins = (adminEmails ?? '').split(',').map((email) => email.trim().toLowerCase())
  return admins.includes(profile.email.toLowerCase())
}
