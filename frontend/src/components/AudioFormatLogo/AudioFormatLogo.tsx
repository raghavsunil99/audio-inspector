import { createContext, useContext } from 'react'
import { formatInfo } from '../../formats/formatMap'
import styles from './AudioFormatLogo.module.css'

/** Names of official files present in public/logos/ (from /api/logos). */
export const LogoFilesContext = createContext<string[]>([])

interface Props {
  format: string | null
  size?: 'hero' | 'small'
}

/**
 * Shows the official asset when the user has supplied one (public/logos/<logoFile>.svg|png),
 * otherwise a neutral typographic treatment. Trademark marks are never recreated.
 */
export function AudioFormatLogo({ format, size = 'hero' }: Props) {
  const files = useContext(LogoFilesContext)
  const info = formatInfo(format)
  if (!info) return null

  const file = ['svg', 'png', 'webp'].map((ext) => `${info.logoFile}.${ext}`).find((f) => files.includes(f))

  if (file) {
    return (
      <div className={`${styles.wrap} ${styles[size]}`}>
        <img className={styles.img} src={`/logos/${file}`} alt={`${info.brand} ${info.product}`} />
      </div>
    )
  }

  return (
    <div className={`${styles.wrap} ${styles[size]} ${styles[info.family]}`} aria-label={`${info.brand} ${info.product}`}>
      <span className={styles.brand}>{info.brand}</span>
      <span className={styles.product}>{info.product}</span>
    </div>
  )
}
