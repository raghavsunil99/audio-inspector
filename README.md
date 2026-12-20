<div align="center">

<img src="frontend/public/favicon.svg" width="72" alt="Audio Inspector logo" />

# Audio Inspector

**A real-time home-theatre monitor and remote for Sonos soundbars and LG webOS TVs.**

See exactly what your soundbar is receiving (Dolby Atmos, Dolby Digital Plus, TrueHD, PCM, DTS), which speaker plays each channel, and whether the TV is in SDR, HDR or Dolby Vision. Then control the sound, the TV and automations from your Mac or Android phone.

[![CI](https://github.com/raghavsunil99/audio-inspector/actions/workflows/ci.yml/badge.svg)](https://github.com/raghavsunil99/audio-inspector/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![React](https://img.shields.io/badge/React-19-61dafb)
![Platforms](https://img.shields.io/badge/platforms-macOS%20%C2%B7%20Android-8b9dff)
![License](https://img.shields.io/badge/license-MIT-42d69b)

<img src="docs/screenshots/hero-atmos.png" alt="Audio Inspector dashboard showing Dolby Atmos (demo data)" width="900" />

<sub>Screenshot uses the built-in demo mode. Every simulated value is labelled DEMO.</sub>

</div>

---

## Contents

- [Why](#why)
- [Features](#features)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [Android app](#android-app)
- [How it works](#how-it-works)
- [Accuracy rules](#accuracy-rules)
- [Project structure](#project-structure)
- [Development](#development)
- [Limitations](#limitations)
- [License](#license)

## Why

Streaming apps rarely tell you what audio you are actually getting. Your soundbar knows, but its own app buries it a few screens deep. Audio Inspector reads it straight from the devices on your local network and shows it the moment it changes, with no cloud service and no account.

It is built for a **Sonos Arc + Sub + 2 × Era 100** on an **LG OLED C4** over HDMI eARC, and works with any Sonos home-theatre soundbar (Arc, Arc Ultra, Beam, Ray, Playbar, Playbase, Amp) and LG webOS TV.

## Features

### Monitoring
| | |
|---|---|
| **Live audio format** | Dolby Atmos (via DD+, TrueHD or MAT), Dolby Digital Plus, Dolby Digital, TrueHD, Multichannel PCM, stereo PCM, DTS. Updates within about 1.5 s. |
| **Channel map** | A top-down view of the signal's layout (2.0 / 5.1 / 7.1), with Atmos height shown separately and each channel labelled with the Sonos speaker that plays it. |
| **Speaker system** | Soundbar, sub and surrounds read from the Sonos topology, with each speaker's role. |
| **Video** | SDR / HDR / Dolby Vision, inferred from the TV's picture mode, plus the live TV picture settings. |
| **Stream download rate** | With the TV in Developer Mode (Mac only): the TV's measured network download while an app plays, averaged over 30–60 s. Close to the stream's video + audio bitrate, labelled as a download rate. |
| **Bitrate & resolution** | Read from a streaming app's own stats overlay: the app takes a TV screenshot and Gemini reads the numbers. Optional, and labelled as such. |
| **History** | Every format change this session, with times. |

### Control
| | |
|---|---|
| **Sound** | Volume, mute, night sound, speech enhancement, loudness, sub and surround on/off and level, height level, bass, treble. |
| **TV** | App launcher with the TV's own icons, HDMI inputs, a remote pad, screen off, power off, and power on over Wake-on-LAN. |
| **Picture** | Opens the TV's own Picture menu, driven by arrow keys in the app, for brightness and picture mode. |
| **Sleep timer** | 15 min to 2 h, turning the TV or just the screen off, with an optional volume fade. |

### Automation & AI
| | |
|---|---|
| **Per-app presets** | Sound settings applied when an app opens on the TV and restored when you leave. Manual changes are kept. |
| **Night-sound schedule** | Switches at set times, across midnight, and survives the Mac sleeping. |
| **Volume levelling** | Each app returns to the volume you last used in it, never above a cap you set. |
| **Gemini assistant** | Ask "why isn't this Atmos?" or say "night sound on, TV off in 45 minutes". Limits are enforced in code. |
| **TV speed-up checklist** | Reads the TV settings that affect speed and shows which ones to change. |

### Design
Dark, cinematic UI with a **full** and a **minimal** layout, a **demo mode** with eleven scenarios, responsive from phone to desktop, and an OLED-black theme.

## Screenshots

| Technical details & channel map (demo) | Phone layout (demo) |
|---|---|
| <img src="docs/screenshots/details-channels.png" alt="Video details, channel map and speaker system" /> | <img src="docs/screenshots/mobile.png" alt="Phone layout showing Dolby TrueHD 7.1" width="260" /> |

| Sound controls (live) | TV controls with the TV's own app icons (live) |
|---|---|
| <img src="docs/screenshots/sound-controls.png" alt="Sound controls panel" /> | <img src="docs/screenshots/tv-controls.png" alt="TV controls panel" /> |

| Minimal layout (live) | Sleep timer & TV picture (live) |
|---|---|
| <img src="docs/screenshots/minimal.png" alt="Minimal layout" /> | <img src="docs/screenshots/sleep-picture.png" alt="Sleep timer and TV picture settings" /> |

## Quick start

**Requirements:** Node.js 20+, a Mac on the same network as the soundbar and TV.

```bash
git clone https://github.com/raghavsunil99/audio-inspector.git
cd audio-inspector
npm run setup     # install dependencies
npm run dev       # server on :8765, dashboard on http://localhost:5173
```

Open **http://localhost:5173**. The Sonos soundbar is found automatically.

**Pair the LG TV:** Settings → LG TV → **Pair**, then accept the prompt on the TV.

**Optional, Gemini:** Settings → Gemini assistant → paste your API key from [Google AI Studio](https://aistudio.google.com). The key is stored only on your machine and never shown in the UI again.

**No hardware handy?** Settings → **Demo mode** shows every format with clearly labelled sample data.

For a single-port production build: `npm start` (serves the dashboard from `http://localhost:8765`).

## Android app

The same dashboard runs as a standalone Android app. The engine runs on the phone and talks to the devices directly, so the Mac doesn't need to be on.

```bash
npm run apk       # → release/AudioInspector.apk
adb install -r release/AudioInspector.apk
```

Requires JDK 21 and the Android SDK (Homebrew defaults are used; override with `JAVA_HOME` / `ANDROID_HOME`). The build is debug-signed, for sideloading. The phone pairs with the TV separately from the Mac.

## How it works

```
                 ┌──────────────── engine/ (TypeScript, shared) ────────────────┐
 Sonos  ──UPnP───┤ sonos.ts       GetZoneInfo.HTAudioIn · zone topology · EQ      │
 LG TV  ──SSAP───┤ lg.ts          app · power · picture mode · controls · capture  ├─► Snapshot
 Gemini ──HTTPS──┤ assistant.ts   tool-calling assistant · stats-overlay reader    │
                 │ automations.ts presets · night schedule · volume levelling      │
                 └───────────────────────────┬───────────────────────────────────┘
                              Transport (http · ssdp · websocket · udp)
          macOS: server/node-transport.ts            Android: NetBridgePlugin.java
          → server/index.ts (REST + WebSocket)       → engine runs inside the app
                              ▼                                  ▼
                        frontend/ (React 19 + Vite): one UI on both platforms
```

- **Sonos:** `DeviceProperties.GetZoneInfo` returns `HTAudioIn`, a bitfield (low byte = codec, bits 20–27 = channel layout) that is decoded against Sonos' own label table.
- **LG:** SSAP over a secure WebSocket on port 3001. Pairing uses an unsigned manifest with `PROMPT` pairing, because current C4 firmware rejects the shared signed manifest that open-source clients use (`403 … blacklisted certificate`).
- **One engine, two hosts:** the same TypeScript runs in Node on the Mac and in the Android WebView. Only the network transport differs; Android uses a small native plugin for UDP multicast, LAN HTTP and self-signed TLS.

## Accuracy rules

These are enforced in code:

- No value is ever estimated. Anything a device doesn't report shows **Unavailable**, with the reason.
- Every value carries its **source** (Sonos, LG TV, demo, photo or overlay) and whether it is derived or inferred.
- Atmos is shown only when the soundbar reports Atmos, never inferred from the channel count.
- Demo data is never mixed with live data, and every simulated value is labelled DEMO.
- Mute is never automated. Volume changes automatically only through levelling, which is opt-in and capped.

## Project structure

```
engine/            Shared device engine (no platform imports)
  formats.ts         HTAudioIn decoding
  sonos.ts           Discovery, polling, topology, sound controls
  lg.ts              SSAP client, monitor, TV controls, screenshot
  automations.ts     Presets, night schedule, volume levelling (pure logic)
  assistant.ts       Gemini tool-calling and stats-overlay reading
  hub.ts             Normaliser: device states → Snapshot
  engine.ts          Orchestration, config, sleep timer
server/            macOS host: REST + WebSocket, Node transport, tests
frontend/          React UI (CSS Modules, no Tailwind) + Capacitor Android project
docs/              Screenshots and the original design brief
LIMITATIONS.md     What the hardware can and cannot report, and what is untested
```

## Development

```bash
npm test            # 32 tests: automation rules + assistant safety limits (no devices or key needed)
npm run typecheck   # strict TypeScript across engine, server and frontend
npm run build       # production web build
```

The tests use a fake clock, a fake soundbar and a scripted stand-in for Gemini, so they run anywhere. CI runs type checks, tests and the web build on every push.

### API (Mac server, `127.0.0.1:8765`)

| Method | Path | |
|---|---|---|
| `GET` | `/api/state` · `WS /ws` | Current snapshot; pushed on every change |
| `GET` `PUT` | `/api/settings` | Manual IPs, poll interval, Gemini key (write-only) |
| `POST` | `/api/sonos/control` `{key, value}` | Sound settings |
| `POST` | `/api/lg/control` `{action, id}` | TV controls |
| `GET` `PUT` | `/api/automations` | Presets, schedule, levelling |
| `POST` `DELETE` | `/api/sleep` | Sleep timer |
| `POST` | `/api/assistant` `{history}` | Gemini assistant |
| `POST` | `/api/assistant/stats/tv` | Read the stats overlay from a TV screenshot |

The server binds to localhost only and rejects requests from other websites' pages.

## Limitations

Some things the hardware doesn't expose. Neither device reports bitrate or sample rate directly. DTS:X and DTS-HD MA can't be detected on an Arc (it decodes the DTS core only). LG blocks outside apps from changing picture settings, which is why the app drives the TV's own menu instead. See **[LIMITATIONS.md](LIMITATIONS.md)** for the full list, including what has and hasn't been tested on real hardware.

## License

[MIT](LICENSE). Dolby, Dolby Atmos, DTS, Sonos and LG are trademarks of their respective owners. This project is not affiliated with or endorsed by them, and it ships no official logos (it uses its own typographic treatment).
