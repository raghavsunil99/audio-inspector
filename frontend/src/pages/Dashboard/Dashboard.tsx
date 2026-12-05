import type { Snapshot } from '../../types/audio'
import { AudioFormatHero } from '../../components/AudioFormatHero/AudioFormatHero'
import { AudioDetails } from '../../components/AudioDetails/AudioDetails'
import { ChannelVisualization } from '../../components/ChannelVisualization/ChannelVisualization'
import { SignalVisualizer } from '../../components/SignalVisualizer/SignalVisualizer'
import { LgCard, SonosCard } from '../../components/DeviceCard/DeviceCard'
import { FormatHistory } from '../../components/FormatHistory/FormatHistory'
import { SetupChecklist } from '../../components/SetupChecklist/SetupChecklist'
import { SpeakerSystem } from '../../components/SpeakerSystem/SpeakerSystem'
import { VideoPanel } from '../../components/VideoPanel/VideoPanel'
import { SoundControls } from '../../components/SoundControls/SoundControls'
import { TvControls } from '../../components/TvControls/TvControls'
import { AdLearning } from '../../components/AdLearning/AdLearning'
import { AutomationLog } from '../../components/AutomationLog/AutomationLog'
import { SleepTimer } from '../../components/SleepTimer/SleepTimer'
import { PictureSettings } from '../../components/PictureSettings/PictureSettings'
import { Assistant } from '../../components/Assistant/Assistant'
import { source } from '../../services/source'
import styles from './Dashboard.module.css'

export function Dashboard({ snap, hasKey, onOpenSettings }: { snap: Snapshot; hasKey: boolean | null; onOpenSettings: () => void }) {
  const demo = snap.mode === 'demo'
  return (
    <main className={styles.main}>
      <AudioFormatHero snap={snap} />
      {/* Controls act on the real soundbar, so they are hidden in demo mode */}
      {!demo && <Assistant snap={snap} hasKey={hasKey} onOpenSettings={onOpenSettings} />}
      {!demo && <SoundControls sonos={snap.devices.sonos} />}
      {!demo && <TvControls lg={snap.devices.lg} />}
      {!demo && (
        <div className={styles.pair}>
          <SleepTimer snap={snap} />
          <PictureSettings lg={snap.devices.lg} />
        </div>
      )}
      {!demo && source.kind === 'mac' && <AdLearning />}
      <AudioDetails audio={snap.audio} />
      <VideoPanel video={snap.video} />
      <div className={styles.split}>
        <ChannelVisualization audio={snap.audio} system={snap.devices.sonos.system ?? []} />
        <div className={styles.stack}>
          <SpeakerSystem sonos={snap.devices.sonos} />
          {!demo && <FormatHistory items={snap.history} />}
          {!demo && <AutomationLog automation={snap.automation} />}
        </div>
      </div>
      <SignalVisualizer />
      <div className={styles.devices}>
        <SonosCard d={snap.devices.sonos} />
        <LgCard d={snap.devices.lg} />
        {!demo && <SetupChecklist snap={snap} />}
      </div>
      {!demo && snap.audio.rawCode !== null && (
        <p className={styles.raw}>Sonos HTAudioIn code {snap.audio.rawCode}{snap.audio.formatLabel.verified ? '' : ' (not in the known table)'}</p>
      )}
    </main>
  )
}
