import { useEffect, useMemo, useState } from 'react'
import { Moon, Plus, Trash2, Wand2, Pencil, Play, Volume2 } from 'lucide-react'
import { source } from '../../services/source'
import { PRESET_KEYS, PRESET_LABELS, PRESET_RANGES } from '../../../../engine/automations'
import type { Automations, Preset, PresetKey, Snapshot } from '../../types/audio'
import { AppIcon } from '../TvControls/AppIcon'
import styles from './Automations.module.css'

type Values = Partial<Record<PresetKey, number | boolean | null>>

function currentValues(snap: Snapshot | null): Values {
  const s = snap?.devices.sonos
  if (!s || s.status !== 'connected') return {}
  const x = s.extras ?? {}, v = s.sound ?? {}
  return {
    speechEnhancement: x.speechEnhancement ?? null, loudness: v.loudness ?? null,
    subEnabled: x.subEnabled ?? null, subGain: v.subGain ?? null,
    surroundEnabled: x.surroundEnabled ?? null, surroundLevel: v.surroundLevel ?? null,
    heightLevel: v.heightLevel ?? null, bass: v.bass ?? null, treble: v.treble ?? null,
  }
}

const fmt = (k: PresetKey, v: number | boolean) =>
  typeof v === 'boolean' ? `${PRESET_LABELS[k]} ${v ? 'on' : 'off'}` : `${PRESET_LABELS[k]} ${v > 0 ? `+${v}` : v}`

