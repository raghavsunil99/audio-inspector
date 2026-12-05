import { useEffect, useRef, useState } from 'react'
import { Camera, Info, Radar, Send, Sparkles, Square, X } from 'lucide-react'
import { source } from '../../services/source'
import type { Snapshot } from '../../types/audio'
import { ago, useNow } from '../../utils/time'
import styles from './Assistant.module.css'

interface Msg { role: 'user' | 'model'; text: string; actions?: string[]; error?: boolean }

const IDEAS = ['Why isn’t this Dolby Atmos?', 'Movie mode: night sound off, sub +4', 'Turn the TV off in 45 minutes', 'What is playing right now?']

/** Shrink a photo in the browser so only a small JPEG is sent. */
async function toJpeg(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('Could not open that image')); img.src = url })
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * scale)
    c.height = Math.round(img.height * scale)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.85).split(',')[1]
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function Assistant({ snap, hasKey, onOpenSettings }: { snap: Snapshot; hasKey: boolean | null; onOpenSettings: () => void }) {
  const now = useNow(5000)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [statsMsg, setStatsMsg] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }) }, [msgs, busy])

  const send = async (q: string) => {
    const question = q.trim()
    if (!question || busy) return
    const next: Msg[] = [...msgs, { role: 'user', text: question }]
    setMsgs(next)
    setText('')
    setBusy(true)
    try {
      const history = next.filter((m) => !m.error).map((m) => ({ role: m.role, text: m.text }))
      const r = await source.ask(history)
      setMsgs([...next, { role: 'model', text: r.text, actions: r.actions }])
    } catch (e) {
      setMsgs([...next, { role: 'model', text: e instanceof Error ? e.message : 'Something went wrong', error: true }])
    } finally {
      setBusy(false)
    }
  }

  const describe = (s: { videoBitrate: string | null; audioBitrate: string | null; resolution: string | null; frameRate: string | null }) =>
    [s.videoBitrate && `video ${s.videoBitrate}`, s.audioBitrate && `audio ${s.audioBitrate}`, s.resolution, s.frameRate].filter(Boolean).join(' · ')

  const fromTv = async () => {
    setReading(true)
    setStatsMsg(null)
    try {
      setStatsMsg(`Read from the TV screen: ${describe(await source.readStatsFromTv())}`)
    } catch (e) {
      setStatsMsg(e instanceof Error ? e.message : 'Could not read the TV screen')
    } finally {
      setReading(false)
    }
  }

  const onPhoto = async (f: File | undefined) => {
    if (!f) return
    setReading(true)
    setStatsMsg(null)
    try {
      const s = await source.readStats(await toJpeg(f), 'image/jpeg')
      const found = [s.videoBitrate && `video ${s.videoBitrate}`, s.audioBitrate && `audio ${s.audioBitrate}`, s.resolution, s.frameRate].filter(Boolean)
      setStatsMsg(`Read from the photo: ${found.join(' · ')}`)
      void describe
    } catch (e) {
      setStatsMsg(e instanceof Error ? e.message : 'Could not read the photo')
    } finally {
      setReading(false)
      if (file.current) file.current.value = ''
    }
  }

  const tvOk = snap.devices.lg.status === 'connected'

  return (
    <section className={`card ${styles.card}`}>
      <div className={styles.head}>
        <span className="eyebrow"><Sparkles size={12} /> Assistant · Gemini</span>
        {msgs.length > 0 && <button type="button" className={styles.clear} onClick={() => setMsgs([])}>Clear chat</button>}
      </div>

      {hasKey === false ? (
        <p className={styles.note}>Add your Gemini API key in <button type="button" className={styles.link} onClick={onOpenSettings}>Settings</button> to use the assistant and the photo reader.</p>
      ) : (
        <>
          {msgs.length === 0 ? (
            <div className={styles.ideas}>
              {IDEAS.map((i) => <button key={i} type="button" className={styles.idea} onClick={() => send(i)} disabled={busy}>{i}</button>)}
            </div>
          ) : (
            <div className={styles.log} ref={log} aria-live="polite">
              {msgs.map((m, i) => (
                <div key={i} className={`${styles.msg} ${m.role === 'user' ? styles.user : styles.model} ${m.error ? styles.err : ''}`}>
                  {m.text}
                  {m.actions && m.actions.length > 0 && (
                    <div className={styles.actions}>{m.actions.map((a, j) => <span key={j}>{a}</span>)}</div>
                  )}
                </div>
              ))}
              {busy && <div className={`${styles.msg} ${styles.model} ${styles.thinking}`}>Thinking…</div>}
            </div>
          )}
          <form className={styles.form} onSubmit={(e) => { e.preventDefault(); void send(text) }}>
            <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask, or tell it what to change" aria-label="Message" maxLength={500} />
            <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()} aria-label="Send"><Send size={14} /></button>
          </form>
        </>
      )}

      <div className={styles.stats}>
        <div className={styles.statsText}>
          <strong>Bitrate and resolution from the app’s stats overlay</strong>
          <span>
            Turn on the streaming app’s stats overlay (YouTube: Settings → Stats for nerds; Netflix: Info key). The app screenshots the TV and Gemini reads the numbers.
            {snap.statsWatchUntil ? ' Reading every 30 s.' : ''}
            {snap.screenStatsAt ? ` Last read ${ago(snap.screenStatsAt, now)}.` : ''}
          </span>
          {statsMsg && <span className={styles.statsMsg}>{statsMsg}</span>}
        </div>
        <div className={styles.statsBtns}>
          <button type="button" className="btn" disabled={!tvOk} onClick={() => source.controlLg('button', 'INFO').catch((e) => setStatsMsg(e instanceof Error ? e.message : 'Failed'))}
            title="Sends the remote’s Info key. Netflix shows its stats this way; other apps may not have a stats screen.">
            <Info size={14} /> Press Info on TV
          </button>
          <button type="button" className="btn btn-primary" disabled={hasKey === false || reading || !tvOk} onClick={fromTv}>
            <Radar size={14} /> {reading ? 'Reading…' : 'Read from TV screen'}
          </button>
          {snap.statsWatchUntil ? (
            <button type="button" className="btn" onClick={() => source.watchStats(false)}><Square size={12} /> Stop</button>
          ) : (
            <button type="button" className="btn" disabled={hasKey === false || !tvOk} onClick={() => source.watchStats(true).catch((e) => setStatsMsg(String(e)))}
              title="Re-read every 30 s for up to 30 minutes. Each reading is one Gemini request.">Keep reading</button>
          )}
          <button type="button" className="btn" disabled={hasKey === false || reading} onClick={() => file.current?.click()} aria-label="Read stats from a photo" title="Read stats from a photo">
            <Camera size={14} />
          </button>
          {snap.screenStatsAt && <button type="button" className="btn" onClick={() => source.clearStats()} aria-label="Clear photo reading"><X size={14} /></button>}
          <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
        </div>
      </div>
      <p className={styles.privacy}>Sent to Google when you use this: your message, the current device state, and any photo you choose. Nothing is sent otherwise.</p>
    </section>
  )
}
