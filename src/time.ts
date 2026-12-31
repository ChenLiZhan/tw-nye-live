// 所有時間以台灣 12/31 00:00 (UTC+8) 起算的分鐘表示，跟瀏覽器時區無關。
export const DAY0 = Date.UTC(2026, 11, 30, 16)
export const MIDNIGHT = DAY0 + 24 * 3600e3
export const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
export const nowMin = (ms: number) => (ms - DAY0) / 60e3

const localShift = -new Date(DAY0).getTimezoneOffset() - 480
export const hasLocalZone = localShift !== 0
export const fmt = (min: number, local: boolean) => {
  const v = (((min + (local ? localShift : 0)) % 1440) + 1440) % 1440
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(Math.floor(v % 60)).padStart(2, '0')}`
}
