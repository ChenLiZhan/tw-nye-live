import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Added, Show } from './types'
import { DAY0, MIDNIGHT, fmt, hasLocalZone, nowMin, toMin } from './time'
import { parseLink, sourceKey, sourceUrl } from './links'
import { Tile, type Phase } from './Tile'
import { IconButton } from './Icon'
import { Timetable } from './Timetable'
import bundled from './shows.json'
import './style.css'
import { loadVolume, saveVolume } from './volume'

// 測試用：?test 立刻載入所有播放器並顯示狀態（?test=alt 用備用來源），?at=21:15 模擬台灣時間。
const params = new URLSearchParams(location.search)
const TEST = params.get('test')
const at = params.get('at')
const SHIFT = at ? DAY0 + toMin(at) * 60e3 - Date.now() : 0
const clockNow = () => Date.now() + SHIFT
const LEAD = 5 // 開演前幾分鐘就先接上直播
/** 讀回自己加的直播。看不懂的項目直接略過，不能讓壞資料弄垮整頁。 */
function load(): Added[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem('added') ?? '[]')
    return (Array.isArray(list) ? list : []).flatMap((a): Added[] => {
      try {
        const source = parseLink(sourceUrl(a.source))
        const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
        return source && text(a.key) ? [{ key: a.key, showId: text(a.showId), name: text(a.name), source }] : []
      } catch { return [] }
    })
  } catch { return [] }
}
const save = (added: Added[]) => { try { localStorage.setItem('added', JSON.stringify(added)) } catch { /* 存不了就只在這次有效 */ } }
const hashId = () => { try { return decodeURIComponent(location.hash.slice(1)) || null } catch { return null } }
// r 是重新載入時用來避開快取的，載入成功後就不留在網址上。
params.delete('r')
const search = params.toString() && `?${params}`

function phaseOf(s: Show, min: number): Phase {
  // 官方時間常常拖延，結束後多留 20 分鐘。
  return min < toMin(s.start) - LEAD ? 'soon' : min > toMin(s.end) + 20 ? 'ended' : 'live'
}

/** 一個畫面壞掉時只換掉那一格，不讓整頁變黑。 */
class Safe extends Component<{ city: string; order: number; children: ReactNode }, { broken: boolean }> {
  state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  render() {
    if (!this.state.broken) return this.props.children
    return (
      <article className="tile" style={{ order: this.props.order }}>
        <div className="screen"><div className="poster nosignal"><div className="notice"><p>{this.props.city} 的畫面出錯了</p>
          <button className="again" onClick={() => this.setState({ broken: false })}>重新載入</button></div></div></div>
      </article>
    )
  }
}

