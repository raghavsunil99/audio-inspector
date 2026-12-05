import { useState } from 'react'
import { SlidersHorizontal, Sun, X } from 'lucide-react'
import { source } from '../../services/source'
import { TvKeys } from '../TvKeys/TvKeys'
import type { LgDevice } from '../../types/audio'
import styles from './PictureSettings.module.css'

const ROWS: [key: string, label: string, max?: number][] = [
  ['backlight', 'OLED brightness', 100],
  ['contrast', 'Contrast', 100],
  ['brightness', 'Black level', 100],
  ['color', 'Colour', 100],
  ['sharpness', 'Sharpness', 50],
  ['peakBrightness', 'Peak brightness'],
  ['energySaving', 'Energy saving'],
]

const nice = (v: string) => v.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())

/** TV picture settings, read live from the TV. LG blocks changes from other apps. */
export function PictureSettings({ lg }: { lg: Partial<LgDevice> }) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const p = lg.picture ?? {}
  if (lg.status !== 'connected' || !Object.keys(p).length) return null
  const run = (action: 'openPicture' | 'closeSettings') => {
    setError(null)
    source.controlLg(action).then(() => setOpen(action === 'openPicture')).catch((e) => setError(e instanceof Error ? e.message : 'Failed'))
  }
  return (
    <section className={`card ${styles.card}`}>
      <div className={styles.head}>
        <span className="eyebrow"><SlidersHorizontal size={12} /> TV picture</span>
        <span className={styles.mode}>{lg.pictureMode ? nice(lg.pictureMode) : '—'}</span>
      </div>
      <div className={styles.grid}>
        {ROWS.filter(([k]) => p[k] !== undefined).map(([k, label, max]) => {
          const n = Number(p[k])
          return (
            <div key={k} className={styles.row}>
              <span className={styles.label}>{label}</span>
              {max && Number.isFinite(n) ? (
                <>
                  <span className={styles.bar} aria-hidden><span style={{ width: `${Math.min(100, (n / max) * 100)}%` }} /></span>
                  <span className={styles.val}>{n}</span>
                </>
              ) : (
                <span className={styles.text}>{nice(p[k])}</span>
              )}
            </div>
          )
        })}
      </div>
      <div className={styles.adjust}>
        <div className={styles.adjustText}>
          <strong><Sun size={13} /> Brightness and picture mode</strong>
          <span>{open
            ? 'The TV’s Picture menu is open. Use the arrows: up/down to pick a setting, left/right to change it. Values above update as you go.'
            : 'LG only allows changes in its own menu. This opens the Picture menu on the TV, and the arrows here work it.'}</span>
        </div>
        <div className={styles.adjustCtl}>
          {open ? <TvKeys onError={setError} /> : null}
          <div className={styles.adjustBtns}>
            <button type="button" className={`btn ${open ? '' : 'btn-primary'}`} onClick={() => run('openPicture')}><Sun size={14} /> {open ? 'Reopen' : 'Adjust on TV'}</button>
            {open && <button type="button" className="btn" onClick={() => run('closeSettings')}><X size={14} /> Close menu</button>}
          </div>
        </div>
      </div>
      {error && <p className={styles.error}>{error}</p>}
    </section>
  )
}
