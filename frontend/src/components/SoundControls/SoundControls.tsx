import { useEffect, useRef, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { source } from '../../services/source'
import type { SonosControlKey, SonosDevice } from '../../types/audio'
import styles from './SoundControls.module.css'

type Send = (key: SonosControlKey, value: number | boolean) => void

const signed = (v: number) => (v > 0 ? `+${v}` : `${v}`)

interface SliderProps {
  label: string
  k: SonosControlKey
  value: number | null | undefined
  min: number
  max: number
  send: Send
  disabled: boolean
  format?: (v: number) => string
  big?: boolean
}

/** Slider that shows the user's value while dragging, then follows the device again. */
function Slider({ label, k, value, min, max, send, disabled, format = signed, big }: SliderProps) {
  const [local, setLocal] = useState<number | null>(null)
  const sendTimer = useRef<number | undefined>(undefined)
  const holdTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => { window.clearTimeout(sendTimer.current); window.clearTimeout(holdTimer.current) }, [])

  if (value === null || value === undefined) return null // this model doesn't report it
  const shown = local ?? value
  const change = (v: number) => {
    setLocal(v)
    window.clearTimeout(sendTimer.current)
    sendTimer.current = window.setTimeout(() => send(k, v), 180)
    window.clearTimeout(holdTimer.current)
    holdTimer.current = window.setTimeout(() => setLocal(null), 2500)
  }
  return (
    <label className={`${styles.slider} ${big ? styles.big : ''}`}>
      <span className={styles.sliderLabel}>{label}</span>
      <input type="range" min={min} max={max} step={1} value={shown} disabled={disabled}
        onChange={(e) => change(Number(e.target.value))} aria-valuetext={format(shown)} />
      <span className={styles.sliderValue}>{format(shown)}</span>
    </label>
  )
}

function Toggle({ label, k, value, send, disabled }: { label: string; k: SonosControlKey; value: boolean | null | undefined; send: Send; disabled: boolean }) {
  if (value === null || value === undefined) return null
  return (
    <button type="button" role="switch" aria-checked={value} disabled={disabled}
      className={`${styles.toggle} ${value ? styles.on : ''}`} onClick={() => send(k, !value)}>
      <span className={styles.knob} aria-hidden />
      {label}
    </button>
  )
}

/** Sonos sound settings. Commands are sent only when the user changes a control. */
export function SoundControls({ sonos }: { sonos: Partial<SonosDevice> }) {
  const [error, setError] = useState<string | null>(null)
  const s = sonos.sound ?? {}
  const x = sonos.extras ?? {}
  const off = sonos.status !== 'connected'
  const hasSub = (sonos.system ?? []).some((sp) => sp.role === 'sub')
  const hasSurrounds = (sonos.system ?? []).some((sp) => sp.role === 'surround-left' || sp.role === 'surround-right')

  const send: Send = (key, value) => {
    setError(null)
    source.controlSonos(key, value).catch((e) => setError(e instanceof Error ? e.message : 'Command failed'))
  }

  return (
    <section className={`card ${styles.card}`}>
      <div className={styles.head}>
        <span className="eyebrow">Sound controls</span>
        <span className={styles.target}>{off ? 'Sonos not connected' : `${sonos.model ?? 'Sonos'} · ${sonos.name ?? ''}`}</span>
      </div>

      <div className={styles.volume}>
        <button type="button" className={`${styles.mute} ${s.muted ? styles.muted : ''}`} disabled={off || s.muted === null || s.muted === undefined}
          onClick={() => send('muted', !s.muted)} aria-label={s.muted ? 'Unmute' : 'Mute'} aria-pressed={!!s.muted}>
          {s.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
        <Slider label="Volume" k="volume" value={s.volume} min={0} max={100} send={send} disabled={off} format={(v) => `${v}`} big />
      </div>

      <div className={styles.toggles}>
        <Toggle label="Night sound" k="nightMode" value={x.nightMode} send={send} disabled={off} />
        <Toggle label="Speech enhancement" k="speechEnhancement" value={x.speechEnhancement} send={send} disabled={off} />
        <Toggle label="Loudness" k="loudness" value={s.loudness} send={send} disabled={off} />
        {hasSub && <Toggle label="Sub" k="subEnabled" value={x.subEnabled} send={send} disabled={off} />}
        {hasSurrounds && <Toggle label="Surrounds" k="surroundEnabled" value={x.surroundEnabled} send={send} disabled={off} />}
      </div>

      <div className={styles.levels}>
        {hasSub && <Slider label="Sub level" k="subGain" value={s.subGain} min={-15} max={15} send={send} disabled={off || x.subEnabled === false} />}
        {hasSurrounds && <Slider label="Surround level" k="surroundLevel" value={s.surroundLevel} min={-15} max={15} send={send} disabled={off || x.surroundEnabled === false} />}
        <Slider label="Height level" k="heightLevel" value={s.heightLevel} min={-10} max={10} send={send} disabled={off} />
        <Slider label="Bass" k="bass" value={s.bass} min={-10} max={10} send={send} disabled={off} />
        <Slider label="Treble" k="treble" value={s.treble} min={-10} max={10} send={send} disabled={off} />
      </div>

      {error && <p className={styles.error}>{error}</p>}
    </section>
  )
}
