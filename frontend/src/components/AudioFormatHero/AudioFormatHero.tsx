import { ArrowRight, Radio, Tv, Speaker, WifiOff, VolumeX, Cable } from 'lucide-react'
import type { Snapshot } from '../../types/audio'
import { formatInfo, heroTone } from '../../formats/formatMap'
import { AudioFormatLogo } from '../AudioFormatLogo/AudioFormatLogo'
import { ago, useNow } from '../../utils/time'
import { DynamicRangeBadge } from '../VideoPanel/VideoPanel'
import { AppIcon } from '../TvControls/AppIcon'
import styles from './AudioFormatHero.module.css'

function channelWords(ch: string | null): string | null {
  if (!ch) return null
  if (ch === '2.0') return 'Stereo'
  if (ch.startsWith('5.')) return `${ch} Surround`
  if (ch.startsWith('7.')) return `${ch} Surround`
  return ch
}

export function AudioFormatHero({ snap }: { snap: Snapshot }) {
  const now = useNow()
  const a = snap.audio
  const { sonos, lg } = snap.devices
  const info = formatInfo(a.formatId)
  const tone = heroTone(info, a.activity)
  const active = a.activity === 'active'
  const appIcon = lg.apps?.find((x) => x.id === lg.appId)?.icon ?? null

  return (
    <section className={`${styles.hero} ${styles[tone]}`}>
      <div className={styles.glow} aria-hidden />
      <div className={styles.grain} aria-hidden />

      <div className={styles.path}>
        <span className={styles.node}>{appIcon ? <AppIcon url={appIcon} title={lg.appName ?? 'TV'} size={18} /> : <Tv size={14} />} {lg.appName ? `${lg.appName} · TV` : 'TV'}</span>
        <ArrowRight size={13} className={styles.arrow} />
        <span className={styles.node}><Cable size={14} /> {a.transport.value ?? 'HDMI'}</span>
        <ArrowRight size={13} className={styles.arrow} />
        <span className={styles.node}><Speaker size={14} /> {sonos.model ?? 'Soundbar'}{(sonos.system?.length ?? 0) > 1 ? ` + ${(sonos.system?.length ?? 1) - 1}` : ''}</span>
      </div>
      <div className={styles.videoRow}><DynamicRangeBadge video={snap.video} /></div>

      <div className={styles.center} key={`${a.activity}-${a.formatId}-${a.rawCode}`}>
        {active && info && (
          <>
            <AudioFormatLogo format={a.formatId} />
            {info.qualifier && <div className={styles.qualifier}>{info.atmos ? `via ${info.qualifier}` : info.qualifier}</div>}
            <div className={styles.badges}>
              {a.channels.value && <span className={styles.badge}>{channelWords(a.channels.value)}</span>}
              {a.atmos.value && <span className={`${styles.badge} ${styles.badgeAtmos}`}>Object-based · Atmos</span>}
              {!a.channels.value && a.atmos.value && <span className={styles.badgeGhost}>Bed layout not reported</span>}
            </div>
          </>
        )}

        {active && !info && (
          <div className={styles.state}>
            <Radio size={34} strokeWidth={1.3} />
            <h2>{a.formatLabel.value}</h2>
            <p>Code {a.rawCode} isn't in the known format table yet. Compare it with the Sonos app.</p>
          </div>
        )}

        {a.activity === 'no-audio' && (
          <div className={styles.state}>
            <VolumeX size={34} strokeWidth={1.3} />
            <h2>No active audio</h2>
            <p>{a.formatLabel.value ? `Sonos reports “${a.formatLabel.value}”.` : ''} {snap.lastActive ? `Last format: ${snap.lastActive.label}, ${ago(snap.lastActive.at, now)}.` : ''}</p>
          </div>
        )}

        {a.activity === 'no-input' && (
          <div className={styles.state}>
            <Cable size={34} strokeWidth={1.3} />
            <h2>No TV input</h2>
            <p>{a.formatLabel.value ? `Sonos reports “${a.formatLabel.value}”. ` : ''}{a.activityNote ?? 'The soundbar is not receiving a signal over HDMI.'}</p>
          </div>
        )}

        {(a.activity === 'disconnected' || a.activity === 'unknown') && (
          <div className={styles.state}>
            <WifiOff size={34} strokeWidth={1.3} />
            <h2>{sonos.status === 'searching' ? 'Searching for soundbar' : sonos.status === 'not-found' ? 'Soundbar not found' : 'Device disconnected'}</h2>
            <p>
              {sonos.error ?? 'Waiting for the Sonos Arc to respond.'}{sonos.status === 'not-found' ? ' Make sure this device is on the same Wi-Fi, or set the IP in Settings.' : ''}
              {snap.lastActive ? ` Last detected: ${snap.lastActive.label}, ${ago(snap.lastActive.at, now)}.` : ''}
            </p>
          </div>
        )}
      </div>

      <div className={styles.metrics}>
        <Metric label="Bitrate" value={a.bitrate.value} />
        <Metric label="Sample rate" value={a.sampleRate.value} />
        <Metric label="Codec" value={a.codec.value} hint={a.codec.value && a.codec.source !== 'demo' ? 'derived' : undefined} />
      </div>

      <footer className={styles.footer}>
        <span className={`${styles.dot} ${sonos.status === 'connected' ? styles.dotOk : styles.dotBad}`} />
        <span>{(sonos.model ?? 'Sonos').toUpperCase()} · {(sonos.status ?? 'unknown').toUpperCase()}</span>
        <span className={styles.sep}>·</span>
        <span>Seen for {ago(a.formatChangedAt, now).replace(" ago", "")}</span>
        <span className={styles.sep}>·</span>
        <span>Updated {ago(a.lastSeen, now)}</span>
      </footer>
    </section>
  )
}

function Metric({ label, value, hint }: { label: string; value: string | null; hint?: string }) {
  return (
    <div className={styles.metric}>
      <span className="eyebrow">{label}</span>
      <span className={value ? styles.metricValue : styles.metricNA}>{value ?? 'Unavailable'}</span>
      {hint && <span className={styles.metricHint}>{hint}</span>}
    </div>
  )
}
