import { useEffect, useRef } from 'react'
import { install } from './fakeYT'
import { canSetLevel, type Volume } from './volume'

type YTPlayer = {
  playVideo(): void; pauseVideo(): void; mute(): void; unMute(): void; setVolume(v: number): void
  getVolume(): number; isMuted(): boolean
  getDuration(): number; seekTo(s: number, ahead: boolean): void; loadVideoById(id: string): void; destroy(): void
  getVideoData?(): { title?: string }
}
declare global { interface Window { YT?: { Player: new (el: HTMLElement, o: unknown) => YTPlayer }; onYouTubeIframeAPIReady?: () => void } }

let api: Promise<void> | null = null
const FAKE = new URLSearchParams(location.search).has('fake')
const loadApi = () => (api ??= FAKE ? Promise.resolve().then(install) : new Promise((resolve) => {
  window.onYouTubeIframeAPIReady = () => resolve()
  const s = document.createElement('script')
  s.src = 'https://www.youtube.com/iframe_api'
  document.head.append(s)
}))

export type PlayerEvent = { kind: 'state'; state: number; title?: string } | { kind: 'error'; code: number }

/** 開播前就掛上的播放器不一定會自己接上直播，所以沒在播時每 30 秒重新載入一次。 */
export function YouTube({ id, visible, audible, volume, onVolume, onEvent }: { id: string; visible: boolean; audible: boolean; volume: Volume; onVolume: (v: Volume) => void; onEvent: (e: PlayerEvent) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const player = useRef<YTPlayer | null>(null)
  const ready = useRef(false)
  const state = useRef(-1)
  const pausedByUs = useRef(false)
  const live = useRef({ visible, audible, volume, onVolume, onEvent })
  live.current = { visible, audible, volume, onVolume, onEvent }
  const appliedAt = useRef(0)

  const applyAudio = () => {
    const p = player.current
    if (!p || !ready.current) return
    appliedAt.current = Date.now()
    const { level, muted } = live.current.volume
    if (!live.current.audible) return p.mute()
    p.setVolume(level)
    if (muted) p.mute()
    else p.unMute()
  }

  useEffect(() => {
    let dead = false
    ready.current = false
    state.current = -1
    pausedByUs.current = false
    const mount = document.createElement('div')
    box.current!.replaceChildren(mount)
    loadApi().then(() => {
      if (dead) return
      player.current = new window.YT!.Player(mount, {
        width: '100%', height: '100%', videoId: id,
        playerVars: { autoplay: 1, mute: 1, playsinline: 1, rel: 0, hl: 'zh-TW', origin: location.origin },
        events: {
          onReady: () => {
            if (dead) return
            ready.current = true
            applyAudio()
            if (live.current.visible) player.current!.playVideo()
            else { pausedByUs.current = true; player.current!.pauseVideo() }
          },
          onStateChange: (e: { data: number }) => {
            if (dead) return
            state.current = e.data
            if (e.data === 1) applyAudio()
            live.current.onEvent({ kind: 'state', state: e.data, title: player.current?.getVideoData?.()?.title })
          },
          onError: (e: { data: number }) => { if (!dead) live.current.onEvent({ kind: 'error', code: e.data }) },
        },
      })
    })
    const retry = setInterval(() => {
      if (ready.current && live.current.visible && (state.current === -1 || state.current === 5)) player.current!.loadVideoById(id)
    }, 30e3)
    return () => { dead = true; clearInterval(retry); try { player.current?.destroy() } catch { /* already gone */ } player.current = null }
  }, [id])

  useEffect(applyAudio, [audible, volume.level, volume.muted])

  // YouTube 沒有音量改變的事件，所以放大時定期讀一次，跟上在播放器裡做的調整。
  useEffect(() => {
    if (!audible) return
    const t = setInterval(() => {
      const p = player.current
      if (!p || !ready.current || state.current < 1 || state.current > 3 || Date.now() - appliedAt.current < 1500) return
      const old = live.current.volume
      const level = canSetLevel ? Math.round(p.getVolume()) : old.level
      const muted = p.isMuted()
      if (Number.isFinite(level) && (level !== old.level || muted !== old.muted)) live.current.onVolume({ level, muted })
    }, 500)
    return () => clearInterval(t)
  }, [audible])

  // 捲出畫面就暫停，回來時跳回直播最前端。
  useEffect(() => {
    const p = player.current
    if (!p || !ready.current) return
    if (!visible) { pausedByUs.current = true; p.pauseVideo() }
    else if (pausedByUs.current) { pausedByUs.current = false; const d = p.getDuration(); if (d > 0) p.seekTo(d, true); p.playVideo() }
  }, [visible])

  return <div className="embed" ref={box} />
}
