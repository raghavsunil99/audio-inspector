import { FlaskConical } from 'lucide-react'
import { DEMO_SCENARIOS } from '../../demo/demoStates'
import styles from './DemoBanner.module.css'

interface Props {
  scenario: string
  onScenario: (k: string) => void
  onExit: () => void
}

export function DemoBanner({ scenario, onScenario, onExit }: Props) {
  return (
    <div className={styles.banner} role="status">
      <FlaskConical size={16} />
      <strong>DEMO DATA</strong>
      <span className={styles.text}>Simulated values. Not from your devices.</span>
      <select className={`input ${styles.select}`} value={scenario} onChange={(e) => onScenario(e.target.value)} aria-label="Demo format">
        {DEMO_SCENARIOS.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
      </select>
      <button className="btn" onClick={onExit}>Exit demo</button>
    </div>
  )
}
