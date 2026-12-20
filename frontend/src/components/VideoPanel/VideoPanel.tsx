import { Sun, Monitor, Gauge, Film, Palette, Download } from 'lucide-react'
import type { VideoState } from '../../types/audio'
import { ValueCard } from '../ValueCard/ValueCard'
import styles from './VideoPanel.module.css'

export function VideoPanel({ video }: { video: VideoState }) {
  return (
    <section>
      <h3 className={styles.title}><span className="eyebrow">Video</span></h3>
      <div className={styles.grid}>
        <ValueCard label="Dynamic range" icon={<Sun size={15} />} data={video.dynamicRange} inferred />
        <ValueCard label="Picture mode" icon={<Palette size={15} />} data={video.pictureMode} />
        <ValueCard label="Resolution" icon={<Monitor size={15} />} data={video.resolution} />
        <ValueCard label="Frame rate" icon={<Film size={15} />} data={video.frameRate} />
        <ValueCard label="Video bitrate" icon={<Gauge size={15} />} data={video.bitrate} />
        <ValueCard label="Stream download rate" icon={<Download size={15} />} data={video.streamRate} />
      </div>
    </section>
  )
}

/** Compact badge for the hero. */
export function DynamicRangeBadge({ video }: { video: VideoState }) {
  const v = video.dynamicRange.value
  if (!v) return null
  const cls = v === 'Dolby Vision' ? styles.dv : v === 'HDR' ? styles.hdr : styles.sdr
  return (
    <span className={`${styles.badge} ${cls}`} title={video.dynamicRange.note ?? ''}>
      {v}{video.dynamicRange.source !== 'demo' && <em>inferred</em>}
    </span>
  )
}
