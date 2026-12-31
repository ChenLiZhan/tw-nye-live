const PATHS = {
  back: 'M10 5 3 12l7 7M3 12h18',
  close: 'M5 5l14 14M19 5 5 19',
  full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  exit: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  sound: 'M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12',
  play: 'M7 4.5v15l12-7.5z',
  reload: 'M20 5v5h-5M19.5 10A8 8 0 1 0 20 14',
  muted: 'M4 9v6h4l5 4V5L8 9zM17 9.5l5 5M22 9.5l-5 5',
}
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
)

/** 只有圖示的按鈕：名稱給報讀軟體，滑鼠停留或用鍵盤移到時也會顯示在旁邊（不蓋到影片）。 */
export const IconButton = ({ name, label, tip, className = '', onClick }: { name: keyof typeof PATHS; label: string; tip: 'left' | 'right'; className?: string; onClick: () => void }) => (
  <button type="button" className={`icon ${className}`} aria-label={label} data-tip={label} data-side={tip} onClick={onClick}><Icon name={name} /></button>
)
