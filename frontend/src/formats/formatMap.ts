/**
 * Central format map. Drives AudioFormatLogo, hero styling and demo data.
 * `logoFile`: name of an official asset the user may place in public/logos/.
 * Without that file a typographic treatment is used. Logos are never redrawn.
 */
import type { Family } from '../types/audio'

export interface FormatInfo {
  id: string
  family: Exclude<Family, null>
  brand: string        // small upper line, e.g. "DOLBY"
  product: string      // large line, e.g. "Atmos"
  qualifier?: string   // e.g. "via Dolby Digital Plus"
  logoFile: string     // e.g. "dolby-atmos.svg"
  atmos?: boolean
  dtsX?: boolean
}

export const FORMATS: Record<string, FormatInfo> = {
  'dolby-atmos-ddp': { id: 'dolby-atmos-ddp', family: 'dolby', brand: 'Dolby', product: 'Atmos', qualifier: 'Dolby Digital Plus', logoFile: 'dolby-atmos', atmos: true },
  'dolby-atmos-truehd': { id: 'dolby-atmos-truehd', family: 'dolby', brand: 'Dolby', product: 'Atmos', qualifier: 'Dolby TrueHD', logoFile: 'dolby-atmos', atmos: true },
  'dolby-atmos-mat': { id: 'dolby-atmos-mat', family: 'dolby', brand: 'Dolby', product: 'Atmos', qualifier: 'Dolby MAT 2.0', logoFile: 'dolby-atmos', atmos: true },
  'dolby-digital-plus': { id: 'dolby-digital-plus', family: 'dolby', brand: 'Dolby', product: 'Digital Plus', logoFile: 'dolby-digital-plus' },
  'dolby-digital': { id: 'dolby-digital', family: 'dolby', brand: 'Dolby', product: 'Digital', logoFile: 'dolby-digital' },
  'dolby-truehd': { id: 'dolby-truehd', family: 'dolby', brand: 'Dolby', product: 'TrueHD', logoFile: 'dolby-truehd' },
  'dolby-mc-pcm': { id: 'dolby-mc-pcm', family: 'dolby', brand: 'Dolby', product: 'Multichannel PCM', qualifier: 'Dolby MAT', logoFile: 'dolby-audio' },
  'dts': { id: 'dts', family: 'dts', brand: 'DTS', product: 'Digital Surround', logoFile: 'dts' },
  'dts-hd-ma': { id: 'dts-hd-ma', family: 'dts', brand: 'DTS-HD', product: 'Master Audio', logoFile: 'dts-hd-ma' },
  'dts-x': { id: 'dts-x', family: 'dts', brand: 'DTS', product: ':X', logoFile: 'dts-x', dtsX: true },
  'pcm': { id: 'pcm', family: 'pcm', brand: 'Linear', product: 'PCM', qualifier: 'Stereo', logoFile: 'pcm' },
  'multichannel-pcm': { id: 'multichannel-pcm', family: 'pcm', brand: 'Linear', product: 'PCM', qualifier: 'Multichannel', logoFile: 'pcm' },
}

export function formatInfo(id: string | null | undefined): FormatInfo | null {
  return id ? FORMATS[id] ?? null : null
}

/** Background accent per family; Atmos and DTS:X get their own tint. */
export function heroTone(info: FormatInfo | null, activity: string): string {
  if (activity === 'disconnected') return 'tone-alert'
  if (activity !== 'active' || !info) return 'tone-idle'
  if (info.atmos) return 'tone-atmos'
  if (info.dtsX) return 'tone-dtsx'
  return `tone-${info.family}`
}
