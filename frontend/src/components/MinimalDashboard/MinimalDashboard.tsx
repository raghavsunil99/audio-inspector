import { useEffect, useRef, useState } from 'react'
import { MonitorOff, MonitorUp, Moon, MoonStar, Power, Sun, Volume2, VolumeX, X } from 'lucide-react'
import { source } from '../../services/source'
import type { Snapshot } from '../../types/audio'
import { AudioFormatHero } from '../AudioFormatHero/AudioFormatHero'
import { TvKeys } from '../TvKeys/TvKeys'
import styles from './MinimalDashboard.module.css'

/** Minimal layout: the format, plus the handful of controls used while watching. */
export function MinimalDashboard({ snap }: { snap: Snapshot }) {
  const [error, setError] = useState<string | null>(null)
  const [vol, setVol] = useState<number | null>(null)
  const [pictureOpen, setPictureOpen] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const hold = useRef<number | undefined>(undefined)
  useEffect(() => () => { window.clearTimeout(timer.current); window.clearTimeout(hold.current) }, [])

  const demo = snap.mode === 'demo'
  const so = snap.devices.sonos, lg = snap.devices.lg
  const sOk = so.status === 'connected' && !demo
  const tvOk = lg.status === 'connected' && !demo
  const s = so.sound ?? {}, x = so.extras ?? {}
  const shownVol = vol ?? s.volume ?? 0
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : 'Failed')
  const sonos = (k: Parameters<typeof source.controlSonos>[0], v: number | boolean) => { setError(null); source.controlSonos(k, v).catch(fail) }
  const tv = (a: Parameters<typeof source.controlLg>[0]) => { setError(null); return source.controlLg(a).catch(fail) }

  const onVol = (v: number) => {
    setVol(v)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => sonos('volume', v), 180)
    window.clearTimeout(hold.current)
    hold.current = window.setTimeout(() => setVol(null), 2500)
  }
  const sleepLeft = snap.sleep ? Math.max(0, Math.round((snap.sleep.endsAt - Date.now() / 1000) / 60)) : null

  return (
    <main className={styles.main}>
      <AudioFormatHero snap={snap} />
      <section className={`card ${styles.bar}`}>
        <div className={styles.volume}>
          <button type="button" className={`${styles.icon} ${s.muted ? styles.alert : ''}`} disabled={!sOk} onClick={() => sonos('muted', !s.muted)} aria-label={s.muted ? 'Unmute' : 'Mute'}>
            {s.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <input type="range" min={0} max={100} value={shownVol} disabled={!sOk} onChange={(e) => onVol(Number(e.target.value))} aria-label="Volume" />
          <span className={styles.vol}>{sOk ? shownVol : '—'}</span>
        </div>
        <div className={styles.chips}>
          <button type="button" className={`${styles.chip} ${x.nightMode ? styles.on : ''}`} disabled={!sOk} onClick={() => sonos('nightMode', !x.nightMode)} aria-pressed={!!x.nightMode}><Moon size={14} /> Night</button>
          <button type="button" className={`${styles.chip} ${x.speechEnhancement ? styles.on : ''}`} disabled={!sOk} onClick={() => sonos('speechEnhancement', !x.speechEnhancement)} aria-pressed={!!x.speechEnhancement}>Speech</button>
          <span className={styles.sep} />
          <button type="button" className={`${styles.chip} ${pictureOpen ? styles.on : ''}`} disabled={!tvOk}
            onClick={() => tv(pictureOpen ? 'closeSettings' : 'openPicture').then(() => setPictureOpen(!pictureOpen))}>
            {pictureOpen ? <X size={14} /> : <Sun size={14} />} {pictureOpen ? 'Close' : 'Brightness'}
          </button>
          <button type="button" className={styles.chip} disabled={!tvOk} onClick={() => tv(lg.power === 'Screen Off' ? 'screenOn' : 'screenOff')}>
            {lg.power === 'Screen Off' ? <MonitorUp size={14} /> : <MonitorOff size={14} />} Screen
          </button>
          {snap.sleep ? (
            <button type="button" className={`${styles.chip} ${styles.on}`} disabled={demo} onClick={() => source.cancelSleep().catch(fail)} title="Cancel sleep timer"><MoonStar size={14} /> {sleepLeft} min · cancel</button>
          ) : (
            <button type="button" className={styles.chip} disabled={!tvOk} onClick={() => source.startSleep(60, 'tv-off', true).catch(fail)} title="Turn the TV off in 60 minutes"><MoonStar size={14} /> Sleep 60</button>
          )}
          {!tvOk && lg.canPowerOn && !demo && (
            <button type="button" className={styles.chip} onClick={() => tv('powerOn')}><Power size={14} /> TV on</button>
          )}
        </div>
        {pictureOpen && (
          <div className={styles.picture}>
            <TvKeys onError={setError} />
            <span>Picture menu open on the TV. Up/down picks a setting, left/right changes it.{lg.picture?.backlight ? ` OLED brightness now ${lg.picture.backlight}.` : ''}</span>
          </div>
        )}
        {error && <p className={styles.error}>{error}</p>}
      </section>
    </main>
  )
}
