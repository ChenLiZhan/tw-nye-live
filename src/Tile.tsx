import { useEffect, useRef, useState } from 'react'
import type { Show } from './types'
import { sourceKey, sourceUrl } from './links'
import { fmt, toMin } from './time'
import { YouTube, type PlayerEvent } from './YouTube'
import { Icon, IconButton } from './Icon'
import { Poster } from './Poster'
import { canSetLevel, type Volume } from './volume'

export type Phase = 'live' | 'soon' | 'ended'
type Props = {
  show: Show; min: number; phase: Phase; started: boolean; focused: boolean; hidden: boolean; order: number
  local: boolean; test: string | null; volume: Volume; soundOk: boolean; onVolume: (v: Volume) => void; onBlocked: () => void; onFocus: () => void; onRemove?: () => void
}
const ERR: Record<number, string> = { 2: '影片連結無效', 5: '播放器出錯', 100: '影片已移除或設為私人', 101: '這個頻道不開放嵌入', 150: '這個頻道不開放嵌入，或限制地區', 153: '瀏覽器沒有送出來源資訊' }

export function Tile({ show, min, phase, started, focused, hidden, order, local, test, volume: wanted, soundOk, onVolume, onBlocked, onFocus, onRemove }: Props) {
  const el = useRef<HTMLElement>(null)
  const volume = soundOk ? wanted : { ...wanted, muted: true }
  const stage = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const [native, setNative] = useState(false)
  const [visible, setVisible] = useState(false)
  const [picked, setPicked] = useState<string | null>(() => (test === 'alt' && show.sources[1] ? sourceKey(show.sources[1]) : null))
  const [errors, setErrors] = useState<Record<string, number>>({})
  const [state, setState] = useState(-1)
  const [title, setTitle] = useState('')
  const [fbRun, setFbRun] = useState(0)
  const [ytRun, setYtRun] = useState(0)
  const [stuck, setStuck] = useState(false)
  const [paused, setPaused] = useState(false)
  const [playRun, setPlayRun] = useState(0)
  const [filled, setFilled] = useState(false) // 不支援全螢幕 API 的瀏覽器（iPhone）改成鋪滿視窗

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting && e.intersectionRatio >= 0.5), { threshold: [0, 0.5, 0.75] })
    io.observe(screen.current!)
    return () => io.disconnect()
  }, [])

  const { sources } = show
  const source = sources.find((s) => sourceKey(s) === picked) ?? sources.find((s) => !(sourceKey(s) in errors)) ?? sources[0]
  const key = source && sourceKey(source)
  const error = key !== undefined ? errors[key] : undefined
  useEffect(() => { setState(-1); setTitle(''); setStuck(false); setPaused(false) }, [key, ytRun])

  // 直播剛開或剛斷線時的錯誤常常是暫時的，每分鐘清掉重試一次。
  const failed = Object.keys(errors).length > 0
  useEffect(() => {
    if (!failed || phase !== 'live') return
    const t = setTimeout(() => setErrors({}), 60e3)
    return () => clearTimeout(t)
  }, [failed, phase, errors])

  // Facebook 的嵌入沒有音量控制，縮回去時重新載入就會回到靜音。
  const wasFocused = useRef(focused)
  useEffect(() => {
    if (wasFocused.current && !focused) { setFbRun((n) => n + 1); setFilled(false) }
    wasFocused.current = focused
  }, [focused])

  // 全螢幕的是「影片＋控制列」，所以離開的按鈕會留在原來的位置。
  const isFull = native || filled
  const toggleFull = () => {
    const s = stage.current!
    if (document.fullscreenElement) document.exitFullscreen()
    else if (filled) setFilled(false)
    else if (document.fullscreenEnabled && s.requestFullscreen) s.requestFullscreen().catch(() => setFilled(true))
    else setFilled(true)
  }
  const toggleMute = () => onVolume(volume.level === 0 ? { level: 50, muted: false } : { ...volume, muted: !volume.muted })
  const keys = useRef({ toggleFull, toggleMute, filled })
  keys.current = { toggleFull, toggleMute, filled }
  useEffect(() => {
    if (!focused) return
    const change = () => setNative(document.fullscreenElement === stage.current)
    const k = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('dialog, select, input:not([type=range])')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'f') keys.current.toggleFull()
      else if (e.key === 'm') keys.current.toggleMute()
      else if (e.key === 'Escape' && keys.current.filled) { e.stopImmediatePropagation(); setFilled(false) }
    }
    document.addEventListener('fullscreenchange', change)
    addEventListener('keydown', k, true)
    return () => { document.removeEventListener('fullscreenchange', change); removeEventListener('keydown', k, true); setNative(false) }
  }, [focused])

  const silent = volume.muted || volume.level === 0
  // 直接用網址打開某一場時，不用先按上面的播放鍵。
  const [opened, setOpened] = useState(focused)
  useEffect(() => { if (focused) setOpened(true) }, [focused])
  const mount = (started || opened) && !!source && error === undefined && (phase === 'live' || test !== null)
  const onEvent = (e: PlayerEvent) => {
    if (e.kind === 'error') setErrors((x) => ({ ...x, [key!]: e.code }))
    else if (e.kind === 'stuck') setStuck(e.stuck)
    else if (e.kind === 'paused') setPaused(e.paused)
    else if (e.kind === 'remount') setYtRun((n) => n + 1)
    else if (e.kind === 'blocked') onBlocked()
    else { setState(e.state); if (e.title) setTitle(e.title) }
  }

  let nowI = -1
  show.acts.forEach(([t], i) => { if (toMin(t) <= min) nowI = i })
  const now = phase !== 'live' || show.lineup ? undefined : show.acts[nowI]
  const next = phase === 'ended' ? undefined : phase === 'soon' ? show.acts.find(([t]) => toMin(t) >= toMin(show.start)) : show.acts[nowI + 1]
  // KTV 歌詞的走字：名字隨著這一組的演出時間由左往右變色。
  const until = toMin(show.acts[nowI + 1]?.[0] ?? show.end)
  const sung = now ? { ['--p' as string]: `${Math.min(100, Math.max(0, ((min - toMin(now[0])) / (until - toMin(now[0]) || 1)) * 100)).toFixed(1)}%` } : undefined
  const at = (a: [string, string, 1?]) => `${a[2] ? '約 ' : ''}${fmt(toMin(a[0]), local)}`
  // 正常播放時不佔字，只在需要解釋「為什麼沒畫面」時才說明。
  const status = phase === 'ended' ? '已結束' : phase === 'soon' ? `${fmt(toMin(show.start), local)} 開始`
    : !source ? '等直播連結' : error !== undefined ? '無法播放' : !mount || state === 1 ? ''
    : source.type === 'fb' ? (focused ? '按播放鍵開始' : '放大後播放') : paused ? '已暫停' : state === 3 ? '載入中' : '等訊號'

  return (
    <article ref={el} className={`tile${focused ? ' focused' : ''}`} hidden={hidden && !focused} data-phase={phase} style={{ order }}>
      {focused && (
        <div className="bar">
          <IconButton className="back" name={hidden ? 'close' : 'back'} label={hidden ? '關閉' : '返回多畫面'} tip="right" onClick={onFocus} />
          <h2>{show.city}<small>{show.title === show.city ? '' : show.title}</small></h2>
          {sources.length > 1 && (
            <div className="sources" role="group" aria-label="直播來源">
              {sources.map((s) => (
                <button key={sourceKey(s)} aria-pressed={sourceKey(s) === key}
                  onClick={() => { setPicked(sourceKey(s)); setErrors(({ [sourceKey(s)]: _, ...rest }) => rest) }}>{s.label}</button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className={`stage${filled ? ' filled' : ''}`} ref={stage}>
      <div className="screen" ref={screen} onClick={() => !focused && onFocus()}>
        {mount ? (
          source.type === 'yt' ? (
            <YouTube key={`${source.id} ${ytRun}`} id={source.id} visible={visible} audible={focused} playRun={playRun} volume={volume} onVolume={onVolume} onEvent={onEvent} />
          ) : (
            <iframe key={fbRun} className="embed" title={show.city} allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share; fullscreen" allowFullScreen
              src={`https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(source.url)}&show_text=false&autoplay=true&mute=1`} />
          )
        ) : (
          <div className={`poster${!source || error !== undefined ? ' nosignal' : ''}`}>
            {source?.type === 'yt' && error === undefined && <Poster id={source.id} />}
            {(!source || error !== undefined) && (
              <div className="notice">
                <p>{error !== undefined ? ERR[error] ?? `播放器錯誤 ${error}` : '還沒有可以嵌入的直播連結'}</p>
                {(source || show.official) && (
                  <a href={source ? sourceUrl(source) : show.official!.url} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>
                    到 {source ? source.label : show.official!.label} 看
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {focused && source && (
        <div className="controls">
          {source.type === 'yt' ? (
            <div className="volume">
              {soundOk
                ? <IconButton name={silent ? 'muted' : 'sound'} label={silent ? '打開聲音' : '靜音'} tip="right" onClick={toggleMute} />
                : <button className="go" onClick={toggleMute}><Icon name="muted" />打開聲音</button>}
              {canSetLevel && (
                <input type="range" min="0" max="100" value={volume.muted ? 0 : volume.level} aria-label="音量" style={{ ['--v' as string]: `${volume.muted ? 0 : volume.level}%` }}
                  onChange={(e) => onVolume({ level: Number(e.target.value), muted: false })} />
              )}
            </div>
          ) : <p>音量在 Facebook 播放器裡調</p>}
          {paused && mount && <IconButton className="reload go" name="play" label="繼續播放" tip="left" onClick={() => setPlayRun((n) => n + 1)} />}
          {stuck && mount && <button className="reload" onClick={() => setYtRun((n) => n + 1)}><Icon name="reload" />重新載入</button>}
          <IconButton className="full" name={isFull ? 'exit' : 'full'} label={isFull ? '離開全螢幕' : '全螢幕'} tip="left" onClick={toggleFull} />
        </div>
      )}
      </div>

      {!focused && (
        <div className={`cap${onRemove ? ' removable' : ''}`}>
          <p><button className="city" onClick={onFocus}>{show.city}</button>{now && <b className="sung" style={sung}>{now[1]}</b>}{status && <span>{status}</span>}</p>
          <p className="next">{next && !show.lineup ? `${at(next)} ${next[1]}` : show.lineup ?? ' '}</p>
          {onRemove && <IconButton className="remove" name="close" label={`移除「${show.city}」`} tip="left" onClick={onRemove} />}
        </div>
      )}
      {test !== null && <p className="debug">{key} state={state} err={String(error)} {title}</p>}
      {focused && (
        <div className="detail">
          <p className="lyric">{now && <b className="sung" style={sung}>{now[1]}</b>}{status && <span>{status}</span>}{next && phase === 'live' && <span>{at(next)} {next[1]}</span>}</p>
          {show.lineup && <p>{show.lineup}</p>}
          <ol>{show.acts.map((a, i) => (
            <li key={a[0] + a[1]} data-now={!!now && i === nowI} data-past={i < nowI}><time>{at(a)}</time>{a[1]}</li>
          ))}</ol>
          {source && <a href={sourceUrl(source)} target="_blank" rel="noopener">到 {source.label} 原頁面看</a>}
        </div>
      )}
    </article>
  )
}