function App() {
  const [data, setData] = useState<Show[]>(bundled.shows as unknown as Show[])
  const [sync, setSync] = useState('pending')
  const [now, setNow] = useState(clockNow)
  const [started, setStarted] = useState(false)
  const [focusId, setFocusId] = useState<string | null>(hashId)
  const [view, setView] = useState<'wall' | 'table'>('wall')
  const [local, setLocal] = useState(false)
  const [added, setAdded] = useState<Added[]>(load)
  const [volume, setVolume] = useState(loadVolume)
  // 瀏覽器要等使用者點過頁面才准放聲音，沒點過就開聲音反而會被暫停。
  const [soundOk, setSoundOk] = useState(false)
  const wallY = useRef(0)
  const dialog = useRef<HTMLDialogElement>(null)

  // 回到多畫面時，回到剛才捲到的位置。
  const back = () => { setFocusId(null); requestAnimationFrame(() => scrollTo({ top: wallY.current })) }

  // 直播連結可能臨時更換，所以每 2 分鐘重讀一次，不用重新整理頁面。
  useEffect(() => {
    const get = () => fetch(`./shows.json?t=${Math.floor(Date.now() / 60e3)}`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then((d) => { if (!Array.isArray(d.shows)) throw new Error('format'); setData((old) => (JSON.stringify(old) === JSON.stringify(d.shows) ? old : d.shows)); setSync('ok') }, (e) => setSync(String(e)))
    get()
    const a = setInterval(get, 120e3), b = setInterval(() => setNow(clockNow()), 1000)
    return () => { clearInterval(a); clearInterval(b) }
  }, [])
  useEffect(() => save(added), [added])
  useEffect(() => { history.replaceState(null, '', location.pathname + search + (focusId ? `#${encodeURIComponent(focusId)}` : '')) }, [focusId])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !dialog.current?.open && !document.fullscreenElement) back() }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])

  useEffect(() => saveVolume(volume), [volume])
  const min = nowMin(now)
  const shows = useMemo(() => {
    const base = data.map((s) => {
      const mine = added.filter((a) => a.showId === s.id).map((a) => a.source)
      return mine.length ? { ...s, sources: [...mine, ...s.sources.filter((x) => !mine.some((m) => sourceKey(m) === sourceKey(x)))] } : s
    })
    const extra: Show[] = added.filter((a) => !a.showId).map((a) => ({ id: a.key, city: a.name || '自己加的直播', title: a.name || '自己加的直播', place: '', start: '00:00', end: '48:00', sources: [a.source], acts: [] }))
    return [...base, ...extra]
  }, [data, added])

  const rank = { live: 0, soon: 1, ended: 2 }
  const sorted = shows.map((s, i) => ({ s, i, p: phaseOf(s, min) }))
    .sort((a, b) => rank[a.p] - rank[b.p] || (a.p === 'live' ? Number(!a.s.sources.length) - Number(!b.s.sources.length) : 0) || (a.p === 'soon' ? toMin(a.s.start) - toMin(b.s.start) : 0) || a.i - b.i)
  const order = new Map(sorted.map(({ s }, i) => [s.id, i]))
  const liveCount = sorted.filter((x) => x.p === 'live' && x.s.sources.length).length
  const focus = focusId && shows.some((s) => s.id === focusId) ? focusId : null

  const pick = (id: string) => { if (!focus) wallY.current = view === 'wall' ? scrollY : 0; setFocusId(id); setView('wall'); setStarted(true); setSoundOk(true); scrollTo({ top: 0, behavior: 'smooth' }) }
  const left = Math.max(0, Math.floor((MIDNIGHT - now) / 1000))
  const clock = left > 0 ? [left / 3600, (left / 60) % 60, left % 60].map((v) => String(Math.floor(v)).padStart(2, '0')).join(':') : '新年快樂'

  const withVideo = shows.filter((s) => s.sources.length || s.id === focus)
  const without = shows.filter((s) => !s.sources.length)

  return (
    <>
      <header>
        <h1>2027 台灣跨年直播</h1>
        <p className="count">{left > 0 ? <>距離跨年 <b>{clock}</b></> : clock}</p>
        <nav>
          <button aria-pressed={view === 'wall'} onClick={() => setView('wall')}>多畫面</button>
          <button aria-pressed={view === 'table'} onClick={() => setView('table')}>節目表</button>
          <button onClick={() => dialog.current!.showModal()}>加直播</button>
          {hasLocalZone && <button onClick={() => setLocal(!local)} title="切換顯示時區">{local ? '當地時間' : '台灣時間'} {fmt(min, local)}</button>}
        </nav>
      </header>

      {TEST !== null && <p className="msg">sync: {sync}</p>}
      {!started && view === 'wall' && (
        <div className="start">
          <button onClick={() => { setStarted(true); setSoundOk(true) }}>{liveCount ? `播放 ${liveCount} 場直播` : '開播後自動播放'}</button>
          <p>{liveCount ? '先靜音播放，點畫面會放大並打開聲音。' : `第一場 ${fmt(Math.min(...shows.filter((s) => s.sources.length).map((s) => toMin(s.start))), local)} 開始。按下後把頁面開著就好。`}</p>
        </div>
      )}

      {view === 'table' && <Timetable shows={shows.filter((s) => s.start !== '00:00')} min={min} local={local} focusId={focus} onPick={pick} />}

      <main className={`wall ${focus ? 'has-focus' : ''} ${view}`} style={{ ['--n' as string]: withVideo.length }}>
        {withVideo.map((s) => (
          <Safe key={s.id} city={s.city} order={order.get(s.id)!}>
          <Tile show={s} min={min} phase={phaseOf(s, min)} started={started} focused={focus === s.id} hidden={view === 'table'} order={order.get(s.id)!}
            local={local} test={TEST} onFocus={() => (focus === s.id ? back() : pick(s.id))} volume={volume} soundOk={soundOk} onBlocked={() => setSoundOk(false)} onVolume={(v) => { setSoundOk(true); setVolume(v) }}
            onRemove={added.some((a) => a.key === s.id) ? () => setAdded(added.filter((a) => a.key !== s.id)) : undefined} />
          </Safe>
        ))}
      </main>

      <footer>
        {without.length > 0 && (
          <section>
            <h2>還沒有直播畫面</h2>
            <ul>{without.map((s) => (
              <li key={s.id}><b>{s.city}</b> <time>{fmt(toMin(s.start), local)}</time> {s.official && <a href={s.official.url} target="_blank" rel="noopener">{s.official.label}</a>}</li>
            ))}</ul>
            <p>拿到直播網址後，按上面的「加直播」就能放進來。</p>
          </section>
        )}
        <p>基隆、六福村、彰化市、清境、西螺、屏東市、里港、澎湖也有跨年活動，沒有找到官方網路直播。</p>
        <p>非官方整理，影片由各主辦單位和電視台的 YouTube、Facebook 播放。標「約」或「時間推估」的演出可能提早或延後。</p>
      </footer>

      <AddDialog refEl={dialog} shows={data} added={added} onAdd={(a) => { setAdded([...added.filter((x) => !(a.showId && x.showId === a.showId)), a]); pick(a.showId ?? a.key) }}
        onRemove={(k) => setAdded(added.filter((a) => a.key !== k))} />
    </>
  )
}

