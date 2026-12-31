import type { Source } from './types'

export function parseLink(raw: string): Source | null {
  let u: URL
  try { u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`) } catch { return null }
  const host = u.hostname.toLowerCase().replace(/^(www|m|web)\./, '')
  if (host === 'youtu.be' || host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const p = u.pathname.split('/').filter(Boolean)
    const id = host === 'youtu.be' ? p[0] : u.searchParams.get('v') ?? (['live', 'embed', 'shorts'].includes(p[0]) ? p[1] : undefined)
    return id && /^[\w-]{11}$/.test(id) ? { type: 'yt', id, label: 'YouTube' } : null
  }
  if (host === 'facebook.com' && u.pathname.length > 1) {
    const v = u.searchParams.get('v')
    return { type: 'fb', url: `https://www.facebook.com${u.pathname}${v ? `?v=${encodeURIComponent(v)}` : ''}`, label: 'Facebook' }
  }
  return null
}
export const sourceUrl = (s: Source) => (s.type === 'yt' ? `https://www.youtube.com/watch?v=${s.id}` : s.url)
export const sourceKey = (s: Source) => (s.type === 'yt' ? s.id : s.url)
