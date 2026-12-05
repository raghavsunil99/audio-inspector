import type { AudioState, Speaker } from '../../types/audio'
import styles from './ChannelVisualization.module.css'

type Ch = 'L' | 'C' | 'R' | 'LFE' | 'SL' | 'SR' | 'RL' | 'RR'

const POS: Record<Ch, { x: number; y: number; name: string }> = {
  L: { x: 95, y: 72, name: 'Front Left' },
  C: { x: 180, y: 60, name: 'Center' },
  R: { x: 265, y: 72, name: 'Front Right' },
  LFE: { x: 306, y: 120, name: 'Subwoofer' },
  SL: { x: 46, y: 186, name: 'Surround Left' },
  SR: { x: 314, y: 186, name: 'Surround Right' },
  RL: { x: 112, y: 262, name: 'Rear Left' },
  RR: { x: 248, y: 262, name: 'Rear Right' },
}

const LAYOUTS: Record<string, Ch[]> = {
  '2.0': ['L', 'R'],
  '2.1': ['L', 'R', 'LFE'],
  '3.0': ['L', 'C', 'R'],
  '3.1': ['L', 'C', 'R', 'LFE'],
  '5.0': ['L', 'C', 'R', 'SL', 'SR'],
  '5.1': ['L', 'C', 'R', 'LFE', 'SL', 'SR'],
  '7.0': ['L', 'C', 'R', 'SL', 'SR', 'RL', 'RR'],
  '7.1': ['L', 'C', 'R', 'LFE', 'SL', 'SR', 'RL', 'RR'],
}

/** Draws the signal's channel layout as reported, not the physical speakers. */
function physical(system: Speaker[], ch: Ch): string | null {
  const role = ch === 'LFE' ? 'sub' : ch === 'SL' || ch === 'RL' ? 'surround-left' : ch === 'SR' || ch === 'RR' ? 'surround-right' : 'soundbar'
  const sp = system.find((s) => s.role === role)
  return sp?.model ? sp.model.replace(/^Sonos\s+/, '') : null
}

export function ChannelVisualization({ audio, system = [] }: { audio: AudioState; system?: Speaker[] }) {
  const layout = audio.channels.value
  const active = new Set<Ch>(layout ? LAYOUTS[layout] ?? [] : [])
  const atmos = audio.atmos.value === true
  const known = layout && LAYOUTS[layout]
  const playing = audio.activity === 'active'

  return (
    <section className={`card ${styles.card}`}>
      <div className={styles.head}>
        <span className="eyebrow">Channel layout</span>
        <span className={styles.layout}>{playing ? layout ?? 'Not reported' : '—'}</span>
      </div>

      <svg viewBox="0 0 360 300" className={styles.svg} role="img"
        aria-label={known ? `Channel layout ${layout}: ${[...active].map((c) => POS[c].name).join(', ')}` : 'Channel layout not reported'}>
        <defs>
          <radialGradient id="spk-on" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect x="20" y="16" width="320" height="272" rx="22" className={styles.room} />
        <rect x="120" y="26" width="120" height="6" rx="3" className={styles.tv} />
        <text x="180" y="46" className={styles.tvLabel}>SCREEN</text>

        {atmos && (
          <g className={styles.atmos}>
            <ellipse cx="180" cy="172" rx="118" ry="78" />
            <ellipse cx="180" cy="172" rx="78" ry="50" />
            <text x="180" y="108" className={styles.atmosLabel}>HEIGHT · OBJECT METADATA</text>
          </g>
        )}

        <g className={styles.listener}>
          <circle cx="180" cy="172" r="12" />
          <circle cx="180" cy="172" r="3.5" />
        </g>

        {(Object.keys(POS) as Ch[]).map((ch) => {
          const p = POS[ch]
          const on = playing && active.has(ch)
          return (
            <g key={ch} className={on ? styles.on : styles.off}>
              {on && <circle cx={p.x} cy={p.y} r="26" fill="url(#spk-on)" className={styles.halo} />}
              {ch === 'LFE'
                ? <rect x={p.x - 13} y={p.y - 13} width="26" height="26" rx="6" className={styles.spk} />
                : <circle cx={p.x} cy={p.y} r="12" className={styles.spk} />}
              <text x={p.x} y={p.y + (ch === 'RL' || ch === 'RR' ? -20 : 30)} className={styles.lbl}>{ch}</text>
              {on && physical(system, ch) && (
                <text x={p.x} y={p.y + (ch === 'RL' || ch === 'RR' ? -31 : 41)} className={styles.model}>{physical(system, ch)}</text>
              )}
            </g>
          )
        })}
      </svg>

      <p className={styles.caption}>
        {!playing && 'No active signal.'}
        {playing && known && `${active.size} channel${active.size === 1 ? '' : 's'} in the signal${atmos ? ', plus Atmos height objects carried as metadata' : ''}.`}
        {playing && known && system.length > 1 && ' Labels show which Sonos speaker plays each channel.'}
        {playing && !known && atmos && 'Sonos reports Atmos but not the underlying bed layout.'}
        {playing && !known && !atmos && 'Sonos did not report a channel layout for this format.'}
      </p>
    </section>
  )
}
