/**
 * Sonos HTAudioIn code -> normalized format.
 *
 * Labels: Sonos' own strings, as collected by the SoCo project (MIT) in AUDIO_INPUT_FORMATS.
 * Codes are a bitfield: low byte = codec, bits 20-27 = layout as hex digits (0x51 -> "5.1").
 * Codes missing from the table are decoded from the bitfield and flagged verified=false.
 * Codec names are derived from the reported format, never measured.
 */
import type { Activity, Family } from './types'

export const AUDIO_INPUT_FORMATS: Record<number, string> = {
  0: 'No input connected',
  2: 'Stereo',
  7: 'Dolby 2.0',
  18: 'Dolby 5.1',
  21: 'No input',
  22: 'No audio',
  59: 'Dolby Atmos (DD+)',
  61: 'Dolby Atmos (TrueHD)',
  63: 'Dolby Atmos (MAT 2.0)',
  33554434: 'PCM 2.0',
  33554454: 'PCM 2.0 no audio',
  33554488: 'Dolby 2.0',
  33554490: 'Dolby Digital Plus 2.0',
  33554492: 'Dolby TrueHD 2.0',
  33554494: 'Dolby Multichannel PCM 2.0',
  84934658: 'Multichannel PCM 5.1',
  84934713: 'Dolby 5.1',
  84934714: 'Dolby Digital Plus 5.1',
  84934716: 'Dolby TrueHD 5.1',
  84934718: 'Dolby Multichannel PCM 5.1',
  84934721: 'DTS 5.1',
  118489090: 'Multichannel PCM 7.1',
  118489146: 'Dolby Digital Plus 7.1',
  118489148: 'Dolby TrueHD 7.1',
}

type CodecRow = [formatId: string | null, family: Family, codec: string | null, atmos: boolean, activity: Activity]

const CODEC_BYTE: Record<number, CodecRow> = {
  0x00: [null, null, null, false, 'no-input'],
  0x02: ['pcm', 'pcm', 'LPCM', false, 'active'],
  0x07: ['dolby-digital', 'dolby', 'AC-3', false, 'active'],
  0x12: ['dolby-digital', 'dolby', 'AC-3', false, 'active'],
  0x15: [null, null, null, false, 'no-input'],
  0x16: [null, null, null, false, 'no-audio'],
  0x38: ['dolby-digital', 'dolby', 'AC-3', false, 'active'],
  0x39: ['dolby-digital', 'dolby', 'AC-3', false, 'active'],
  0x3a: ['dolby-digital-plus', 'dolby', 'E-AC-3', false, 'active'],
  0x3b: ['dolby-atmos-ddp', 'dolby', 'E-AC-3 + JOC', true, 'active'],
  0x3c: ['dolby-truehd', 'dolby', 'MLP (TrueHD)', false, 'active'],
  0x3d: ['dolby-atmos-truehd', 'dolby', 'MLP (TrueHD) + Atmos', true, 'active'],
  0x3e: ['dolby-mc-pcm', 'dolby', 'Dolby MAT (PCM)', false, 'active'],
  0x3f: ['dolby-atmos-mat', 'dolby', 'Dolby MAT 2.0', true, 'active'],
  0x41: ['dts', 'dts', 'DTS (core)', false, 'active'],
}

const LAYOUTS: Record<number, string> = {
  0x20: '2.0', 0x21: '2.1', 0x30: '3.0', 0x31: '3.1',
  0x50: '5.0', 0x51: '5.1', 0x70: '7.0', 0x71: '7.1',
}
const LAYOUT_SET = new Set(Object.values(LAYOUTS))

export interface Decoded {
  rawCode: number | null
  label: string | null
  verified: boolean
  activity: Activity
  formatId: string | null
  family: Family
  codec: string | null
  channels: string | null
  atmos: boolean | null
}

export function decode(code: number | null | undefined): Decoded {
  if (code === null || code === undefined || code < 0 || Number.isNaN(code)) {
    return { rawCode: code ?? null, label: null, verified: false, activity: 'unknown', formatId: null, family: null, codec: null, channels: null, atmos: null }
  }
  const known = AUDIO_INPUT_FORMATS[code]
  const verified = known !== undefined
  const low = code & 0xff
  const layoutByte = (code >>> 20) & 0xff
  const row: CodecRow = CODEC_BYTE[low] ?? [null, null, null, false, 'active']
  let [formatId] = row
  const [, family, codec, atmos, activity] = row
  let channels: string | null = LAYOUTS[layoutByte] ?? null

  // Legacy small codes (7, 18) have no layout bits: use Sonos' own label.
  // Never for Atmos: "MAT 2.0" is a version, not a layout.
  if (!channels && verified && !atmos) {
    const m = known.match(/\b(\d\.\d)\b/)
    if (m && LAYOUT_SET.has(m[1])) channels = m[1]
  }
  if (formatId === 'pcm' && channels && channels !== '2.0') formatId = 'multichannel-pcm'

  return {
    rawCode: code,
    label: known ?? `Unrecognised code ${code}`,
    verified,
    activity,
    formatId,
    family,
    codec,
    channels,
    atmos,
  }
}
