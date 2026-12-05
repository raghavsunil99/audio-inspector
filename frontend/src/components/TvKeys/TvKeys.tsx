import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react'
import { source } from '../../services/source'
import styles from './TvKeys.module.css'

/** Compact arrow pad for moving through the TV's own on-screen menus. */
export function TvKeys({ disabled, onError }: { disabled?: boolean; onError?: (m: string) => void }) {
  const press = (name: string) => source.controlLg('button', name).catch((e) => onError?.(e instanceof Error ? e.message : 'Failed'))
  const k = (name: string, label: string, icon: React.ReactNode, cls: string) => (
    <button type="button" className={`${styles.key} ${cls}`} disabled={disabled} onClick={() => press(name)} aria-label={label} title={label}>{icon}</button>
  )
  return (
    <div className={styles.pad}>
      {k('UP', 'Up', <ChevronUp size={16} />, styles.up)}
      {k('LEFT', 'Left (lower)', <ChevronLeft size={16} />, styles.left)}
      {k('ENTER', 'OK', <span className={styles.ok}>OK</span>, styles.center)}
      {k('RIGHT', 'Right (higher)', <ChevronRight size={16} />, styles.right)}
      {k('DOWN', 'Down', <ChevronDown size={16} />, styles.down)}
      {k('BACK', 'Back', <ArrowLeft size={14} />, styles.back)}
    </div>
  )
}
