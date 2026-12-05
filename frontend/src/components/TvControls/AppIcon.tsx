import { useEffect, useState } from 'react'
import { source } from '../../services/source'
import styles from './TvControls.module.css'

const cache = new Map<string, string>()

/** An app icon served by the TV itself. Falls back to the app's initial. */
export function AppIcon({ url, title, size = 44 }: { url: string | null | undefined; title: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(url ? cache.get(url) ?? null : null)
  useEffect(() => {
    if (!url) { setSrc(null); return }
    const hit = cache.get(url)
    if (hit) { setSrc(hit); return }
    let live = true
    setSrc(null)
    source.icon(url).then((s) => { cache.set(url, s); if (live) setSrc(s) }).catch(() => {})
    return () => { live = false }
  }, [url])

  const style = { width: size, height: size, borderRadius: Math.round(size * 0.24), fontSize: Math.round(size * 0.42) }
  return src
    ? <img className={styles.appIcon} style={style} src={src} alt="" onError={() => setSrc(null)} />
    : <span className={`${styles.appIcon} ${styles.appIconFallback}`} style={style} aria-hidden>{title.slice(0, 1).toUpperCase()}</span>
}
