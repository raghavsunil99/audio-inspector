# Build Audio Inspector — Real-Time Home Theatre Audio Monitor

Act as a senior full-stack engineer, audio systems engineer and premium UI designer. Build **Audio Inspector**: a local web app on my MacBook that shows, in real time, what audio format my Sonos Arc is receiving from my LG TV, with a premium home-theatre look.

Real data first. Never fabricate, estimate or infer a technical value. Anything not reported by a device shows **"Unavailable"**.

---

## 1. Hardware (verified on my network, 5 Dec 2026)

| Device | Details |
|---|---|
| TV | LG OLED55C46LA (C4), webOS, `<tv-ip>`, SSDP `urn:lge-com:service:webos-second-screen:1`, SSAP ports 3000/3001 open |
| Soundbar | Sonos Arc, `<soundbar-ip>`, software 94.1-75110 (S2 app 18.2) |
| Link | HDMI eARC |
| Computer | MacBook Pro M5, macOS, Brave/Chrome |

IPs are DHCP-assigned. Always discover; never hard-code. Let me set an IP manually in Settings as a fallback.

## 2. Known starting points (already proven, build on these)

**Sonos — the main data source.** The Arc reports its current input format over local UPnP with no cloud and no API key:

- `DeviceProperties.GetZoneInfo` on port 1400 returns `HTAudioIn` (an integer).
- Proof of concept: an early proof-of-concept script (since replaced by `engine/sonos.ts`) (Python + SoCo 0.32.5). Run on 5 Dec 2026 it returned `HTAudioIn=84934714 → "Dolby Digital Plus 5.1"`.
- SoCo's `AUDIO_INPUT_FORMATS` table maps known codes. The codes look like a bitfield: low byte = codec (0x02 PCM, 0x39 DD, 0x3A DD+, 0x3B DD+ Atmos, 0x3C TrueHD, 0x3D TrueHD Atmos, 0x3E Multichannel PCM, 0x3F Atmos MAT 2.0, 0x41 DTS), high bytes = channel layout (0x02… 2.0, 0x0510… 5.1, 0x0710… 7.1). Use the table first. For unknown codes, show the raw code and a "decoded from bitfield (unverified)" label, and log it so I can confirm it against the Sonos app.
- Also read (read-only): model, room name, software version, night mode, speech enhancement, sub/surround status.

**LG webOS — secondary source.** SSAP over WebSocket (port 3000, or 3001 with TLS). First connection needs a one-time pairing that I accept on the TV, and the client key is stored locally. It can give: power state, foreground app (Netflix, Prime, etc.), volume, and sound output (e.g. `external_arc`). It does **not** report audio codec, so don't try to get it there.

## 3. Hard limits (document these in the app and in LIMITATIONS.md)

1. **Bitrate:** no Sonos or LG API reports it. Show "Unavailable", and never calculate one from the codec or channel count. A real figure would need an HDMI eARC analyzer plus Dolby frame-header parsing. That's a possible future plugin, not part of this build.
2. **Sample rate / bit depth:** not reported. Show "Unavailable".
3. **DTS:** the Arc decodes only DTS Digital Surround (5.1 core). DTS:X and DTS-HD MA can't be detected on this hardware, so they appear only in demo mode.
4. **TrueHD:** arrives only through passthrough from a disc player or similar. Streaming apps send Atmos as DD+ (JOC).
5. **Atmos:** only when the reported format says Atmos. Never infer it from the channel count.
6. **Signal visualisation:** no access to eARC samples. Real visualisation may only use the **MacBook microphone**, labelled "Room microphone", off by default and started by me. Any decorative motion must be labelled as decorative.

## 4. Architecture

