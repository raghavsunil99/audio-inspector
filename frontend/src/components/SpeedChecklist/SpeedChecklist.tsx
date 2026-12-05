import { CheckCircle2, CircleAlert, HelpCircle, Gauge } from 'lucide-react'
import type { Snapshot } from '../../types/audio'
import styles from './SpeedChecklist.module.css'

type State = 'ok' | 'fix' | 'manual'
interface Item { label: string; state: State; status: string; how: string; why: string }

const HOME = 'Settings → General → System → Additional Settings → Home Settings'

/**
 * TV speed-up checklist. Four settings are read live from the TV; the rest can't be read,
 * so they are shown as manual checks. The app never changes these settings.
 */
export function SpeedChecklist({ snap }: { snap: Snapshot | null }) {
  const lg = snap?.devices.lg
  const connected = lg?.status === 'connected'
  const t = connected ? lg?.tune ?? {} : {}
  const apps = connected ? lg?.apps?.length ?? 0 : 0

  const read = (key: string, good: string, label: string, how: string, why: string, okText: string, fixText: string): Item => {
    const v = t[key]
    if (v === undefined) return { label, state: 'manual', status: connected ? 'Not reported by this TV' : 'Connect the TV to check', how, why }
    return { label, state: v === good ? 'ok' : 'fix', status: v === good ? okText : fixText, how, why }
  }

  const items: Item[] = [
    read('homePromotion', 'off', 'Home Promotion off', `${HOME} → Home Promotion`, 'Removes the ad banner and its background downloads from the home screen.', 'Off on your TV', 'Currently on'),
    read('homeAutoLaunch', 'off', 'Home Auto Launch off', `${HOME} → Home Auto Launch`, 'The TV opens on your last app or input instead of loading the home screen first.', 'Off on your TV', 'Currently on'),
    read('quickStartMode', 'on', 'Quick Start+ on', 'Settings → General → Devices → TV Management → Quick Start+', 'Wakes from standby in a couple of seconds. Uses a little more standby power.', 'On on your TV', 'Currently off'),
    read('livePlus', 'off', 'Live Plus off', 'Settings → General → System → Additional Settings → Live Plus', 'Stops the TV analysing what’s on screen for recommendations and ads.', 'Off on your TV', 'Currently on'),
    { label: 'Content Recommendation off', state: 'manual', status: 'Can’t be read by the app', how: `${HOME} → Content Recommendation`, why: 'Fewer rows to load on the home screen.' },
    { label: 'Limit ad tracking', state: 'manual', status: 'Can’t be read by the app', how: 'Settings → General → System → Additional Settings → Advertisement', why: 'Less background activity.' },
    { label: 'Remove apps you never use', state: 'manual', status: apps ? `${apps} apps and shortcuts on the TV now` : 'Connect the TV to count', how: 'Home → hold OK on an app → Edit → remove', why: 'Frees storage and shortens the home row.' },
    { label: 'Full restart now and then', state: 'manual', status: 'Standby keeps memory in use', how: 'Hold the remote’s power button until the LG logo appears, or unplug for a minute', why: 'Clears memory that Quick Start+ standby never frees.' },
  ]
  const fixes = items.filter((i) => i.state === 'fix').length

  return (
    <section className={`card ${styles.section}`}>
      <h2><Gauge size={16} /> TV speed-up checklist</h2>
      <p>
        {connected
          ? fixes ? `${fixes} setting${fixes > 1 ? 's' : ''} to change on the TV. ` : 'Every setting the app can read is already set for speed. '
          : 'Connect the TV to check its settings. '}
        The app only reads these settings; change them with the TV remote. Menu names can differ slightly by model.
      </p>
      <ul className={styles.list}>
        {items.map((i) => (
          <li key={i.label}>
            {i.state === 'ok' ? <CheckCircle2 size={17} className={styles.ok} />
              : i.state === 'fix' ? <CircleAlert size={17} className={styles.fix} />
              : <HelpCircle size={17} className={styles.manual} />}
            <div>
              <div className={styles.label}>{i.label} <span className={`${styles.status} ${styles[i.state]}`}>{i.status}</span></div>
              <div className={styles.why}>{i.why}</div>
              {i.state !== 'ok' && <div className={styles.how}>{i.how}</div>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
