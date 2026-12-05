# Audio Inspector · frontend

React 19 + Vite + TypeScript, CSS Modules. The same UI runs in the browser (talking to the Mac server)
and inside the Android app (Capacitor, with the engine running on the phone).

See the [main README](../README.md) for setup. Useful scripts here:

```bash
npm run dev     # Vite dev server (proxies /api and /ws to :8765)
npm run build   # production build into dist/
npm run apk     # build, sync Capacitor and assemble the Android APK
```