- **Backend:** Python 3 + FastAPI + SoCo (or an equivalent direct SOAP client) + an LG SSAP client. It handles discovery (SSDP), polling or UPnP event subscription for Sonos, a WebSocket push to the frontend, and a REST API for settings and status. Browsers can't do SSDP or speaker SOAP, so this backend is required.
- **Frontend:** React + TypeScript + Vite, plain CSS / CSS Modules with CSS variables (no Tailwind), Lucide icons.
- **Layers:** discovery → device adapters (sonos, lg-webos, future ones) → normalizer → state store → WebSocket → UI. The frontend only sees a normalized `AudioState`:
  ```ts
  type Sourced<T> = { value: T | null; source: 'sonos' | 'lg' | 'demo' | 'mic'; verified: boolean };
  interface AudioState {
    formatId: string | null;            // e.g. 'dolby-digital-plus'
    formatLabel: Sourced<string>;        // exact device string
    rawCode: number | null;
    channels: Sourced<'2.0'|'5.1'|'7.1'>;
    atmos: Sourced<boolean>;
    codec: Sourced<string>;              // derived only from the reported format
    bitrate: Sourced<string>;            // always null with current hardware
    sampleRate: Sourced<string>;
    bitDepth: Sourced<string>;
    transport: Sourced<string>;          // 'HDMI eARC' from LG sound output if reported
    activity: 'active' | 'no-audio' | 'no-input' | 'disconnected';
    updatedAt: string;
  }
  ```
- One command starts everything (e.g. `npm run dev` runs the backend and Vite together). Include a README and LIMITATIONS.md.

## 5. UI

Premium dark home-theatre style (inspired by Sonos, Apple TV and high-end AV receivers). Not a SaaS admin panel.

Palette (CSS variables): bg `#101114`, card `#191B20`, secondary `#22252B`, text `#FFFFFF`, muted `#9298A3`, accent `#8B9DFF`, success `#42D69B`.

- **Header:** app mark, Sonos device name and connection dot, LG status, monitoring status, settings.
- **Hero:** large `AudioFormatLogo`, format name, channel badge (5.1 etc.), Atmos badge if reported, "TV → HDMI eARC → Sonos Arc" path, last-updated time. The background glow changes subtly with format family (Dolby / DTS / PCM).
- **Details cards:** codec, bitrate, channels, sample rate, bit depth, spatial audio, transport, device. Each card shows its source and shows "Unavailable" honestly.
- **Channel map:** top-down speaker layout for 2.0 / 5.1 / 7.1, from the reported layout only. Show Atmos as a separate overlay, not as extra channels.
- **States:** NO ACTIVE AUDIO (codes 21/22 or "no audio" variants), NO INPUT, DEVICE DISCONNECTED (with retry/backoff), plus the last detected format.
- **Format history:** a small timeline of format changes this session.
- **Setup checklist:** C4 eARC on and Digital Sound Output set to Passthrough/Auto (otherwise the TV may send PCM), and Sonos TV audio settings.
- Responsive from laptop down to phone width. Smooth but restrained transitions on format change.

### AudioFormatLogo
`<AudioFormatLogo format="dolby-atmos" />` driven by one central format map (id → label, family, logo file, fallback text). It loads official SVG/PNGs from `public/logos/` if I've added them. Otherwise it uses a clean typographic treatment. Don't download, trace or redraw trademarked logos.

## 6. Settings
Discovery (rescan, pick a device, manual IP), LG pairing (start / forget key), poll interval, optional room-mic toggle, demo mode, and an integration-status panel showing what each source does and doesn't report.

## 7. Demo mode
Formats: Dolby Atmos (DD+), Dolby Atmos (TrueHD), DD+ 5.1, TrueHD 7.1, DTS:X, DTS-HD MA, Stereo PCM, Multichannel PCM 5.1/7.1, Dolby Digital 5.1, and every state screen. Show a persistent **DEMO DATA** banner, and set `source: 'demo'` on every value. Live and demo data are never shown together.

## 8. Process (stop at each checkpoint and show me)
1. **Backend live check:** extend the PoC into the backend. Watch log: I switch content (Netflix Atmos title, YouTube stereo, TV menu, pause) and confirm the readings match the Sonos app. **Checkpoint.**
2. **LG pairing:** pair once, show what SSAP returns. **Checkpoint.**
3. **Frontend:** build it against demo mode, then the live WebSocket.
4. **Testing:** format switches, pause/no-audio, unplug/reboot Arc (disconnect + recovery), unknown code handling, LG offline.

## 9. Rules
No fabricated values. No bitrate estimates. No Atmos-from-channels. Source format and decoded output are separate concepts. Demo is never mixed with live data. Local network only, no cloud. No Tailwind. Document every limitation.
