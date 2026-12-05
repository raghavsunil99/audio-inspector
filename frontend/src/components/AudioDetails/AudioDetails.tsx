import { Binary, Gauge, Layers, Waves, Ruler, Orbit, Cable, Speaker } from 'lucide-react'
import type { AudioState } from '../../types/audio'
import { ValueCard } from '../ValueCard/ValueCard'
import styles from './AudioDetails.module.css'

export function AudioDetails({ audio }: { audio: AudioState }) {
  const spatial = {
    ...audio.atmos,
    value: audio.atmos.value === null ? null : audio.atmos.value ? 'Dolby Atmos' : 'None reported',
  }
  return (
    <section>
      <h3 className={styles.title}><span className="eyebrow">Technical details</span></h3>
      <div className={styles.grid}>
        <ValueCard label="Codec" icon={<Binary size={15} />} data={audio.codec} derived />
        <ValueCard label="Bitrate" icon={<Gauge size={15} />} data={audio.bitrate} />
        <ValueCard label="Channels" icon={<Layers size={15} />} data={audio.channels} />
        <ValueCard label="Sample rate" icon={<Waves size={15} />} data={audio.sampleRate} />
        <ValueCard label="Bit depth" icon={<Ruler size={15} />} data={audio.bitDepth} />
        <ValueCard label="Spatial audio" icon={<Orbit size={15} />} data={spatial} />
        <ValueCard label="Transport" icon={<Cable size={15} />} data={audio.transport} />
        <ValueCard label="Output device" icon={<Speaker size={15} />} data={audio.outputDevice} />
      </div>
    </section>
  )
}
