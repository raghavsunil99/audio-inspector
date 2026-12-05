import { Wand2 } from 'lucide-react'
import type { Snapshot } from '../../types/audio'
import { clock } from '../../utils/time'
import styles from '../FormatHistory/FormatHistory.module.css'

/** What automations changed, so a setting that moves on its own is never a mystery. */
export function AutomationLog({ automation }: { automation: Snapshot['automation'] }) {
  if (!automation || (!automation.enabled && !automation.log.length)) return null
  return (
    <section className={`card ${styles.card}`}>
      <span className="eyebrow"><Wand2 size={11} /> Automations {automation.enabled ? '' : '(off on this device)'}</span>
      {automation.log.length === 0 ? (
        <p className={styles.empty}>Nothing changed yet. Set up presets or the night schedule in Settings.</p>
      ) : (
        <ol className={styles.list}>
          {automation.log.slice(0, 8).map((e, i) => (
            <li key={`${e.at}-${i}`} className={i === 0 ? styles.current : ''}>
              <span className={`${styles.dot} ${styles.active}`} />
              <span className={styles.label} title={e.text}>{e.text}</span>
              <span className={styles.time}>{clock(e.at)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
