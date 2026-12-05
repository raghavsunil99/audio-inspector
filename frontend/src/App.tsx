import { useEffect, useMemo, useState } from 'react'
import { Header } from './components/Header/Header'
import { DemoBanner } from './components/DemoBanner/DemoBanner'
import { LogoFilesContext } from './components/AudioFormatLogo/AudioFormatLogo'
import { Dashboard } from './pages/Dashboard/Dashboard'
import { MinimalDashboard } from './components/MinimalDashboard/MinimalDashboard'
import { Settings } from './pages/Settings/Settings'
import { useLiveState } from './services/useLiveState'
import { demoSnapshot } from './demo/demoStates'
import { source } from './services/source'
import styles from './App.module.css'

type Page = 'dashboard' | 'settings'

export default function App() {
  const [page, setPage] = useState<Page>('dashboard')
  const [demo, setDemo] = useState(() => localStorage.getItem('ai.demo') === '1')
  const [scenario, setScenario] = useState(() => localStorage.getItem('ai.demoScenario') ?? 'atmos-ddp')
  const [theme, setTheme] = useState(() => localStorage.getItem('ai.theme') ?? 'dark')
  const [layout, setLayout] = useState<'full' | 'minimal'>(() => (localStorage.getItem('ai.layout') === 'minimal' ? 'minimal' : 'full'))
  useEffect(() => { localStorage.setItem('ai.layout', layout) }, [layout])
  const [logos, setLogos] = useState<string[]>([])
  const { snapshot, link } = useLiveState()
  const [hasKey, setHasKey] = useState<boolean | null>(null)
  // Re-check when returning from Settings, where the key is entered.
  useEffect(() => { if (page === 'dashboard') source.settings().then((s) => setHasKey(s.gemini_has_key)).catch(() => {}) }, [page])

  useEffect(() => { source.logos().then(setLogos) }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('ai.theme', theme)
  }, [theme])
  useEffect(() => { localStorage.setItem('ai.demo', demo ? '1' : '0') }, [demo])
  useEffect(() => { localStorage.setItem('ai.demoScenario', scenario) }, [scenario])

  // Demo and live data are never mixed: one or the other is shown.
  const shown = useMemo(() => (demo ? demoSnapshot(scenario) : snapshot), [demo, scenario, snapshot])

  return (
    <LogoFilesContext.Provider value={logos}>
      <div className={styles.shell}>
        <Header snap={shown} link={link} demo={demo} page={page} onPage={setPage} layout={layout} onLayout={setLayout} />
        {demo && <DemoBanner scenario={scenario} onScenario={setScenario} onExit={() => setDemo(false)} />}
        {page === 'settings' ? (
          <Settings snap={snapshot} demo={demo} onDemo={setDemo} theme={theme} onTheme={setTheme} layout={layout} onLayout={setLayout} />
        ) : shown ? (
          layout === 'minimal'
            ? <MinimalDashboard snap={shown} />
            : <Dashboard snap={shown} hasKey={hasKey} onOpenSettings={() => setPage('settings')} />
        ) : (
          <div className={styles.waiting}>
            {source.kind === 'mac' ? (
              <>
                <p>{link === 'closed' ? 'Can’t reach the Audio Inspector server on port 8765.' : 'Connecting to server…'}</p>
                <p className={styles.hint}>Start it with <code>npm run dev</code> from the project folder, or open Settings and turn on demo mode.</p>
              </>
            ) : (
              <p>{link === 'closed' ? 'Couldn’t start the device engine.' : 'Looking for your Sonos and TV on this Wi-Fi…'}</p>
            )}
          </div>
        )}
      </div>
    </LogoFilesContext.Provider>
  )
}
