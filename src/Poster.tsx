import { useEffect, useState } from 'react'

// 由大到小試。YouTube 沒有某個尺寸時，可能回錯誤，也可能回一張 120px 的灰底圖。
const SIZES = ['maxresdefault', 'sddefault', 'hqdefault']

export function Poster({ id }: { id: string }) {
  const [i, setI] = useState(0)
  useEffect(() => setI(0), [id])
  const next = () => setI((n) => Math.min(n + 1, SIZES.length - 1))
  return <img src={`https://i.ytimg.com/vi/${id}/${SIZES[i]}.jpg`} alt="" loading="lazy" onError={next} onLoad={(e) => { if (e.currentTarget.naturalWidth <= 120) next() }} />
}
