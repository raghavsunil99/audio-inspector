import { useEffect, useState } from 'react'
import { Radar, Link2, Unlink, Save, FlaskConical } from 'lucide-react'
import { source } from '../../services/source'
import type { DiscoverResult, Settings as S, Snapshot } from '../../types/audio'
import { AutomationsSettings } from '../../components/Automations/AutomationsSettings'
import { SpeedChecklist } from '../../components/SpeedChecklist/SpeedChecklist'
import styles from './Settings.module.css'

interface Props {
  snap: Snapshot | null
  demo: boolean
  onDemo: (on: boolean) => void
  theme: string
  onTheme: (t: string) => void
  layout: 'full' | 'minimal'
  onLayout: (l: 'full' | 'minimal') => void
}

export function Settings({ snap, demo, onDemo, theme, onTheme, layout, onLayout }: Props) {
  const [settings, setSettings] = useState<S | null>(null)
  const [found, setFound] = useState<DiscoverResult | null>(null)
  const [scanning, setScanning] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [sonosIp, setSonosIp] = useState('')
  const [lgIp, setLgIp] = useState('')
  const [interval, setIntervalVal] = useState(1.5)
  const [pairing, setPairing] = useState(false)
  const [gKey, setGKey] = useState('')
  const [models, setModels] = useState<string[]>([])

  useEffect(() => {
    source.settings().then((s) => {
      setSettings(s)
      setSonosIp(s.sonos_ip ?? '')
      setLgIp(s.lg_ip ?? '')
      setIntervalVal(s.poll_interval)
    }).catch(() => setMsg('Backend not reachable. Is it running?'))
  }, [])

  const save = async (patch: Partial<S>, note = 'Saved') => {
    try {
      const s = await source.saveSettings(patch)
      setSettings(s)
      setMsg(note)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Save failed')
    }
  }

  const scan = async () => {
    setScanning(true)
    setMsg(null)
    try { setFound(await source.discover()) } catch (e) { setMsg(String(e)) } finally { setScanning(false) }
  }

  const pair = async () => {
    if (!lgIp) return setMsg('Enter the TV IP first (or scan)')
    setPairing(true)
    setMsg('Accept the “Audio Inspector” prompt on your TV…')
    try {
      setSettings(await source.pairLg(lgIp))
      setMsg('Paired with TV')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Pairing failed')
    } finally { setPairing(false) }
  }

  const sonos = snap?.devices.sonos
  const lg = snap?.devices.lg

  return (
    <main className={styles.main}>
      <h1 className={styles.h1}>Settings <span className={styles.host}>{source.kind === 'phone' ? 'Phone · direct to devices' : 'Mac · local server'}</span></h1>
      {msg && <div className={styles.msg}>{msg}</div>}

      <section className={`card ${styles.section}`}>
        <div className={styles.secHead}>
          <div><h2>Device discovery</h2><p>Finds Sonos (UPnP) and LG webOS (SSDP) devices on your local network.</p></div>
          <button className="btn" onClick={scan} disabled={scanning}><Radar size={14} /> {scanning ? 'Scanning…' : 'Scan network'}</button>
        </div>
        {found && (
          <div className={styles.found}>
            {found.sonos.map((d) => (
              <div key={d.ip} className={styles.foundRow}>
                <span><strong>{d.model}</strong> · {d.name} <code>{d.ip}</code> {d.soundbar ? '· soundbar' : ''}</span>
                <button className="btn" onClick={() => { setSonosIp(d.ip); save({ sonos_ip: d.ip }, `Using ${d.name}`) }}>Use</button>
              </div>
            ))}
            {found.lg.map((d) => (
              <div key={d.ip} className={styles.foundRow}>
                <span><strong>LG webOS TV</strong> <code>{d.ip}</code> {d.server ?? ''}</span>
                <button className="btn" onClick={() => { setLgIp(d.ip); save({ lg_ip: d.ip }, 'TV IP set') }}>Use</button>
              </div>
            ))}
            {!found.sonos.length && !found.lg.length && <p className={styles.dim}>Nothing found.</p>}
          </div>
        )}
      </section>

      <section className={`card ${styles.section}`}>
        <h2>Sonos soundbar</h2>
        <p>Status: <b>{sonos?.status ?? 'unknown'}</b>{sonos?.ip ? ` · ${sonos.name} at ${sonos.ip}` : ''}</p>
        <div className={styles.field}>
          <label htmlFor="sip">Manual IP (leave empty to auto-discover)</label>
          <div className={styles.inline}>
            <input id="sip" className="input" placeholder="auto" value={sonosIp} onChange={(e) => setSonosIp(e.target.value)} />
            <button className="btn" onClick={() => save({ sonos_ip: sonosIp || null })}><Save size={14} /> Save</button>
          </div>
        </div>
      </section>

      <section className={`card ${styles.section}`}>
        <h2>LG TV</h2>
        <p>Status: <b>{lg?.status ?? 'unknown'}</b> · {settings?.lg_paired ? 'paired' : 'not paired'}. Commands are sent to the TV only when you press a control. Re-pair after an update that adds controls.{source.kind === 'phone' ? ' The phone pairs separately from the Mac.' : ''}</p>
        <div className={styles.field}>
          <label htmlFor="lip">TV IP</label>
          <div className={styles.inline}>
            <input id="lip" className="input" placeholder="auto" value={lgIp} onChange={(e) => setLgIp(e.target.value)} />
            <button className="btn" onClick={() => save({ lg_ip: lgIp || null })}><Save size={14} /> Save</button>
            <button className="btn btn-primary" onClick={pair} disabled={pairing}><Link2 size={14} /> {pairing ? 'Waiting for TV…' : settings?.lg_paired ? 'Re-pair' : 'Pair'}</button>
            {settings?.lg_paired && <button className="btn" onClick={async () => setSettings(await source.forgetLg())}><Unlink size={14} /> Forget</button>}
          </div>
        </div>
        <label className={styles.check}>
          <input type="checkbox" checked={settings?.lg_enabled ?? true} onChange={(e) => save({ lg_enabled: e.target.checked })} />
          Use LG TV as an information source
        </label>
      </section>

      <section className={`card ${styles.section}`}>
        <h2>Monitoring</h2>
        <div className={styles.field}>
          <label htmlFor="iv">Sonos refresh interval: {interval.toFixed(1)} s</label>
          <input id="iv" type="range" min={0.5} max={10} step={0.5} value={interval}
            onChange={(e) => setIntervalVal(Number(e.target.value))}
            onMouseUp={() => save({ poll_interval: interval })}
            onKeyUp={() => save({ poll_interval: interval })}
            onTouchEnd={() => save({ poll_interval: interval })} />
        </div>
        <div className={styles.field}>
          <label>Theme</label>
          <div className={styles.inline}>
            {[['dark', 'Dark'], ['oled', 'OLED black']].map(([k, l]) => (
              <button key={k} className={`btn ${theme === k ? 'btn-primary' : ''}`} onClick={() => onTheme(k)}>{l}</button>
            ))}
          </div>
        </div>
        <div className={styles.field}>
          <label>Dashboard layout</label>
          <div className={styles.inline}>
            {([['full', 'Full'], ['minimal', 'Minimal']] as const).map(([k, l]) => (
              <button key={k} className={`btn ${layout === k ? 'btn-primary' : ''}`} onClick={() => onLayout(k)}>{l}</button>
            ))}
          </div>
          <span className={styles.dim}>Minimal shows the audio format with volume, night sound, speech, brightness, screen and sleep. Switch any time with the button in the top bar.</span>
        </div>
        <label className={styles.check}>
          <input type="checkbox" checked={demo} onChange={(e) => onDemo(e.target.checked)} />
          <FlaskConical size={14} /> Demo mode: show simulated formats, clearly labelled. Live data is hidden while it's on.
        </label>
      </section>

      <section className={`card ${styles.section}`}>
        <h2>Gemini assistant</h2>
        <p>
          Status: <b>{settings?.gemini_has_key ? 'key saved' : 'no key'}</b>. The key is stored only on this {source.kind === 'phone' ? 'phone' : 'Mac'} and is never shown again.
          Get one at aistudio.google.com. When you use the assistant, your message, the device state and any photo you pick are sent to Google.
        </p>
        <div className={styles.field}>
          <label htmlFor="gkey">API key</label>
          <div className={styles.inline}>
            <input id="gkey" className="input" type="password" autoComplete="off" placeholder={settings?.gemini_has_key ? 'Saved. Paste a new key to replace it' : 'Paste your key'}
              value={gKey} onChange={(e) => setGKey(e.target.value)} />
            <button className="btn btn-primary" disabled={!gKey.trim()} onClick={async () => { await save({ gemini_key: gKey.trim() }, 'Gemini key saved'); setGKey('') }}><Save size={14} /> Save key</button>
            {settings?.gemini_has_key && <button className="btn" onClick={() => { setModels([]); void save({ gemini_key: '' }, 'Gemini key removed') }}><Unlink size={14} /> Remove</button>}
          </div>
        </div>
        {settings?.gemini_has_key && (
          <div className={styles.field}>
            <label htmlFor="gmodel">Model</label>
            <div className={styles.inline}>
              <select id="gmodel" className="input" value={settings.gemini_model} onChange={(e) => save({ gemini_model: e.target.value }, 'Model saved')}>
                {[...new Set([settings.gemini_model, ...models])].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <button className="btn" onClick={() => source.geminiModels().then((m) => { setModels(m); setMsg(`${m.length} models available for your key`) }).catch((e) => setMsg(e instanceof Error ? e.message : 'Could not list models'))}>Check key and list models</button>
            </div>
          </div>
        )}
      </section>

      {!demo && <AutomationsSettings snap={snap} />}

      {!demo && <SpeedChecklist snap={snap} />}

      <section className={`card ${styles.section}`}>
        <h2>Hardware integration status</h2>
        <table className={styles.table}>
          <thead><tr><th>Information</th><th>Source</th><th>Status</th></tr></thead>
          <tbody>
            <tr><td>Audio format (Atmos / DD+ / TrueHD / PCM / DTS)</td><td>Sonos UPnP · HTAudioIn</td><td className={styles.ok}>Supported</td></tr>
            <tr><td>Channel layout (2.0 / 5.1 / 7.1)</td><td>Sonos format code</td><td className={styles.ok}>Supported (not for Atmos)</td></tr>
            <tr><td>Codec name</td><td>Derived from format</td><td className={styles.ok}>Derived</td></tr>
            <tr><td>TV sound output, app, power, volume</td><td>LG webOS SSAP</td><td className={styles.ok}>Supported</td></tr>
            <tr><td>Audio and video bitrate</td><td>Photo of the TV’s stats screen, read by Gemini</td><td className={styles.no}>Not exposed by devices. Photo reading only where the app has a stats screen</td></tr>
            <tr><td>Gemini assistant</td><td>Google Gemini API (your key)</td><td className={styles.ok}>Supported with a key</td></tr>
            <tr><td>Sample rate · bit depth</td><td>—</td><td className={styles.no}>Not exposed</td></tr>
            <tr><td>DTS:X · DTS-HD MA</td><td>—</td><td className={styles.no}>Arc decodes the DTS core only</td></tr>
            <tr><td>ARC vs eARC distinction</td><td>LG</td><td className={styles.no}>Reported as one output</td></tr>
            <tr><td>HDR / Dolby Vision</td><td>LG picture mode</td><td className={styles.ok}>Inferred</td></tr>
            <tr><td>Video resolution · frame rate</td><td>—</td><td className={styles.no}>Not exposed by webOS</td></tr>
            <tr><td>Video bitrate</td><td>—</td><td className={styles.no}>Stays inside the streaming app</td></tr>
            <tr><td>Stream download rate (whole TV, 30–60 s average)</td><td>LG Developer Mode shell · network counters (Mac only)</td><td className={styles.ok}>Measured. Close to video + audio bitrate, not the same thing</td></tr>
            <tr><td>Decoder stats (codec, resolution, audio bitrate) in Developer Mode</td><td>—</td><td className={styles.no}>Root-only on the TV; the dev-mode shell can’t read them</td></tr>
            <tr><td>Sonos sound controls (volume, night sound, levels…)</td><td>Sonos UPnP</td><td className={styles.ok}>Supported</td></tr>
            <tr><td>Brightness and picture mode</td><td>TV’s own Picture menu, opened by the app</td><td className={styles.ok}>Adjusted in the TV menu with the app’s arrow keys</td></tr>
            <tr><td>TV controls (apps, inputs, remote keys, power, screen)</td><td>LG webOS SSAP</td><td className={styles.ok}>Supported after pairing</td></tr>
            <tr><td>Title or artwork of what’s playing</td><td>—</td><td className={styles.no}>Not exposed; the app’s icon is shown</td></tr>
            <tr><td>Speaker system (sub, surrounds)</td><td>Sonos topology</td><td className={styles.ok}>Supported</td></tr>
            <tr><td>Signal waveform / spectrum</td><td>{source.kind === 'phone' ? 'Phone' : 'Mac'} mic (room)</td><td className={styles.ok}>Acoustic only, opt-in</td></tr>
          </tbody>
        </table>
      </section>
    </main>
  )
}