function AddDialog({ refEl, shows, added, onAdd, onRemove }: { refEl: React.RefObject<HTMLDialogElement | null>; shows: Show[]; added: Added[]; onAdd: (a: Added) => void; onRemove: (k: string) => void }) {
  const [url, setUrl] = useState('')
  const [target, setTarget] = useState('')
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const source = parseLink(url)
    if (!source) { setErr('看不懂這個連結。請貼單一直播影片的網址，不是頻道或粉專首頁。fb.watch 短網址請先打開，再複製完整網址。'); return }
    onAdd({ key: `add-${Date.now()}`, showId: target || undefined, name: name.trim() || undefined, source })
    setUrl(''); setName(''); setErr(''); refEl.current!.close()
  }
  return (
    <dialog ref={refEl} aria-labelledby="add-t">
      <form onSubmit={submit}>
        <h2 id="add-t">加直播</h2>
        <label>YouTube 或 Facebook 直播網址<input value={url} onChange={(e) => setUrl(e.target.value)} required placeholder="https://" inputMode="url" autoComplete="off" /></label>
        <label>放到哪個畫面
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">新的畫面</option>
            {shows.map((s) => <option key={s.id} value={s.id}>{s.city}{s.sources.length ? '' : '（還沒有直播）'}</option>)}
          </select>
        </label>
        {!target && <label>名稱<input value={name} onChange={(e) => setName(e.target.value)} placeholder="例如 屏東市" /></label>}
        {err && <p className="err" role="alert">{err}</p>}
        <div className="acts"><button type="button" onClick={() => refEl.current!.close()}>取消</button><button className="go">加入</button></div>
        {added.length > 0 && <ul>{added.map((a) => <li key={a.key}>{a.name || shows.find((s) => s.id === a.showId)?.city || '自己加的直播'}・{a.source.label}<IconButton className="remove" name="close" label={`移除「${a.name || shows.find((s) => s.id === a.showId)?.city || '自己加的直播'}」`} tip="left" onClick={() => onRemove(a.key)} /></li>)}</ul>}
        <small>只存在這個瀏覽器裡，別人不會看到。</small>
      </form>
    </dialog>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
