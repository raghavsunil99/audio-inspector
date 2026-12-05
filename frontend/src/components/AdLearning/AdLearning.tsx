import { useState } from 'react'
import { Megaphone } from 'lucide-react'
import styles from './AdLearning.module.css'

/**
 * Learning step for ad detection (Mac only). The server logs format, play state, media
 * session and picture mode changes; these buttons add the ground truth of when an ad is on.
 */
export function AdLearning() {
  const [inAd, setInAd] = useState(false)
  const [count, setCount] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const mark = async (label: 'ad-start' | 'ad-end') => {
    setError(null)
    try {
      const res = await fetch('/api/mark', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label }) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      setInAd(label === 'ad-start')
      if (label === 'ad-end') setCount((c) => c + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the mark')
    }
  }

  return (
    <section className={`card ${styles.card}`}>
      <div className={styles.text}>
        <span className="eyebrow"><Megaphone size={12} /> Ad detection · learning</span>
        <p>Tap when an ad starts and again when the show resumes. A few marked ad breaks show which signals give ads away.</p>
        {error && <p className={styles.error}>{error}</p>}
      </div>
      <div className={styles.actions}>
        <span className={styles.count}>{count} break{count === 1 ? '' : 's'} marked</span>
        <button type="button" className={`btn ${inAd ? '' : 'btn-primary'}`} disabled={inAd} onClick={() => mark('ad-start')}>Ad started</button>
        <button type="button" className={`btn ${inAd ? 'btn-primary' : ''}`} disabled={!inAd} onClick={() => mark('ad-end')}>Ad ended</button>
      </div>
    </section>
  )
}
