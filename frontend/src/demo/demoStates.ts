/**
 * DEMO DATA. Simulated values for UI testing only. Every value has source 'demo'.
 * Bitrates and sample rates here are typical example figures, not measurements.
 * Never merged with live data.
 */
import type { Activity, AudioState, DynamicRange, Family, Snapshot, Sourced } from '../types/audio'

const d = <T,>(value: T | null, note: string | null = null): Sourced<T> => ({
  value, source: value === null ? null : 'demo', verified: false, note,
})

interface Scenario {
  key: string
  name: string
  formatId: string | null
  family: Family
  label: string | null
  codec?: string
  channels?: string | null
  atmos?: boolean
  bitrate?: string
  sampleRate?: string
  bitDepth?: string
  activity?: Activity
  range?: DynamicRange
  res?: string
}

export const DEMO_SCENARIOS: Scenario[] = [
  { key: 'atmos-ddp', name: 'Dolby Atmos (DD+)', formatId: 'dolby-atmos-ddp', family: 'dolby', label: 'Dolby Atmos (DD+)', codec: 'E-AC-3 + JOC', channels: '5.1', atmos: true, bitrate: '768 kbps', sampleRate: '48 kHz', range: 'Dolby Vision', res: '3840 × 2160' },
  { key: 'atmos-truehd', name: 'Dolby Atmos (TrueHD)', formatId: 'dolby-atmos-truehd', family: 'dolby', label: 'Dolby Atmos (TrueHD)', codec: 'MLP (TrueHD) + Atmos', channels: '7.1', atmos: true, bitrate: 'Variable', sampleRate: '48 kHz', bitDepth: '24-bit', range: 'HDR', res: '3840 × 2160' },
  { key: 'ddp51', name: 'Dolby Digital Plus 5.1', formatId: 'dolby-digital-plus', family: 'dolby', label: 'Dolby Digital Plus 5.1', codec: 'E-AC-3', channels: '5.1', atmos: false, bitrate: '640 kbps', sampleRate: '48 kHz', range: 'SDR', res: '1920 × 1080' },
  { key: 'truehd71', name: 'Dolby TrueHD 7.1', formatId: 'dolby-truehd', family: 'dolby', label: 'Dolby TrueHD 7.1', codec: 'MLP (TrueHD)', channels: '7.1', atmos: false, bitrate: 'Variable', sampleRate: '48 kHz', bitDepth: '24-bit' },
  { key: 'dd51', name: 'Dolby Digital 5.1', formatId: 'dolby-digital', family: 'dolby', label: 'Dolby 5.1', codec: 'AC-3', channels: '5.1', atmos: false, bitrate: '448 kbps', sampleRate: '48 kHz' },
  { key: 'dtsx', name: 'DTS:X', formatId: 'dts-x', family: 'dts', label: 'DTS:X', codec: 'DTS-HD MA + DTS:X', channels: '7.1', atmos: false, bitrate: 'Variable', sampleRate: '48 kHz', bitDepth: '24-bit' },
  { key: 'dtshdma', name: 'DTS-HD Master Audio', formatId: 'dts-hd-ma', family: 'dts', label: 'DTS-HD Master Audio 5.1', codec: 'DTS-HD MA', channels: '5.1', atmos: false, bitrate: 'Variable', sampleRate: '48 kHz', bitDepth: '24-bit' },
  { key: 'pcm20', name: 'Stereo PCM', formatId: 'pcm', family: 'pcm', label: 'PCM 2.0', codec: 'LPCM', channels: '2.0', atmos: false, bitrate: '1.536 Mbps', sampleRate: '48 kHz', bitDepth: '16-bit' },
  { key: 'pcm71', name: 'Multichannel PCM 7.1', formatId: 'multichannel-pcm', family: 'pcm', label: 'Multichannel PCM 7.1', codec: 'LPCM', channels: '7.1', atmos: false, bitrate: '9.216 Mbps', sampleRate: '48 kHz', bitDepth: '24-bit' },
  { key: 'no-audio', name: 'No active audio', formatId: null, family: null, label: 'No audio', activity: 'no-audio' },
  { key: 'disconnected', name: 'Device disconnected', formatId: null, family: null, label: null, activity: 'disconnected' },
]

export function demoSnapshot(key: string): Snapshot {
  const s = DEMO_SCENARIOS.find((x) => x.key === key) ?? DEMO_SCENARIOS[0]
  const activity: Activity = s.activity ?? 'active'
  const active = activity === 'active'
  const now = Date.now() / 1000
  const audio: AudioState = {
    activity,
    activityNote: null,
    formatId: s.formatId,
    family: s.family,
    rawCode: null,
    formatLabel: d(s.label),
    codec: d(active ? s.codec ?? null : null),
    channels: d(active ? s.channels ?? null : null),
    atmos: d(active ? s.atmos ?? false : null),
    bitrate: d(active ? s.bitrate ?? null : null),
    sampleRate: d(active ? s.sampleRate ?? null : null),
    bitDepth: d(active ? s.bitDepth ?? null : null),
    transport: d(activity === 'disconnected' ? null : 'HDMI eARC'),
    outputDevice: d('Sonos Arc'),
    formatChangedAt: now - 42,
    lastSeen: activity === 'disconnected' ? now - 95 : now,
  }
  const range = active ? s.range ?? 'SDR' : null
  const sys = [
    { uuid: 'demo-bar', ip: '—', model: 'Sonos Arc', role: 'soundbar' as const, roleLabel: 'Front (soundbar)', channels: ['LF', 'RF'] },
    { uuid: 'demo-sub', ip: '—', model: 'Sonos Sub', role: 'sub' as const, roleLabel: 'Subwoofer', channels: ['SW'] },
    { uuid: 'demo-l', ip: '—', model: 'Sonos Era 100', role: 'surround-left' as const, roleLabel: 'Left surround', channels: ['LR'] },
    { uuid: 'demo-r', ip: '—', model: 'Sonos Era 100', role: 'surround-right' as const, roleLabel: 'Right surround', channels: ['RR'] },
  ]
  return {
    mode: 'demo',
    host: 'demo',
    serverTime: now,
    audio,
    video: {
      dynamicRange: d(range),
      pictureMode: d(range === 'Dolby Vision' ? 'dolbyHdrCinema' : range === 'HDR' ? 'hdrFilmMaker' : range ? 'filmMaker' : null),
      resolution: d(active ? s.res ?? '3840 × 2160' : null),
      frameRate: d(active ? '23.976 fps' : null),
      bitrate: d(active ? '15.2 Mbps' : null),
      codec: d(active ? 'HEVC' : null),
      streamRate: d(active ? '16.1 Mbps' : null),
    },
    devices: {
      sonos: { status: activity === 'disconnected' ? 'disconnected' : 'connected', name: 'Demo Room', model: 'Sonos Arc', ip: '—', software: '—', lastSeen: now, extras: { subEnabled: true, surroundEnabled: true }, system: sys },
      lg: { status: 'connected', paired: true, model: 'Demo TV', power: 'Active', soundOutput: 'external_arc', soundOutputLabel: 'HDMI eARC', appName: 'Demo App' },
    },
    history: [],
    lastActive: activity === 'active' ? null : { at: now - 300, label: 'Dolby Atmos (DD+)', formatId: 'dolby-atmos-ddp', channels: null, atmos: true },
  }
}
