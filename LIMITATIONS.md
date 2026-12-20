# Limitations

Checked against a Sonos Arc (S2, app 18.2) with a Sonos Sub and two Era 100 surrounds, and an LG
OLED55C46LA, on 5 Dec 2026.

## What is real

| Information | Source | Notes |
|---|---|---|
| Audio format | Sonos `GetZoneInfo` → `HTAudioIn` | Same data as the Sonos app's "audio format". Labels come from the SoCo project's code table. |
| Channel layout (2.0 / 5.1 / 7.1) | Sonos format code | Not reported for Atmos codes. Sonos gives no bed layout for those. |
| Atmos yes/no | Sonos format code | Only when the code says Atmos. Never inferred from channel count. |
| Codec name (AC-3, E-AC-3…) | **Derived** from the format | Labelled "derived". It's a naming of the reported format, not a measurement. |
| Speaker system (Arc, Sub, Era 100 L/R) | Sonos `GetZoneGroupState` | Channel roles as Sonos assigns them (LF/RF, SW, LR, RR). |
| Volume, mute, night sound, speech enhancement, loudness, sub/surround on and level, height level, bass, treble | Sonos `RenderingControl` | Read and **controllable** from the Sound controls panel. Commands are sent only when you change a control. |
| TV sound output, app, play state, power, volume, picture mode, app list with icons, inputs | LG webOS SSAP | Read live from the TV. |
| TV controls: launch app, switch input, remote keys (arrows, OK, back, home, play, pause, rewind, fast forward), screen off/on, power off, power on | LG webOS SSAP, Wake-on-LAN for power on | Sent only when you press a control. Needs a pairing made after controls were added. |
| SDR / HDR / Dolby Vision | **Inferred** from LG picture mode | LG keeps separate picture modes per signal type (e.g. `filmMaker` vs `hdrFilmMaker` vs `dolbyHdr…`). Labelled "inferred". All three readings depend on this naming rule and still need one switch test with SDR, HDR10 and Dolby Vision content. Changes arrive live (the TV confirms the subscription). HDR10, HDR10+ and HLG all show as "HDR". |
| Room spectrum / level | Microphone (Mac or phone) | Acoustic room sound, opt-in, not the eARC signal. |

## Not available with this hardware

- **Bitrate and resolution come only from the app's own stats overlay.** The app screenshots the TV
  (supported `tv/executeOneShot` command, 960×540) and Gemini reads the overlay; "Keep reading" repeats
  this every 30 s for up to 30 min (one Gemini request each). A photo also works.
  Screenshots work for YouTube (tested: a real frame came back). Whether Netflix, Prime Video and
  JioHotstar screenshots are blacked out by copy protection is untested.
- **Bitrate is never measured by the app itself.** The source is the streaming app's own stats screen,
  read by Gemini. It is a one-off reading, can be misread, and only exists where the app has such a
  screen (reported for Netflix; not confirmed for Prime Video or JioHotstar). The router offers no
  traffic counters (no UPnP gateway service answered).
- **Stream download rate (LG Developer Mode, Mac only).** With the TV in Developer Mode and the
  webOS CLI set up (`ares-setup-device`, which saves `~/.webos/tv/novacom-devices.json` and the key in
  `~/.ssh`), the Mac server keeps one SSH session to the TV's jailed shell and reads the Wi-Fi/Ethernet
  byte counters once a second. While the foreground app plays it shows a 30–60 s average. This is
  the whole TV's download (video + audio + subtitles + overhead), so it reads close to, but above,
  the encoded bitrate, and high while the app fills its buffer after starting or seeking. It resets
  on app or stream change. It is labelled "measured", never as video or audio bitrate. The
  dev-mode session expires unless renewed in the Developer Mode app; the value then shows
  "Unavailable" and the app retries every minute. Not on Android (no SSH in the phone app).
  Checked on 20 Dec 2026 on the C4: in the dev-mode shell the webOS bus (`luna-send-pub`) answers
  nothing, and the video decoder, display and audio DSP status files (`/proc/lxvdec`, `/proc/lxvo`,
  `/proc/sdec`, `/proc/aaudio`) are root-only. So Developer Mode gives no codec, resolution or
  per-stream audio/video bitrate.
- **Audio bitrate.** Neither Sonos nor LG exposes it. Checked: Sonos UPnP, the Sonos diagnostic pages
  (`/status`, `/support/review`), and every LG service this app can reach. Getting it would need the
  bitstream itself, via an HDMI eARC analyzer plus Dolby/DTS frame-header parsing. Shown as
  "Unavailable".