export function AutomationsSettings({ snap }: { snap: Snapshot | null }) {
  const [auto, setAuto] = useState<Automations | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [editing, setEditing] = useState<Preset | null>(null)
  const [adding, setAdding] = useState('')

  useEffect(() => { source.automations().then(setAuto).catch((e) => setMsg(String(e))) }, [])

  const lg = snap?.devices.lg
  const apps = lg?.apps ?? []
  const values = useMemo(() => currentValues(snap), [snap])
  const supported = PRESET_KEYS.filter((k) => values[k] !== null && values[k] !== undefined)

  const save = async (next: Automations, note?: string) => {
    try {
      setAuto(await source.saveAutomations(next))
      setMsg(note ?? null)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Save failed')
    }
  }

  if (!auto) return <section className={`card ${styles.section}`}><h2>Automations</h2><p>{msg ?? 'Loading…'}</p></section>

  const startPreset = () => {
    const app = apps.find((a) => a.id === adding)
    if (!app) return
    setEditing({ appId: app.id, title: app.title, enabled: true, settings: {} })
    setAdding('')
  }
  const savePreset = (p: Preset) => {
    const others = auto.presets.filter((x) => x.appId !== p.appId)
    void save({ ...auto, presets: [...others, p] }, `Saved ${p.title} preset`)
    setEditing(null)
  }
  const applyNow = (appId: string) => {
    source.applyPreset(appId).then(() => setMsg('Applied')).catch((e) => setMsg(e instanceof Error ? e.message : 'Failed'))
  }
  const available = apps.filter((a) => !auto.presets.some((p) => p.appId === a.id))

  return (
    <section className={`card ${styles.section}`}>
      <h2>Automations</h2>
      <p>Runs on this {source.kind === 'phone' ? 'phone only while the app is open' : 'Mac while the server is running and the Mac is awake'}. Mute is never changed automatically; volume only by levelling below, if you turn it on.</p>
      {msg && <div className={styles.msg}>{msg}</div>}

      <label className={styles.check}>
        <input type="checkbox" checked={auto.enabled} onChange={(e) => save({ ...auto, enabled: e.target.checked })} />
        Run automations on this {source.kind === 'phone' ? 'phone' : 'Mac'}
      </label>
      <p className={styles.hint}>Turn this on for one device only, so the Mac and phone don’t both change settings.</p>

      <div className={styles.block}>
        <h3><Moon size={15} /> Night sound schedule</h3>
        <div className={styles.inline}>
          <label className={styles.check}>
            <input type="checkbox" checked={auto.night.enabled} onChange={(e) => save({ ...auto, night: { ...auto.night, enabled: e.target.checked } })} />
            Turn night sound on from
          </label>
          <input type="time" className="input" value={auto.night.start} aria-label="Start time"
            onChange={(e) => e.target.value && save({ ...auto, night: { ...auto.night, start: e.target.value } })} />
          <span>to</span>
          <input type="time" className="input" value={auto.night.end} aria-label="End time"
            onChange={(e) => e.target.value && save({ ...auto, night: { ...auto.night, end: e.target.value } })} />
        </div>
        <p className={styles.hint}>Switches at the start and end times only, so you can still change it by hand in between.</p>
      </div>

      <div className={styles.block}>
        <h3><Volume2 size={15} /> Volume levelling between apps</h3>
        <label className={styles.check}>
          <input type="checkbox" checked={auto.volume.enabled} onChange={(e) => save({ ...auto, volume: { ...auto.volume, enabled: e.target.checked } })} />
          Return each app to the volume you last used in it
        </label>
        <div className={styles.inline}>
          <span className={styles.capLabel}>Never set the volume above</span>
          <input type="range" min={5} max={100} step={1} value={auto.volume.max} className={styles.cap}
            onChange={(e) => setAuto({ ...auto, volume: { ...auto.volume, max: Number(e.target.value) } })}
            onMouseUp={() => save(auto)} onTouchEnd={() => save(auto)} onKeyUp={() => save(auto)} aria-label="Volume cap" />
          <span className={styles.capVal}>{auto.volume.max}</span>
        </div>
        <p className={styles.hint}>An app’s volume is learned when you leave it. Volumes above the cap are brought down to it.</p>
        {Object.keys(snap?.automation?.volumes ?? {}).length > 0 && (
          <ul className={styles.list}>
            {Object.entries(snap?.automation?.volumes ?? {}).map(([id, v]) => {
              const app = apps.find((a) => a.id === id)
              return (
                <li key={id}>
                  <AppIcon url={app?.icon} title={app?.title ?? id} size={28} />
                  <div className={styles.meta}><strong>{app?.title ?? id}</strong></div>
                  <span className={styles.capVal}>{Math.min(v, auto.volume.max)}{v > auto.volume.max ? ` (learned ${v})` : ''}</span>
                  <button type="button" className="btn" onClick={() => source.forgetVolume(id)} aria-label={`Forget ${app?.title ?? id} volume`}><Trash2 size={13} /></button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className={styles.block}>
        <h3><Wand2 size={15} /> Per-app sound presets</h3>
        <p className={styles.hint}>Applied when the app opens on the TV. HDMI inputs work too.</p>

        {auto.presets.length === 0 && !editing && <p className={styles.empty}>No presets yet.</p>}
        <ul className={styles.list}>
          {auto.presets.map((p) => {
            const app = apps.find((a) => a.id === p.appId)
            const onNow = lg?.appId === p.appId
            const summary = Object.entries(p.settings).map(([k, v]) => fmt(k as PresetKey, v as number | boolean)).join(' · ')
            return (
              <li key={p.appId}>
                <AppIcon url={app?.icon} title={p.title} size={36} />
                <div className={styles.meta}>
                  <strong>{p.title}{onNow && <span className={styles.now}>on TV now</span>}</strong>
                  <span>{summary || 'No settings ticked'}</span>
                </div>
                <label className={styles.switch} title="Preset on/off">
                  <input type="checkbox" checked={p.enabled}
                    onChange={(e) => save({ ...auto, presets: auto.presets.map((x) => x.appId === p.appId ? { ...x, enabled: e.target.checked } : x) })} />
                </label>
                <button type="button" className="btn" disabled={!onNow || !p.enabled || !auto.enabled} onClick={() => applyNow(p.appId)}
                  title={onNow ? 'Apply this preset now' : 'Available while this app is on the TV'}><Play size={13} /> Apply now</button>
                <button type="button" className="btn" onClick={() => setEditing({ ...p, settings: { ...p.settings } })} aria-label={`Edit ${p.title}`}><Pencil size={13} /></button>
                <button type="button" className="btn" onClick={() => save({ ...auto, presets: auto.presets.filter((x) => x.appId !== p.appId) }, `Removed ${p.title} preset`)} aria-label={`Remove ${p.title}`}><Trash2 size={13} /></button>
              </li>
            )
          })}
        </ul>

        {editing ? (
          <PresetEditor preset={editing} supported={supported} values={values} onSave={savePreset} onCancel={() => setEditing(null)} />
        ) : (
          <div className={styles.inline}>
            <select className="input" value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="App for new preset" disabled={!available.length}>
              <option value="">{available.length ? 'Choose an app…' : apps.length ? 'Every app has a preset' : 'Connect the TV to list apps'}</option>
              {available.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
            </select>
            <button type="button" className="btn" disabled={!adding} onClick={startPreset}><Plus size={13} /> Add preset</button>
          </div>
        )}

        <label className={styles.check}>
          <input type="checkbox" checked={auto.restoreOnLeave} onChange={(e) => save({ ...auto, restoreOnLeave: e.target.checked })} />
          Restore previous settings when leaving a preset app (settings you changed by hand are kept)
        </label>
      </div>
    </section>
  )
}

function PresetEditor({ preset, supported, values, onSave, onCancel }: {
  preset: Preset; supported: PresetKey[]; values: Values; onSave: (p: Preset) => void; onCancel: () => void
}) {
  const [p, setP] = useState(preset)
  const keys = supported.length ? supported : PRESET_KEYS
  const set = (k: PresetKey, v: number | boolean | undefined) => {
    const settings = { ...p.settings }
    if (v === undefined) delete settings[k]
    else settings[k] = v
    setP({ ...p, settings })
  }
  const useCurrent = () => {
    const settings: Preset['settings'] = {}
    for (const k of supported) {
      const v = values[k]
      if (v !== null && v !== undefined) settings[k] = v
    }
    setP({ ...p, settings })
  }
  return (
    <div className={styles.editor}>
      <div className={styles.editorHead}>
        <strong>{p.title} preset</strong>
        <button type="button" className="btn" onClick={useCurrent} disabled={!supported.length}>Use current settings</button>
      </div>
      {keys.map((k) => {
        const on = k in p.settings
        const range = PRESET_RANGES[k]
        const current = values[k]
        const val = p.settings[k] ?? (current ?? (range ? 0 : false))
        return (
          <div key={k} className={`${styles.row} ${on ? '' : styles.off}`}>
            <label className={styles.check}>
              <input type="checkbox" checked={on} onChange={(e) => set(k, e.target.checked ? (val as number | boolean) : undefined)} />
              {PRESET_LABELS[k]}
            </label>
            {range ? (
              <>
                <input type="range" min={range[0]} max={range[1]} step={1} value={val as number} disabled={!on}
                  onChange={(e) => set(k, Number(e.target.value))} aria-label={PRESET_LABELS[k]} />
                <span className={styles.val}>{(val as number) > 0 ? `+${val}` : val}</span>
              </>
            ) : (
              <select className="input" value={val ? 'on' : 'off'} disabled={!on} onChange={(e) => set(k, e.target.value === 'on')} aria-label={PRESET_LABELS[k]}>
                <option value="on">On</option>
                <option value="off">Off</option>
              </select>
            )}
          </div>
        )
      })}
      <div className={styles.inline}>
        <button type="button" className="btn btn-primary" onClick={() => onSave(p)} disabled={!Object.keys(p.settings).length}>Save preset</button>
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}
