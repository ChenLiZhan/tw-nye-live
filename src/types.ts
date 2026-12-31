export type Source = { type: 'yt'; id: string; label: string } | { type: 'fb'; url: string; label: string }
/** [台灣時間 HH:MM（24:xx 為 1/1 凌晨）, 名稱, 1 = 時間為推估] */
export type Act = [string, string, 1?]
export type Show = {
  id: string; city: string; title: string; place: string; start: string; end: string
  sources: Source[]; official?: { label: string; url: string }; lineup?: string; acts: Act[]
}
/** 使用者自己貼的連結，存在瀏覽器裡。showId 為空代表新增一個畫面。 */
export type Added = { key: string; showId?: string; name?: string; source: Source }
