import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 節目資料同時打包進程式和輸出成獨立檔案，讓已經開著的頁面也能拿到更新。
const emitShows = {
  name: 'emit-shows',
  generateBundle(this: { emitFile(f: { type: 'asset'; fileName: string; source: string }): unknown }) {
    this.emitFile({ type: 'asset', fileName: 'shows.json', source: readFileSync('src/shows.json', 'utf8') })
  },
}

// GitHub Pages 讀 main 的 /docs，所以建置結果直接進版本控制。
// 瀏覽器會快取舊的 index.html，它指向舊檔名，所以不清掉舊的 assets，否則更新後舊頁面會全黑。
export default defineConfig({ base: './', plugins: [react(), emitShows], build: { outDir: 'docs', emptyOutDir: false } })
