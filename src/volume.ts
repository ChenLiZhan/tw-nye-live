export type Volume = { level: number; muted: boolean }

/** iPhone 和 iPad 不讓網頁調音量，只能用機身按鍵，所以那邊只留靜音。 */
export const canSetLevel = !(/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

export function loadVolume(): Volume {
  try {
    const n = Number(localStorage.getItem('volume') ?? 100)
    return { level: n > 0 && n <= 100 ? Math.round(n) : 100, muted: false }
  } catch { return { level: 100, muted: false } }
}
export function saveVolume({ level }: Volume) {
  try { if (level > 0) localStorage.setItem('volume', String(level)) } catch { /* 無痕模式等情況存不了，這次照常使用 */ }
}