- **Direct brightness/picture sliders.** Reading picture settings works. The official command to change
  them returns `401 insufficient permissions` for any outside app, so instead the app opens the TV's
  own Picture menu (supported launch command) and its arrow keys work that menu. Confirmed working
  on the C4 on 6 Dec 2026.
  Other apps change them through an unofficial workaround on the TV's notification system; it
  hasn't been used here.
- **Title, poster or thumbnail of what's playing.** The TV reports only the app and whether it is
  playing or paused. The app's own icon is shown instead.
- **Sample rate, bit depth.** Not reported.
- **Video resolution (HD / 4K) and frame rate.** webOS doesn't expose them over SSAP (the related
  services return 404 or "insufficient permissions").
- **Video bitrate.** It stays inside the streaming app (Netflix, Prime…) and never leaves it.
- **DTS:X, DTS-HD Master Audio.** The Arc decodes only the DTS core, so these can't be detected.
  They appear only in demo mode.
- **ARC vs eARC.** LG reports `external_arc` for both.
- **TV "Digital Sound Output" and eARC settings.** Not exposed. These are listed as manual checks.
- **Source vs decoded output.** Sonos reports what arrives at its HDMI input. If the TV transcodes,
  that's what you'll see.

## Integration notes

- LG pairing uses an unsigned manifest with PROMPT pairing. The signed manifest that common
  open-source libraries use is rejected by current C4 firmware
  (`403 Pairing rejected: blacklisted certificate detected`).
- Automations run on one device at a time ("Run automations on this device"). On the phone they
  run only while the app is open, and on the Mac only while it's awake with the server running.
  Volume, mute and night sound are never part of a preset; night sound belongs to the schedule.
- Volume levelling is off by default. It learns an app's volume when you leave it, restores it when
  you come back, and never goes above the cap (default 40). Covered by tests; not yet seen live.
- Sleep timer: start, extend and cancel were tested live. Its end (the fade and turning the TV off)
  wasn't run, so the first real use is the test. On the phone it only works while the app is open.
  If the app wasn't running when the timer ended, nothing is turned off later.
- Presets apply only when the TV's app actually changes, so reconnecting doesn't undo manual
  changes. The TV in standby or unreachable for over a minute counts as leaving the app; screen
  off and the screensaver don't. What presets changed is saved, so a restart doesn't lose it.
- Automation rules are covered by `npm test` (18 cases, incl. restarts, quick app switches and volume levelling). On the real devices only "Apply now" was run, with
  settings equal to the current ones (no audible change). A real app switch and a real schedule
  crossing haven't been seen yet.
- Gemini assistant: tested live with gemini-3.1-flash-lite on 5 Dec 2026. Answers about the
  current format, bitrate, speakers and settings matched the devices; follow-up questions worked;
  an unknown app was refused; "TV off" started the 1-minute timer; a setting already on was
  reported as already on. Tool limits are also covered by `npm test`.
- Photo reader: tested with a drawn test image of a stats screen (all six values read exactly; a
  blank image was rejected). Not yet tested with a real photo of the TV.
- The "Press Info on TV" key hasn't been pressed in testing.
- TV speed-up checklist (Settings): four settings are read live from the TV (Home Promotion, Home
  Auto Launch, Quick Start+, Live Plus). The others can't be read and are manual checks. The app
  never changes any of them, and the menu paths shown weren't checked against the C4's own menus.
- TV controls were built but not pressed during testing, because each one interrupts playback. Confirmed without pressing: the remote-key socket opens, the app list, inputs and icons load, and the TV has Wake-on-LAN enabled. App launch, input switch, key presses, screen off and power off/on still need a first real press.
- Power on only works if the TV keeps its network connection in standby (the TV's Wake-on-LAN setting is on) and after the app has connected once while the TV was on.
- The Mac server listens on 127.0.0.1 only and refuses API calls from other websites' pages.
- Sound controls are hidden in demo mode, so demo never changes a real device.
- Controls were tested on the Mac: every command was accepted with its current value, and volume was moved one step and back. Toggles and level sliders haven't been moved to new values, and controls haven't been used from a real phone.
- The Mac and the phone each pair with the TV separately (each has its own client key).
- The TV's WebSocket uses a self-signed certificate. Certificate checks are skipped only for
  private-network addresses (the Android plugin refuses any non-LAN host).
- The Android app targets SDK 35. Newer targets add local-network permission gating, which isn't
  needed for a sideloaded app.
- The phone app polls only while it's open.
- Not yet tested on a real phone: automatic discovery on Wi-Fi, pairing from the phone, and the microphone permission prompt. The emulator test used manual IPs, because emulators can't see multicast discovery. If the phone finds nothing, enter the IPs in Settings.
- Sonos is polled every 1.5 s (adjustable). Speaker topology and EQ refresh every 10 s.
- IPs come from discovery. If the TV's IP changes, the app looks it up again. Manual IPs can be set
  in Settings.
