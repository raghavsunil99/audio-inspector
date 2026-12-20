import type { ReactNode } from 'react'
import type { Sourced } from '../../types/audio'
import styles from './ValueCard.module.css'

const SOURCE_LABEL: Record<string, string> = { sonos: 'Sonos', lg: 'LG TV', demo: 'Demo', mic: 'Mic', photo: 'Photo of TV stats', screen: 'TV stats overlay', devmode: 'TV dev mode · measured' }

interface Props {
  label: string
  icon: ReactNode
  data: Sourced<string | boolean>
  format?: (v: string | boolean) => string
  derived?: boolean
  inferred?: boolean
}

export function ValueCard({ label, icon, data, format, derived, inferred }: Props) {
  const has = data.value !== null && data.value !== undefined
  const text = has ? (format ? format(data.value as string | boolean) : String(data.value)) : 'Unavailable'
  return (
    <div className={`card ${styles.card}`}>
      <div className={styles.top}>
        <span className={styles.icon}>{icon}</span>
        <span className="eyebrow">{label}</span>
      </div>
      <div className={has ? styles.value : styles.na}>{text}</div>
      <div className={styles.meta}>
        {has && data.source && (
          <span className={`${styles.src} ${styles[`src_${data.source}`]}`}>
            {SOURCE_LABEL[data.source] ?? data.source}
            {derived && data.source !== 'demo' ? ' · derived' : ''}
            {inferred && data.source !== 'demo' ? ' · inferred' : ''}
            {!derived && !inferred && has && !data.verified && data.source !== 'demo' ? ' · unverified' : ''}
          </span>
        )}
        {data.note && <span className={styles.note}>{data.note}</span>}
      </div>
    </div>
  )
}
