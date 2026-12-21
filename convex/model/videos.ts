/** Where a video plays. The address is built from its id alone, so nothing else can get into the page. */
export type Video = { site: 'YouTube' | 'TikTok' | 'Instagram'; url: string; embedUrl: string; isUpright: boolean }

const YOUTUBE_ID = /^[\w-]{11}$/

function parse(link: string): URL | null {
  try {
    return new URL(link.trim())
  } catch {
    return null
  }
}

/** The video behind a link as people copy it; null when it isn't one the app can play. */
export function videoOf(link: string): Video | null {
  const url = parse(link)
  if (!url || !['https:', 'http:'].includes(url.protocol)) return null
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  const path = url.pathname.split('/').filter(Boolean)

  if (host === 'youtu.be') return youTube(path[0], false)
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (path[0] === 'watch') return youTube(url.searchParams.get('v'), false)
    if (path[0] === 'shorts') return youTube(path[1], true)
    return path[0] === 'embed' || path[0] === 'live' ? youTube(path[1], false) : null
  }
  if (host === 'tiktok.com') {
    const [user, kind, id] = path
    if (!user || !/^@[\w.-]*$/.test(user) || kind !== 'video' || !id || !/^\d+$/.test(id)) return null
    return {
      site: 'TikTok',
      url: `https://www.tiktok.com/${user}/video/${id}`,
      embedUrl: `https://www.tiktok.com/player/v1/${id}`,
      isUpright: true,
    }
  }
  if (host === 'instagram.com') {
    // The author's name may come first.
    const at = path.findIndex((part) => ['p', 'reel', 'reels', 'tv'].includes(part))
    const id = path[at + 1]
    if (at === -1 || at > 1 || !id || !/^[\w-]+$/.test(id)) return null
    return {
      site: 'Instagram',
      url: `https://www.instagram.com/p/${id}/`,
      embedUrl: `https://www.instagram.com/p/${id}/embed/`,
      isUpright: true,
    }
  }
  return null
}

function youTube(id: string | null | undefined, isUpright: boolean): Video | null {
  if (!id || !YOUTUBE_ID.test(id)) return null
  return {
    site: 'YouTube',
    url: isUpright ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${id}`,
    isUpright,
  }
}

/** Whether a picture can be shown from there. Browsers block others on a page served over https. */
export const isPictureLink = (link: string): boolean => parse(link)?.protocol === 'https:'
