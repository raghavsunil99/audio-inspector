import { Speaker as SpeakerIcon, AudioWaveform } from 'lucide-react'
import type { Speaker, SonosDevice } from '../../types/audio'
import styles from './SpeakerSystem.module.css'

const short = (model: string | null) => (model ?? 'Unknown').replace(/^Sonos\s+/, '')

/** Physical speakers in the Sonos home theatre (from the zone topology). */
export function SpeakerSystem({ sonos }: { sonos: Partial<SonosDevice> }) {
  const system: Speaker[] = sonos.system ?? []
  const x = sonos.extras ?? {}
  return (
    <section className={`card ${styles.card}`}>
      <div className={styles.head}>
        <span className="eyebrow">Speaker system</span>
        <span className={styles.count}>{system.length ? `${system.length} speaker${system.length > 1 ? 's' : ''}` : '—'}</span>
      </div>
      {system.length === 0 ? (
        <p className={styles.empty}>Not reported yet.</p>
      ) : (
        <ul className={styles.list}>
          {system.map((s) => (
            <li key={s.uuid}>
              <span className={`${styles.icon} ${styles[s.role] ?? ''}`}>
                {s.role === 'sub' ? <AudioWaveform size={16} /> : <SpeakerIcon size={16} />}
              </span>
              <div className={styles.meta}>
                <strong>{short(s.model)}</strong>
                <span>{s.roleLabel}</span>
              </div>
              <div className={styles.right}>
                <code>{s.ip ?? '—'}</code>
                <span className={styles.codes} title="Sonos channel assignment">{s.channels.join(' · ')}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.toggles}>
        <span>Sub {x.subEnabled === null || x.subEnabled === undefined ? '—' : x.subEnabled ? 'on' : 'off'}</span>
        <span>Surrounds {x.surroundEnabled === null || x.surroundEnabled === undefined ? '—' : x.surroundEnabled ? 'on' : 'off'}</span>
      </div>
    </section>
  )
}
