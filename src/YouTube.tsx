import { useEffect, useRef } from 'react'
import { install } from './fakeYT'
import { canSetLevel, type Volume } from './volume'

type YTPlayer = {
  playVideo(): void; pauseVideo(): void; mute(): void; unMute(): void; setVolume(v: number): void
  getVolume(): number; isMuted(): boolean
  getCurrentTime(): number; getPlayerState(): number; loadVideoById(id: string): void; destroy(): void
  getVideoData?(): { title?: string; isLive?: boolean }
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

export type PlayerEvent = { kind: 'state'; state: number; title?: string } | { kind: 'error'; code: number } | { kind: 'stuck'; stuck: boolean } | { kind: 'remount' } | { kind: 'blocked' } | { kind: 'paused'; paused: boolean }
type Props = { id: string; visible: boolean; audible: boolean; playRun: number; volume: Volume; onVolume: (v: Volume) => void; onEvent: (e: PlayerEvent) => void }

const OFFSCREEN_MS = 1500 // 換版面時會短暫「看不到」，撐過這段時間才真的暫停
const STALE_MS = 20e3 // 暫停超過這麼久，就重新載入回到直播最前端
const LAG_MS = 3e3 // 放大時暫停過這麼久，繼續播放就跳回直播最前端（沒有控制列，使用者自己拖不回去）
const LOAD_MS = 45e3 // 剛載入時可能在播廣告，給足時間，不然每次重載又會從廣告開始

export function YouTube({ id, visible, audible, playRun, volume, onVolume, onEvent }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const live = useRef({ visible, audible, playRun, volume, onVolume, onEvent })
  live.current = { visible, audible, playRun, volume, onVolume, onEvent }
  const ctl = useRef<ReturnType<typeof control> | null>(null)

  useEffect(() => {
    const c = control(box.current!, id, live)
    ctl.current = c
    return () => { c.destroy(); ctl.current = null }
  }, [id])
  useEffect(() => ctl.current?.audio(), [audible, volume.level, volume.muted])
  // 放大和縮回都是使用者剛點過的時候，趁這時候確定有在播。
  useEffect(() => ctl.current?.resume(), [audible, playRun])
  useEffect(() => ctl.current?.visibility(), [visible, audible])

  return <div className="embed" ref={box} />
}

function control(box: HTMLDivElement, id: string, live: { current: Omit<Props, 'id'> }) {
  let p: YTPlayer | null = null
  let dead = false, ready = false, stuck = false, userPaused = false
  let state = -1
  let played = false // 這次載入之後有沒有真的播出來過
  let since = Date.now() // 從什麼時候開始沒在播
  let step = 0
  let pausedAt = 0 // 我們因為捲出畫面而暫停的時間
  let stoppedAt = 0, behind = 0 // 使用者按的暫停：從何時開始、總共落後直播多少
  let unmutedAt = 0, audioAt = 0
  let clock = -1, clockAt = Date.now()
  let hideTimer = 0

  // 播放器還沒準備好或已經移除時，呼叫它會丟例外，不能讓整頁跟著壞掉。
  const call = <T,>(f: (p: YTPlayer) => T): T | undefined => { try { return p && ready && !dead ? f(p) : undefined } catch { return undefined } }
  const emit = (e: PlayerEvent) => { if (!dead) live.current.onEvent(e) }
  const setStuck = (v: boolean) => { if (v !== stuck) { stuck = v; emit({ kind: 'stuck', stuck: v }) } }
  const setPaused = (v: boolean) => { if (v !== userPaused) { userPaused = v; emit({ kind: 'paused', paused: v }) } }
  const isLive = () => call((x) => x.getVideoData?.().isLive) !== false
  const lagging = () => (stoppedAt ? behind + Date.now() - stoppedAt : behind) > LAG_MS && isLive()
  const restart = () => { since = Date.now(); step = 0; setStuck(false) }
  const load = () => { played = false; pausedAt = 0; stoppedAt = 0; behind = 0; since = Date.now(); call((x) => x.loadVideoById(id)) }

  const audio = () => {
    audioAt = Date.now()
    const { audible, volume: { level, muted } } = live.current
    if (!audible || muted) { call((x) => { if (audible) x.setVolume(level); x.mute() }); return }
    // 等真的播出來才開聲音，不然瀏覽器可能連播放一起擋掉。
    if (state !== 1) return
    call((x) => { if (x.isMuted()) unmutedAt = Date.now(); x.setVolume(level); x.unMute() })
  }
  const resume = () => {
    setPaused(false)
    if (!live.current.visible && !live.current.audible) return
    if ((pausedAt && Date.now() - pausedAt > STALE_MS && isLive()) || lagging()) { restart(); load(); return }
    pausedAt = 0
    if (state !== 1) { restart(); call((x) => x.playVideo()) }
  }
  const visibility = () => {
    clearTimeout(hideTimer)
    if (live.current.visible || live.current.audible) { if (pausedAt) resume() }
    else hideTimer = window.setTimeout(() => { if (!pausedAt) { pausedAt = Date.now(); setStuck(false); call((x) => x.pauseVideo()) } }, OFFSCREEN_MS)
  }

  const onState = (n: number) => {
    if (dead) return
    // 從播放中變成沒在播，才重新計時；緩衝和未開始之間來回不算。
    if (state === 1 && n !== 1) { since = Date.now(); step = 0 }
    state = n
    if (stoppedAt && (n === 1 || n === 3)) {
      // 使用者直接點影片繼續播放。
      setPaused(false)
      if (lagging()) { restart(); load() }
      else { behind += Date.now() - stoppedAt; stoppedAt = 0 }
    }
    if (n === 1) {
      played = true; setPaused(false); restart(); clockAt = Date.now()
      if (pausedAt) call((x) => x.pauseVideo())
      else audio()
    } else {
      if (n === 2 && !pausedAt && played) {
        // 一開聲音就停，是瀏覽器不准放聲音；其他時候是使用者自己按的暫停。
        if (Date.now() - unmutedAt < 1500) { emit({ kind: 'blocked' }); call((x) => { x.mute(); x.playVideo() }) }
        else { stoppedAt ||= Date.now(); setPaused(true) }
      }
    }
    emit({ kind: 'state', state: n, title: call((x) => x.getVideoData?.().title) })
  }

  // 應該在播卻沒在播：先叫它播，再重新載入，最後整個重建。
  const watch = setInterval(() => {
    const { audible, onVolume, volume } = live.current
    if (dead) return
    if (!ready) { if (Date.now() - since > 12e3) setStuck(true); return }
    // YouTube 沒有音量改變的事件，所以放大時定期讀一次，跟上在播放器裡做的調整。
    if (audible && state >= 1 && state <= 3 && Date.now() - audioAt > 1500) {
      const level = canSetLevel ? Math.round(call((x) => x.getVolume()) ?? volume.level) : volume.level
      const muted = call((x) => x.isMuted()) ?? volume.muted
      if (played && Number.isFinite(level) && (level !== volume.level || muted !== volume.muted)) { audioAt = Date.now(); onVolume({ level, muted }) }
    }
    if (pausedAt || userPaused) return setStuck(false)
    if (state === 1) {
      // 顯示在播但時間沒走：可能是插播廣告，所以只給按鈕，不自動重載。
      const t = call((x) => x.getCurrentTime()) ?? 0
      if (t !== clock) { clock = t; clockAt = Date.now() }
      return setStuck(Date.now() - clockAt > 12e3)
    }
    const wait = Date.now() - since
    const slow = audible ? 1 : 3 // 小畫面不急，免得十幾個一起重載
    if (wait > 10e3) setStuck(true)
    if (state === 0) return // 播完了：自動重播會從頭開始，所以只留按鈕
    if (step === 0 && wait > 3e3 * slow) { step = 1; call((x) => x.playVideo()) }
    else if (step === 1 && wait > (played ? 8e3 * slow : LOAD_MS)) { step = 2; load() }
    else if (step === 2 && wait > LOAD_MS) {
      if (state === -1 || state === 5) load() // 還沒開播，繼續等
      else { step = 3; emit({ kind: 'remount' }) }
    }
  }, 500)

  loadApi().then(() => {
    if (dead) return
    const mount = document.createElement('div')
    box.replaceChildren(mount)
    p = new window.YT!.Player(mount, {
      width: '100%', height: '100%', videoId: id,
      // 靜音、音量、全螢幕都用我們自己的按鈕，所以藏掉 YouTube 的控制列。
      playerVars: { autoplay: 1, mute: 1, controls: 0, playsinline: 1, rel: 0, hl: 'zh-TW', origin: location.origin },
      events: {
        onReady: () => {
          if (dead) return
          ready = true
          since = Date.now()
          audio()
          if (live.current.visible || live.current.audible) call((x) => x.playVideo())
          else visibility()
        },
        onStateChange: (e: { data: number }) => onState(e.data),
        onError: (e: { data: number }) => emit({ kind: 'error', code: e.data }),
      },
    })
  }).catch(() => emit({ kind: 'error', code: 5 }))

  return { audio, resume, visibility, destroy: () => { dead = true; clearInterval(watch); clearTimeout(hideTimer); try { p?.destroy() } catch { /* 已經不在了 */ } } }
}
