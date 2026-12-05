import { AudioLines, LayoutDashboard, Minimize2, Maximize2, Settings as SettingsIcon } from 'lucide-react'
import type { Snapshot } from '../../types/audio'
import type { LinkStatus } from '../../services/useLiveState'
import styles from './Header.module.css'

interface Props {
  snap: Snapshot | null
  link: LinkStatus
  demo: boolean
  page: 'dashboard' | 'settings'
  onPage: (p: 'dashboard' | 'settings') => void
  layout: 'full' | 'minimal'
  onLayout: (l: 'full' | 'minimal') => void
}

export function Header({ snap, link, demo, page, onPage, layout, onLayout }: Props) {
  const sonos = snap?.devices.sonos
  const lg = snap?.devices.lg
  const monitoring = demo ? 'Demo' : link === 'open' ? 'Live' : link === 'connecting' ? 'Connecting' : 'Backend offline'

  return (
    <header className={styles.header}>
      <div className={styles.brand}>
        <span className={styles.mark}><AudioLines size={18} /></span>
        <span className={styles.name}>Audio Inspector</span>
      </div>

      <div className={styles.pills}>
        <span className={`${styles.pill} ${demo ? styles.demo : link === 'open' ? styles.live : styles.bad}`}>
          <span className={styles.dot} /> {monitoring}
        </span>
        <span className={styles.pill} title="Sonos soundbar">
          <span className={`${styles.dot} ${sonos?.status === 'connected' ? styles.okDot : styles.badDot}`} />
          {sonos?.name ? `${sonos.model ?? 'Sonos'} · ${sonos.name}` : 'Sonos'}
        </span>
        <span className={`${styles.pill} ${styles.hideSm}`} title="LG TV">
          <span className={`${styles.dot} ${lg?.status === 'connected' ? styles.okDot : styles.badDot}`} />
          LG TV
        </span>
      </div>

      <nav className={styles.nav}>
        <button onClick={() => { onLayout(layout === 'minimal' ? 'full' : 'minimal'); onPage('dashboard') }}
          aria-label={layout === 'minimal' ? 'Full layout' : 'Minimal layout'} title={layout === 'minimal' ? 'Show everything' : 'Minimal layout'}>
          {layout === 'minimal' ? <Maximize2 size={15} /> : <Minimize2 size={15} />}
        </button>
        <button className={page === 'dashboard' ? styles.active : ''} onClick={() => onPage('dashboard')} aria-label="Dashboard">
          <LayoutDashboard size={16} />
        </button>
        <button className={page === 'settings' ? styles.active : ''} onClick={() => onPage('settings')} aria-label="Settings">
          <SettingsIcon size={16} />
        </button>
      </nav>
    </header>
  )
}
