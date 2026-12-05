import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff } from 'lucide-react'
import { source } from '../../services/source'
import styles from './SignalVisualizer.module.css'

/**
 * Real measurement from this device's microphone (Web Audio AnalyserNode).
 * This is acoustic room sound, NOT the HDMI/eARC signal. Off until the user starts it.
 */
export function SignalVisualizer() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [level, setLevel] = useState<number | null>(null)
  const stop = useRef<() => void>(() => {})

  useEffect(() => () => stop.current(), [])

  async function start() {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
      const ctx = new AudioContext()
      const src = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 4096
      analyser.smoothingTimeConstant = 0.78
      src.connect(analyser)
      const freq = new Float32Array(analyser.frequencyBinCount)
      const time = new Float32Array(analyser.fftSize)
      let raf = 0
      let lastLevel = 0

      const draw = () => {
        const c = canvas.current
        if (!c) return
        const dpr = window.devicePixelRatio || 1
        const w = c.clientWidth, h = c.clientHeight
        if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr }
        const g = c.getContext('2d')!
        g.setTransform(dpr, 0, 0, dpr, 0, 0)
        g.clearRect(0, 0, w, h)

        analyser.getFloatFrequencyData(freq)
        analyser.getFloatTimeDomainData(time)

        // log-spaced bands 30 Hz – 16 kHz
        const bands = Math.max(24, Math.floor(w / 9))
        const nyq = ctx.sampleRate / 2
        const grad = g.createLinearGradient(0, h, 0, 0)
        grad.addColorStop(0, 'rgba(139,157,255,0.15)')
        grad.addColorStop(1, 'rgba(139,157,255,0.95)')
        g.fillStyle = grad
        for (let i = 0; i < bands; i++) {
          const f0 = 30 * Math.pow(16000 / 30, i / bands)
          const f1 = 30 * Math.pow(16000 / 30, (i + 1) / bands)
          const b0 = Math.floor((f0 / nyq) * freq.length)
          const b1 = Math.max(b0 + 1, Math.floor((f1 / nyq) * freq.length))
          let max = -140
          for (let b = b0; b < b1; b++) max = Math.max(max, freq[b])
          const v = Math.min(1, Math.max(0, (max + 100) / 75))
          const bw = w / bands
          const bh = Math.max(2, v * (h - 4))
          g.beginPath()
          g.roundRect(i * bw + 1.5, h - bh, bw - 3, bh, 2)
          g.fill()
        }

        let sum = 0
        for (let i = 0; i < time.length; i++) sum += time[i] * time[i]
        const dbfs = 20 * Math.log10(Math.sqrt(sum / time.length) || 1e-9)
        const now = performance.now()
        if (now - lastLevel > 250) { setLevel(dbfs); lastLevel = now }
        raf = requestAnimationFrame(draw)
      }
      draw()
      setRunning(true)
      stop.current = () => {
        cancelAnimationFrame(raf)
        stream.getTracks().forEach((t) => t.stop())
        ctx.close()
        setRunning(false)
        setLevel(null)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Microphone unavailable')
    }
  }

  return (
    <section className={`card ${styles.card}`}>
      <div className={styles.head}>
        <div>
          <span className="eyebrow">Room microphone</span>
          <p className={styles.sub}>Measured acoustically by this {source.kind === 'phone' ? 'phone' : 'Mac'}’s microphone. This is not the eARC signal.</p>
        </div>
        <button className="btn" onClick={() => (running ? stop.current() : start())}>
          {running ? <><MicOff size={14} /> Stop</> : <><Mic size={14} /> Start</>}
        </button>
      </div>
      <div className={styles.stage}>
        <canvas ref={canvas} className={styles.canvas} />
        {!running && (
          <div className={styles.idle}>
            {error ?? 'Off. Start the microphone to see a live spectrum of the sound in the room.'}
          </div>
        )}
      </div>
      <div className={styles.foot}>
        <span>30 Hz</span>
        <span className={styles.level}>{level !== null ? `${level.toFixed(1)} dBFS (mic, uncalibrated)` : ''}</span>
        <span>16 kHz</span>
      </div>
    </section>
  )
}
