import type { HistoryEntry } from '../../types/audio'
import { clock } from '../../utils/time'
import styles from './FormatHistory.module.css'

export function FormatHistory({ items }: { items: HistoryEntry[] }) {
  return (
    <section className={`card ${styles.card}`}>
      <span className="eyebrow">Format changes this session</span>
      {items.length === 0 ? (
        <p className={styles.empty}>No changes recorded yet.</p>
      ) : (
        <ol className={styles.list}>
          {items.slice(0, 12).map((h, i) => (
            <li key={`${h.at}-${i}`} className={i === 0 ? styles.current : ''}>
              <span className={`${styles.dot} ${styles[h.activity] ?? ''}`} />
              <span className={styles.label}>{h.label ?? '—'}</span>
              <span className={styles.time}>{clock(h.at)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
