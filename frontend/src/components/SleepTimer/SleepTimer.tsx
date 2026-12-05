import { useState } from 'react'
import { MoonStar, Plus, X } from 'lucide-react'
import { source } from '../../services/source'
import type { SleepAction, Snapshot } from '../../types/audio'
import { useNow } from '../../utils/time'
import styles from './SleepTimer.module.css'

const CHOICES = [15, 30, 45, 60, 90, 120]

function left(sec: number) {
  const s = Math.max(0, Math.round(sec))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

export function SleepTimer({ snap }: { snap: Snapshot }) {
  const now = useNow()
  const [action, setAction] = useState<SleepAction>('tv-off')
  const [fade, setFade] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const t = snap.sleep
  const tvOk = snap.devices.lg.status === 'connected'

  const run = (p: Promise<void>) => { setError(null); p.catch((e) => setError(e instanceof Error ? e.message : 'Failed')) }

  return (
    <section className={`card ${styles.card}`}>
      <div className={styles.head}>
        <span className="eyebrow"><MoonStar size={12} /> Sleep timer</span>
        {source.kind === 'phone' && <span className={styles.hint}>Keep the app open until it ends</span>}
      </div>
      {t ? (
        <div className={styles.running}>
          <div className={styles.count}>{left(t.endsAt - now)}</div>
          <div className={styles.what}>
            then {t.action === 'tv-off' ? 'turn the TV off' : 'turn the screen off'}
            {t.fade ? ', fading the volume over the last 30 s' : ''}
          </div>
          <div className={styles.actions}>
            <button type="button" className="btn" onClick={() => run(source.extendSleep(15))}><Plus size={13} /> 15 min</button>
            <button type="button" className="btn" onClick={() => run(source.cancelSleep())}><X size={13} /> Cancel</button>
          </div>
        </div>
      ) : (
        <>
          <div className={styles.choices}>
            {CHOICES.map((m) => (
              <button key={m} type="button" className="btn" disabled={!tvOk} onClick={() => run(source.startSleep(m, action, fade && action === 'tv-off'))}>
                {m < 60 ? `${m} min` : `${m / 60} h${m % 60 ? ` ${m % 60}` : ''}`}
              </button>
            ))}
          </div>
          <div className={styles.options}>
            <select className="input" value={action} onChange={(e) => setAction(e.target.value as SleepAction)} aria-label="When the timer ends">
              <option value="tv-off">Turn TV off</option>
              <option value="screen-off">Turn screen off (sound keeps playing)</option>
            </select>
            {action === 'tv-off' && (
              <label className={styles.check}><input type="checkbox" checked={fade} onChange={(e) => setFade(e.target.checked)} /> Fade out the volume first</label>
            )}
          </div>
          {!tvOk && <p className={styles.hint}>Needs the TV connection.</p>}
        </>
      )}
      {error && <p className={styles.error}>{error}</p>}
    </section>
  )
}
