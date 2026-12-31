import { useEffect, useRef } from 'react'
import type { Show } from './types'
import { fmt, toMin } from './time'

const FROM = 17.5 * 60, TO = 25 * 60, PX = 4.6 // 每分鐘的寬度
const x = (m: number) => (m - FROM) * PX

export function Timetable({ shows, min, local, focusId, onPick }: { shows: Show[]; min: number; local: boolean; focusId: string | null; onPick: (id: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const inRange = min >= FROM && min <= TO
  useEffect(() => { if (inRange) box.current!.scrollLeft = Math.max(0, x(min) - 160) }, [])
  const ticks = Array.from({ length: (TO - FROM) / 30 + 1 }, (_, i) => FROM + i * 30)

  return (
    <section className="table" ref={box} aria-label="節目表">
      <div className="axis" style={{ width: `calc(var(--rail) + ${x(TO)}px)` }}>
        <span className="rail">{local ? '你的時間' : '台灣時間'}</span>
        <div className="lane">{ticks.map((t) => <time key={t} style={{ left: x(t) }} data-half={t % 60 !== 0}>{fmt(t, local)}</time>)}</div>
      </div>
      {shows.map((s) => {
        const starts = s.acts.map((a) => toMin(a[0]))
        const end = Math.max(toMin(s.end), (starts.at(-1) ?? 0) + 5)
        const first = Math.min(toMin(s.start), starts[0] ?? Infinity)
        return (
          <div className="row" key={s.id} data-focus={s.id === focusId} style={{ width: `calc(var(--rail) + ${x(TO)}px)` }}>
            <button className="rail" onClick={() => onPick(s.id)}>{s.city}{!s.lineup && s.acts.some((a) => a[2]) && <small>時間推估</small>}</button>
            <div className="lane">
              {!s.lineup && first < (starts[0] ?? end) && <button className="act blank" style={{ left: x(first), width: x(starts[0] ?? end) - x(first) - 2 }} onClick={() => onPick(s.id)}>{s.title}</button>}
              {s.lineup && <button className="act lineup" style={{ left: x(first), width: x(Math.min(TO, end)) - x(first) - 2 }} onClick={() => onPick(s.id)} title={s.lineup}><span>{s.lineup}<i>順序未公布</i></span></button>}
              {!s.lineup && s.acts.map((a, i) => {
                const to = Math.min(TO, starts[i + 1] ?? end)
                const w = Math.max(18, x(to) - x(starts[i]) - 2)
                return (
                  <button key={a[0] + a[1]} className="act" data-now={min >= starts[i] && min < to} data-past={min >= to} data-narrow={w < 40}
                    style={{ left: x(starts[i]), width: w, ['--p' as string]: `${((min - starts[i]) / (to - starts[i])) * 100}%` }}
                    title={`${a[2] ? '約 ' : ''}${fmt(starts[i], local)} ${a[1]}`} onClick={() => onPick(s.id)}>{w < 40 ? a[1].slice(0, 2) : a[1]}</button>
                )
              })}
            </div>
          </div>
        )
      })}
      {inRange && <div className="nowline" style={{ left: `calc(var(--rail) + ${x(min)}px)` }} />}
    </section>
  )
}
