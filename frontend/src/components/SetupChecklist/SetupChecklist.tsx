import { CheckCircle2, Circle, HelpCircle } from 'lucide-react'
import type { Snapshot } from '../../types/audio'
import styles from './SetupChecklist.module.css'

type Check = { label: string; detail: string; state: 'ok' | 'fail' | 'manual' }

export function SetupChecklist({ snap }: { snap: Snapshot }) {
  const { sonos, lg } = snap.devices
  const checks: Check[] = [
    {
      label: 'Sonos Arc reachable',
      detail: sonos.status === 'connected' ? `${sonos.name} at ${sonos.ip}` : 'Not responding on the local network',
      state: sonos.status === 'connected' ? 'ok' : 'fail',
    },
    {
      label: 'LG TV paired',
      detail: lg.status === 'connected' ? 'Read-only connection active' : lg.paired ? 'Paired. Waiting for the TV (it may be off).' : 'Pair it in Settings',
      state: lg.status === 'connected' ? 'ok' : 'fail',
    },
    {
      label: 'TV sound output: HDMI (e)ARC',
      detail: lg.soundOutput ? `TV reports “${lg.soundOutput}”` : 'Unknown until the TV connects',
      state: lg.soundOutput === 'external_arc' ? 'ok' : lg.soundOutput ? 'fail' : 'manual',
    },
    {
      label: 'TV: Digital Sound Output = Passthrough or Auto',
      detail: 'Settings → Sound → Advanced. With PCM selected, the TV decodes everything to PCM. webOS does not expose this setting, so check it by hand.',
      state: 'manual',
    },
    {
      label: 'TV: eARC support on',
      detail: 'Required for TrueHD and Multichannel PCM. Not exposed by webOS.',
      state: 'manual',
    },
  ]

  return (
    <section className={`card ${styles.card}`}>
      <span className="eyebrow">Setup checklist</span>
      <ul className={styles.list}>
        {checks.map((c) => (
          <li key={c.label}>
            {c.state === 'ok' ? <CheckCircle2 size={16} className={styles.ok} />
              : c.state === 'fail' ? <Circle size={16} className={styles.fail} />
              : <HelpCircle size={16} className={styles.manual} />}
            <div>
              <div className={styles.label}>{c.label}</div>
              <div className={styles.detail}>{c.detail}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
