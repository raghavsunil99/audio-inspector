import type { ReactNode } from 'react'
import { Speaker, Tv } from 'lucide-react'
import type { LgDevice, SonosDevice } from '../../types/audio'
import { ago, useNow } from '../../utils/time'
import styles from './DeviceCard.module.css'

const yesNo = (v: boolean | null | undefined) => (v === null || v === undefined ? 'Not reported' : v ? 'On' : 'Off')

function Row({ k, v }: { k: string; v: ReactNode }) {
  return <div className={styles.row}><span>{k}</span><span>{v ?? '—'}</span></div>
}

function Status({ s }: { s: string | undefined }) {
  const ok = s === 'connected'
  const warn = s === 'searching' || s === 'connecting' || s === 'pairing'
  return <span className={`${styles.status} ${ok ? styles.ok : warn ? styles.warn : styles.bad}`}>{s ?? 'unknown'}</span>
}

export function SonosCard({ d }: { d: Partial<SonosDevice> }) {
  const now = useNow()
  const x = d.extras ?? {}
  return (
    <section className={`card ${styles.card}`}>
      <header className={styles.head}>
        <span className={styles.icon}><Speaker size={18} /></span>
        <div className={styles.title}>
          <strong>{d.model ?? 'Sonos'}</strong>
          <span>{d.name ?? '—'}</span>
        </div>
        <Status s={d.status} />
      </header>
      <Row k="IP address" v={d.ip} />
      <Row k="Software" v={d.software} />
      <Row k="Night sound" v={yesNo(x.nightMode)} />
      <Row k="Speech enhancement" v={yesNo(x.speechEnhancement)} />
      <Row k="Last response" v={ago(d.lastSeen, now)} />
      {d.error && d.status !== 'connected' && <p className={styles.err}>{d.error}</p>}
    </section>
  )
}

export function LgCard({ d }: { d: Partial<LgDevice> }) {
  const now = useNow()
  return (
    <section className={`card ${styles.card}`}>
      <header className={styles.head}>
        <span className={styles.icon}><Tv size={18} /></span>
        <div className={styles.title}>
          <strong>LG {d.model?.split('.')[0] ?? 'webOS TV'}</strong>
          <span>webOS · SSAP</span>
        </div>
        <Status s={d.status} />
      </header>
      <Row k="Power" v={d.power ?? 'Not reported'} />
      <Row k="Current app" v={d.appName ?? 'Not reported'} />
      <Row k="Sound output" v={d.soundOutputLabel ?? 'Not reported'} />
      <Row k="TV volume" v={d.volume !== null && d.volume !== undefined ? `${d.volume}${d.muted ? ' (muted)' : ''}` : 'Not reported'} />
      <Row k="Picture mode" v={d.pictureMode ?? 'Not reported'} />
      <Row k="Audio codec" v={<span className={styles.dim}>Not exposed by webOS</span>} />
      <Row k="Last change" v={ago(d.lastSeen, now)} />
      {d.status === 'unpaired' && <p className={styles.err}>Not paired. Pair it in Settings.</p>}
      {d.error && d.status !== 'connected' && d.status !== 'unpaired' && <p className={styles.err}>{d.error}</p>}
    </section>
  )
}
