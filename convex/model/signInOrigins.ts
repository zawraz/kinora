const LOCAL_ORIGIN = 'http://localhost:5173'

/** Pull request numbers whose previews can sign in. Raise it when they get there. */
const PREVIEW_COUNT = 500

/**
 * The addresses sign-in may return to. Convex Auth compares them exactly, with no wildcards, so the
 * numbered addresses of Netlify's deploy previews are listed one by one, next to the `dev` branch's.
 */
export function signInOrigins(siteUrl: string | undefined, previewSite: string | undefined): string[] {
  const origins = [siteUrl ?? LOCAL_ORIGIN]
  if (previewSite) {
    origins.push(`https://dev--${previewSite}.netlify.app`)
    for (let number = 1; number <= PREVIEW_COUNT; number++) {
      origins.push(`https://deploy-preview-${number}--${previewSite}.netlify.app`)
    }
  }
  return origins
}
