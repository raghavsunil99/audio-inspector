# Changelog

## 1.0.0 (2026-12-06)

First release.

### Monitoring
- Live Sonos audio format from `HTAudioIn`, with bitfield decoding for unknown codes.
- Channel map with per-speaker labels; speaker system from the Sonos zone topology.
- SDR / HDR / Dolby Vision inferred from the LG picture mode; live TV picture settings.
- Bitrate and resolution read by Gemini from a streaming app's stats overlay (TV screenshot or photo).
- Format history, room-microphone spectrum, setup checklist.

### Control
- Sonos sound controls (volume, mute, night sound, speech, loudness, sub, surrounds, height, EQ).
- LG TV controls: apps with TV icons, inputs, remote pad, screen, power off, Wake-on-LAN power on.
- TV Picture menu shortcut for brightness and picture mode.
- Sleep timer with optional volume fade.

### Automation & AI
- Per-app sound presets with safe restore, night-sound schedule, volume levelling with a cap.
- Gemini assistant with code-enforced limits.
- TV speed-up checklist.

### Platforms
- macOS: Node server + React dashboard. Android: standalone Capacitor app sharing the same engine.
- Full and minimal layouts, demo mode, OLED-black theme.
