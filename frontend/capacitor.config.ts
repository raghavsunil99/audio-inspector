import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.local.audioinspector',
  appName: 'Audio Inspector',
  webDir: 'dist',
  backgroundColor: '#101114',
  android: { allowMixedContent: false },
  plugins: {
    // Dark UI: light status/navigation bar icons whatever the phone's theme
    SystemBars: { style: 'DARK' },
  },
}

export default config
