import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, FastForward, Home, MonitorOff, MonitorUp,
  Pause, Play, Power, Rewind,
} from 'lucide-react'
import { source } from '../../services/source'
import type { LgAction, LgDevice } from '../../types/audio'
import { AppIcon } from './AppIcon'
import styles from './TvControls.module.css'

/** LG TV controls. Commands are sent only when the user presses a control. */
export function TvControls({ lg }: { lg: Partial<LgDevice> }) {
  const [error, setError] = useState<string | null>(null)
  const [armed, setArmed] = useState(false) // two-step power off
  const [showAll, setShowAll] = useState(false)
  const armTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(armTimer.current), [])

  const connected = lg.status === 'connected'
  const apps = lg.apps ?? []
  const inputs = lg.inputs ?? []
  const current = apps.find((a) => a.id === lg.appId)
  const screenOff = lg.power === 'Screen Off'

  const send = (action: LgAction, id?: string) => {
    setError(null)
    source.controlLg(action, id).catch((e) => setError(e instanceof Error ? e.message : 'Command failed'))
  }
  const powerOff = () => {
    if (!armed) {
      setArmed(true)
      armTimer.current = window.setTimeout(() => setArmed(false), 3000)
      return
    }
    window.clearTimeout(armTimer.current)
    setArmed(false)
    send('powerOff')
  }
  const key = (name: string, label: string, icon: ReactNode, cls = '') => (
    <button type="button" className={`${styles.key} ${cls}`} disabled={!connected} onClick={() => send('button', name)} aria-label={label} title={label}>
      {icon}
    </button>
  )

  if (lg.status === 'unpaired' || (!lg.paired && !connected)) {
    return (
      <section className={`card ${styles.card}`}>
        <span className="eyebrow">TV controls</span>
        <p className={styles.note}>Pair the LG TV in Settings to use TV controls.</p>
      </section>
    )
  }

  const shownApps = showAll ? apps : apps.slice(0, 12)

  return (
    <section className={`card ${styles.card}`}>
      <div className={styles.head}>
        <div className={styles.now}>
          <AppIcon url={current?.icon} title={lg.appName ?? 'TV'} size={56} />
          <div>
            <span className="eyebrow">Now on TV</span>
            <div className={styles.nowTitle}>
              {connected ? lg.appName ?? 'Unknown app' : 'TV is off or unreachable'}
              {connected && lg.playState && <span className={styles.playState}>{lg.playState}</span>}
            </div>
            <div className={styles.nowSub}>The TV shares the app, not the title or artwork of what’s playing.</div>
          </div>
        </div>
        <div className={styles.power}>
          {connected ? (
            <>
              <button type="button" className="btn" onClick={() => send(screenOff ? 'screenOn' : 'screenOff')}>
                {screenOff ? <><MonitorUp size={14} /> Screen on</> : <><MonitorOff size={14} /> Screen off</>}
              </button>
              <button type="button" className={`btn ${armed ? styles.danger : ''}`} onClick={powerOff}>
                <Power size={14} /> {armed ? 'Tap again to turn off' : 'Turn off'}
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary" disabled={!lg.canPowerOn} onClick={() => send('powerOn')}
              title={lg.canPowerOn ? '' : 'Connect once while the TV is on to enable this'}>
              <Power size={14} /> Turn on
            </button>
          )}
        </div>
      </div>

      <div className={styles.body}>
        <div className={styles.remote} aria-label="Remote">
          <div className={styles.dpad}>
            {key('UP', 'Up', <ChevronUp size={18} />, styles.up)}
            {key('LEFT', 'Left', <ChevronLeft size={18} />, styles.left)}
            {key('ENTER', 'OK', <span className={styles.ok}>OK</span>, styles.center)}
            {key('RIGHT', 'Right', <ChevronRight size={18} />, styles.right)}
            {key('DOWN', 'Down', <ChevronDown size={18} />, styles.down)}
          </div>
          <div className={styles.row}>
            {key('BACK', 'Back', <ArrowLeft size={16} />)}
            {key('HOME', 'Home', <Home size={16} />)}
          </div>
          <div className={styles.row}>
            {key('REWIND', 'Rewind', <Rewind size={16} />)}
            {key('PLAY', 'Play', <Play size={16} />)}
            {key('PAUSE', 'Pause', <Pause size={16} />)}
            {key('FASTFORWARD', 'Fast forward', <FastForward size={16} />)}
          </div>
        </div>

        <div className={styles.lists}>
          {inputs.length > 0 && (
            <div>
              <span className="eyebrow">Inputs</span>
              <div className={styles.inputs}>
                {inputs.map((i) => (
                  <button key={i.id} type="button" disabled={!connected}
                    className={`${styles.input} ${i.appId === lg.appId ? styles.active : ''}`} onClick={() => send('input', i.id)}>
                    <span className={`${styles.dot} ${i.connected ? styles.dotOn : ''}`} /> {i.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {apps.length > 0 && (
            <div>
              <span className="eyebrow">Apps</span>
              <div className={styles.apps}>
                {shownApps.map((a) => (
                  <button key={a.id} type="button" disabled={!connected} title={a.title}
                    className={`${styles.app} ${a.id === lg.appId ? styles.active : ''}`} onClick={() => send('launch', a.id)}>
                    <AppIcon url={a.icon} title={a.title} size={46} />
                    <span>{a.title}</span>
                  </button>
                ))}
              </div>
              {apps.length > 12 && (
                <button type="button" className={styles.more} onClick={() => setShowAll(!showAll)}>
                  {showAll ? 'Show fewer' : `Show all ${apps.length}`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {error && <p className={styles.error}>{error}</p>}
    </section>
  )
}
