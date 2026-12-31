import { useEffect, useRef, useState } from 'react'
import type { Show } from './types'
import { sourceKey, sourceUrl } from './links'
import { fmt, toMin } from './time'
import { YouTube, type PlayerEvent } from './YouTube'

export type Phase = 'live' | 'soon' | 'ended'
type Props = {
  show: Show; min: number; phase: Phase; started: boolean; focused: boolean; hidden: boolean; order: number
  local: boolean; test: string | null; onFocus: () => void; onRemove?: () => void
}
const ERR: Record<number, string> = { 2: '影片連結無效', 5: '播放器出錯', 100: '影片已移除或設為私人', 101: '這個頻道不開放嵌入', 150: '這個頻道不開放嵌入或限制地區', 153: '瀏覽器沒有送出來源資訊' }

export function Tile({ show, min, phase, started, focused, hidden, order, local, test, onFocus, onRemove }: Props) {
  const el = useRef<HTMLElement>(null)
  const [visible, setVisible] = useState(false)
  const [picked, setPicked] = useState<string | null>(() => (test === 'alt' && show.sources[1] ? sourceKey(show.sources[1]) : null))
  const [errors, setErrors] = useState<Record<string, number>>({})
  const [state, setState] = useState(-1)
  const [title, setTitle] = useState('')
  const [fbRun, setFbRun] = useState(0)

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting && e.intersectionRatio >= 0.5), { threshold: [0, 0.5, 0.75] })
    io.observe(el.current!)
    return () => io.disconnect()
  }, [])

  const { sources } = show
  const source = sources.find((s) => sourceKey(s) === picked) ?? sources.find((s) => !(sourceKey(s) in errors)) ?? sources[0]
  const key = source && sourceKey(source)
  const error = key !== undefined ? errors[key] : undefined
  useEffect(() => { setState(-1); setTitle('') }, [key])

  // 直播剛開或剛斷線時的錯誤常常是暫時的，每分鐘清掉重試一次。
  const failed = Object.keys(errors).length > 0
  useEffect(() => {
    if (!failed || phase !== 'live') return
    const t = setTimeout(() => setErrors({}), 60e3)
    return () => clearTimeout(t)
  }, [failed, phase, errors])

  // Facebook 的嵌入沒有音量控制，縮回去時重新載入就會回到靜音。
  const wasFocused = useRef(focused)
  useEffect(() => { if (wasFocused.current && !focused) setFbRun((n) => n + 1); wasFocused.current = focused }, [focused])

  const mount = started && !!source && error === undefined && (phase === 'live' || test !== null)
  const onEvent = (e: PlayerEvent) => {
    if (e.kind === 'error') setErrors((x) => ({ ...x, [key!]: e.code }))
    else { setState(e.state); if (e.title) setTitle(e.title) }
  }

  let nowI = -1
  show.acts.forEach(([t], i) => { if (toMin(t) <= min) nowI = i })
  const now = phase !== 'live' || show.lineup ? undefined : show.acts[nowI]
  const next = phase === 'ended' ? undefined : phase === 'soon' ? show.acts.find(([t]) => toMin(t) >= toMin(show.start)) : show.acts[nowI + 1]
  const playing = mount && state === 1
  const badge = phase === 'ended' ? '已結束' : phase === 'soon' ? `${fmt(toMin(show.start), local)} 開始` : !source ? '等直播連結' : error !== undefined ? '無法嵌入' : playing ? '播放中' : mount && source?.type === 'fb' ? 'Facebook，放大後按播放' : mount && state === 3 ? '緩衝中' : started ? '等待訊號' : '直播時段'

  return (
    <article ref={el} className={`tile ${focused ? 'focused' : ''}`} hidden={hidden && !focused} data-phase={phase} style={{ order }}>
      <div className="screen" onClick={() => !focused && onFocus()}>
        {mount ? (
          source.type === 'yt' ? (
            <YouTube id={source.id} visible={visible} audible={focused} onEvent={onEvent} />
          ) : (
            <iframe key={fbRun} className="embed" title={show.city} allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share" allowFullScreen
              src={`https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(source.url)}&show_text=false&autoplay=true&mute=1`} />
          )
        ) : (
          <div className="poster">
            {source?.type === 'yt' && <img src={`https://i.ytimg.com/vi/${source.id}/hqdefault.jpg`} alt="" loading="lazy" />}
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

      <div className="umd">
        <span className="tally" data-on={focused ? 'air' : playing ? 'live' : ''} />
        <button className="city" onClick={onFocus} aria-pressed={focused}>{show.city}</button>
        <span className="badge">{badge}</span>
        {sources.length > 1 && (
          <span className="sources">
            {sources.map((s) => (
              <button key={sourceKey(s)} aria-pressed={sourceKey(s) === key}
                onClick={() => { setPicked(sourceKey(s)); setErrors(({ [sourceKey(s)]: _, ...rest }) => rest) }}>{s.label}</button>
            ))}
          </span>
        )}
        {focused && <button className="x" onClick={onFocus}>縮回</button>}
        {onRemove && <button className="x" onClick={onRemove} aria-label={`移除 ${show.city}`}>移除</button>}
      </div>
      <p className="nownext">
        {now && <span className="now">{now[1]}</span>}
        {next && <span className="next">{fmt(toMin(next[0]), local)}{next[2] ? ' 左右' : ''} {next[1]}</span>}
        {!now && (show.lineup || !next) && <span className="next">{show.lineup ?? (show.title === show.city ? '' : show.title)}</span>}
      </p>
      {test !== null && <p className="debug">{key} state={state} err={String(error)} {title}</p>}

      {focused && (
        <div className="detail">
          <h2>{show.title}<small>{show.place}</small></h2>
          {show.lineup && <p>{show.lineup}</p>}
          <ol>{show.acts.map((a, i) => (
            <li key={a[0] + a[1]} data-now={phase !== 'ended' && i === nowI} data-past={i < nowI}>
              <time>{a[2] ? '約 ' : ''}{fmt(toMin(a[0]), local)}</time>{a[1]}
            </li>
          ))}</ol>
          {source && <a href={sourceUrl(source)} target="_blank" rel="noopener">到 {source.label} 原頁面看</a>}
        </div>
      )}
    </article>
  )
}
