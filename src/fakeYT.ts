// 只給 ?fake 測試用：不連 YouTube，記錄頁面對播放器下了哪些指令，並模擬狀態變化。
// ?fake        正常的直播
// ?fake=stuck  第一次暫停後就卡在緩衝，要重新載入影片才會恢復
// ?fake=dead   怎麼叫都不播
// ?fake=block  打開聲音時被瀏覽器暫停
// ?fake=freeze 第二次開聲音後卡在緩衝
type Opts = { videoId: string; playerVars: { controls?: number }; events: { onReady(): void; onStateChange(e: { data: number }): void } }
const mode = new URLSearchParams(location.search).get('fake')
const t0 = Date.now()
const box = document.createElement('pre')
box.setAttribute('role', 'log')
box.style.cssText = 'padding:20px;font:12px/1.4 monospace'
const lines: string[] = []

class Player {
  id: string; o: Opts; state = -1; muted = true; vol = 100; stuck = mode === 'dead'; timer = 0; el: HTMLElement
  born = Date.now(); unmutes = 0
  constructor(el: HTMLElement, o: Opts) {
    this.o = o; this.id = o.videoId
    this.el = document.createElement('div')
    this.el.style.cssText = 'height:100%;background:#333;color:#fff;padding:10px'
    el.replaceWith(this.el)
    this.log(`new controls=${o.playerVars.controls}`)
    // 和 YouTube 一樣，點影片會暫停或繼續。
    this.el.onclick = () => { if (this.state === 1) { this.log('user pause'); clearTimeout(this.timer); this.set(2) } else { this.log('user play'); this.run() } }
     this.show()
    setTimeout(() => o.events.onReady(), 300)
  }
  log(s: string) {
    lines.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${this.id.slice(0, 5)} ${s}`)
    if (!box.isConnected) document.body.append(box)
    box.textContent = lines.slice(-80).join('\n')
  }
  show() { this.el.textContent = `fake ${this.id} state=${this.state} ${this.muted ? 'muted' : 'sound ' + this.vol}` }
  set(n: number) { if (this.state === n) return; this.state = n; this.log(`-> ${n}`); this.show(); this.o.events.onStateChange({ data: n }) }
  run() { clearTimeout(this.timer); this.set(3); if (!this.stuck) this.timer = window.setTimeout(() => this.set(1), 600) }
  playVideo() { this.log('playVideo'); if (this.state !== 1) this.run() }
  pauseVideo() { this.log('pauseVideo'); clearTimeout(this.timer); if (mode === 'stuck') this.stuck = true; this.set(2) }
  loadVideoById(id: string) { this.log('loadVideoById'); this.id = id; this.stuck = mode === 'dead'; this.state = 9; this.run() }
  getCurrentTime() { return this.state === 1 ? (Date.now() - this.born) / 1000 : 0 }
  getPlayerState() { return this.state }
  mute() { this.log('mute'); this.muted = true; this.show() }
  unMute() { this.log('unMute'); this.muted = false; this.show(); if (mode === 'block' && this.state === 1) this.set(2); if (mode === 'freeze' && ++this.unmutes === 2) { this.stuck = true; this.set(3) } }
  isMuted() { return this.muted }
  setVolume(v: number) { this.vol = v; this.show() }
  getVolume() { return this.vol }
  getVideoData() { return { title: 'fake' } }
  destroy() { this.log('destroy'); clearTimeout(this.timer); this.el.remove() }
}
export const install = () => { window.YT = { Player: Player as never } }
