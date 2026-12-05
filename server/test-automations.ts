/** Automation rule tests with a fake clock and fake soundbar. Run: npm test */
import assert from 'node:assert/strict'
import { AutomationRunner, inWindow, sanitizeAutomations, type RunnerState, type SoundValues } from '../engine/automations'
import type { Automations } from '../engine/types'

let clock = new Date(2026, 11, 5, 20, 0)
let online = true
let sb: SoundValues = { volume: 25, nightMode: false, speechEnhancement: false, loudness: true, subEnabled: true, subGain: 2, surroundEnabled: true, surroundLevel: 4, heightLevel: 6, bass: 0, treble: 2 }
const sent: string[] = []

const cfg = (over: Partial<Automations> = {}): Automations => sanitizeAutomations({
  enabled: true,
  restoreOnLeave: true,
  presets: [
    { appId: 'hotstar', title: 'JioHotstar', settings: { speechEnhancement: true, subGain: -2 } },
    { appId: 'netflix', title: 'Netflix', settings: { subGain: 6, heightLevel: 8 } },
  ],
  night: { enabled: false, start: '23:00', end: '07:00' },
  ...over,
})

let applyDelay = 0
let savedState: RunnerState | null = null
function runner(c: Automations, saved?: RunnerState | null) {
  sent.length = 0
  return new AutomationRunner(c, {
    now: () => clock,
    values: () => (online ? { ...sb } : null),
    apply: async (k, v) => {
      if (applyDelay) await new Promise((r) => setTimeout(r, applyDelay))
      sb = { ...sb, [k]: v }; sent.push(`${k}=${v}`)
    },
    onLog: () => {},
    onState: (s) => { savedState = JSON.parse(JSON.stringify(s)) },
  }, saved)
}
const settle = () => new Promise((r) => setTimeout(r, 5))
let passed = 0
async function test(name: string, fn: () => Promise<void>) {
  await fn()
  passed++
  console.log(`  ok  ${name}`)
}

await test('window maths, incl. across midnight', async () => {
  const at = (h: number, m = 0) => new Date(2026, 0, 1, h, m)
  assert.equal(inWindow(at(23, 30), '23:00', '07:00'), true)
  assert.equal(inWindow(at(3), '23:00', '07:00'), true)
  assert.equal(inWindow(at(7), '23:00', '07:00'), false)
  assert.equal(inWindow(at(12), '23:00', '07:00'), false)
  assert.equal(inWindow(at(14), '13:00', '15:00'), true)
  assert.equal(inWindow(at(15), '13:00', '15:00'), false)
})

await test('preset applies on app change, restores on leaving', async () => {
  const r = runner(cfg())
  r.setApp('amazon'); await settle()
  assert.deepEqual(sent, [])
  r.setApp('hotstar'); await settle()
  assert.deepEqual(sent, ['speechEnhancement=true', 'subGain=-2'])
  sent.length = 0
  r.setApp('youtube'); await settle()
  assert.deepEqual(sent.sort(), ['speechEnhancement=false', 'subGain=2'])
})

await test('preset → preset keeps the original baseline', async () => {
  const r = runner(cfg())
  r.setApp('hotstar'); await settle()
  r.setApp('netflix'); await settle()
  // speechEnhancement only in hotstar's preset -> restored; subGain, height from netflix
  assert.equal(sb.speechEnhancement, false)
  assert.equal(sb.subGain, 6)
  assert.equal(sb.heightLevel, 8)
  r.setApp('youtube'); await settle()
  assert.equal(sb.subGain, 2)
  assert.equal(sb.heightLevel, 6)
})

await test('reconnect to the same app does not re-apply', async () => {
  const r = runner(cfg())
  r.setApp('hotstar'); await settle()
  sb.subGain = 0 // user tweaks by hand
  sent.length = 0
  r.setApp(null); r.setApp('hotstar'); await settle() // brief TV reconnect
  assert.deepEqual(sent, [])
  assert.equal(sb.subGain, 0)
  r.setApp('youtube'); await settle()
})

await test('manual change survives the restore', async () => {
  sb.subGain = 2
  const r = runner(cfg())
  r.setApp('hotstar'); await settle()
  sb.subGain = 5 // user's own choice while in Hotstar
  sent.length = 0
  r.setApp('youtube'); await settle()
  assert.equal(sb.subGain, 5)
  assert.deepEqual(sent, ['speechEnhancement=false'])
  sb.subGain = 2
})

await test('soundbar offline: waits, then applies on reconnect', async () => {
  const r = runner(cfg())
  online = false
  r.setApp('hotstar'); await settle()
  assert.deepEqual(sent, [])
  online = true
  await r.flush()
  assert.deepEqual(sent, ['speechEnhancement=true', 'subGain=-2'])
  r.setApp('youtube'); await settle()
})

await test('TV off for over a minute counts as leaving the app', async () => {
  const r = runner(cfg())
  r.setApp('hotstar'); await settle()
  sent.length = 0
  r.setApp(null)
  clock = new Date(clock.getTime() + 30_000); await r.tick()
  assert.deepEqual(sent, [])
  clock = new Date(clock.getTime() + 40_000); await r.tick()
  assert.deepEqual(sent.sort(), ['speechEnhancement=false', 'subGain=2'])
})

await test('volume, mute and night sound cannot be in a preset', async () => {
  assert.throws(() => cfg({ presets: [{ appId: 'x', title: 'X', enabled: true, settings: { volume: 90 } as never }] }))
  assert.throws(() => cfg({ presets: [{ appId: 'x', title: 'X', enabled: true, settings: { nightMode: true } as never }] }))
})

await test('schedule: startup inside window turns night sound on once', async () => {
  clock = new Date(2026, 11, 5, 23, 30)
  sb.nightMode = false
  const r = runner(cfg({ night: { enabled: true, start: '23:00', end: '07:00' } }))
  await r.tick()
  assert.deepEqual(sent, ['nightMode=true'])
  sb.nightMode = false // user turns it off by hand
  sent.length = 0
  clock = new Date(2026, 11, 6, 2, 0); await r.tick()
  assert.deepEqual(sent, []) // left alone until the next crossing
  clock = new Date(2026, 11, 6, 7, 1); await r.tick()
  assert.deepEqual(sent, []) // already off: nothing to send
})

await test('schedule: sleeping through the start still triggers', async () => {
  clock = new Date(2026, 11, 6, 21, 0)
  sb.nightMode = false
  const r = runner(cfg({ night: { enabled: true, start: '23:00', end: '07:00' } }))
  await r.tick()
  assert.deepEqual(sent, [])
  clock = new Date(2026, 11, 7, 0, 47); await r.tick() // Mac woke up after midnight
  assert.deepEqual(sent, ['nightMode=true'])
  clock = new Date(2026, 11, 7, 9, 0); await r.tick()
  assert.deepEqual(sent, ['nightMode=true', 'nightMode=false'])
})

await test('automations off on this device: nothing is sent', async () => {
  const r = runner(cfg({ enabled: false, night: { enabled: true, start: '00:00', end: '23:59' } }))
  r.setApp('hotstar'); await r.tick()
  assert.deepEqual(sent, [])
})

await test('quick second switch during an apply is not dropped', async () => {
  sb.subGain = 2; sb.speechEnhancement = false; sb.heightLevel = 6
  const r = runner(cfg())
  applyDelay = 20
  r.setApp('hotstar')
  await new Promise((res) => setTimeout(res, 5))
  r.setApp('netflix') // arrives while hotstar's preset is still being applied
  await new Promise((res) => setTimeout(res, 200))
  applyDelay = 0
  assert.equal(sb.subGain, 6)
  assert.equal(sb.heightLevel, 8)
  assert.equal(sb.speechEnhancement, false)
  r.setApp('youtube'); await settle()
  assert.equal(sb.subGain, 2)
})

await test('restart while in a preset app still restores on leaving', async () => {
  sb.subGain = 2; sb.speechEnhancement = false
  const r1 = runner(cfg())
  r1.setApp('hotstar'); await settle()
  assert.equal(sb.subGain, -2)
  const r2 = runner(cfg(), savedState) // process restarted
  r2.setApp('hotstar'); await settle()
  assert.deepEqual(sent, []) // same app: not re-applied
  r2.setApp('youtube'); await settle()
  assert.equal(sb.subGain, 2)
  assert.equal(sb.speechEnhancement, false)
})

await test('restart inside the night window does not re-trigger', async () => {
  clock = new Date(2026, 11, 8, 22, 0)
  sb.nightMode = false
  const c = cfg({ night: { enabled: true, start: '23:00', end: '07:00' } })
  const r1 = runner(c)
  await r1.tick()
  clock = new Date(2026, 11, 8, 23, 5); await r1.tick()
  assert.equal(sb.nightMode, true)
  sb.nightMode = false // user turns it off
  clock = new Date(2026, 11, 8, 23, 30)
  const r2 = runner(c, savedState) // restart
  await r2.tick()
  assert.deepEqual(sent, [])
  assert.equal(sb.nightMode, false)
})

await test('volume levelling: each app gets back its last volume', async () => {
  const c = cfg({ presets: [], volume: { enabled: true, max: 40 } })
  sb.volume = 30
  const r = runner(c)
  r.setApp('youtube'); await settle()
  assert.deepEqual(sent, []) // nothing learned yet
  r.setApp('netflix'); await settle() // learns youtube = 30
  sb.volume = 18 // user turns Netflix down
  r.setApp('youtube'); await settle() // learns netflix = 18, restores 30
  assert.equal(sb.volume, 30)
  r.setApp('netflix'); await settle()
  assert.equal(sb.volume, 18)
  assert.deepEqual(r.learnedVolumes, { youtube: 30, netflix: 18 })
})

await test('volume levelling never goes above the cap', async () => {
  const c = cfg({ presets: [], volume: { enabled: true, max: 40 } })
  sb.volume = 70
  const r = runner(c)
  r.setApp('youtube'); await settle()
  r.setApp('netflix'); await settle() // learns youtube = 70
  sb.volume = 20
  r.setApp('youtube'); await settle()
  assert.equal(sb.volume, 40)
})

await test('volume levelling off: volume is never touched', async () => {
  sb.volume = 30
  const r = runner(cfg())
  r.setApp('youtube'); await settle()
  r.setApp('netflix'); await settle()
  sb.volume = 10
  r.setApp('youtube'); await settle()
  assert.equal(sb.volume, 10)
  assert.ok(!sent.some((x) => x.startsWith('volume')))
})

await test('volume levelling ignores the LG home screen between apps', async () => {
  const c = cfg({ presets: [], volume: { enabled: true, max: 40 } })
  sb.volume = 18
  const r = runner(c)
  r.setApp('netflix'); await settle()
  r.setApp('com.webos.app.discovery'); await settle() // learns netflix = 18
  sb.volume = 30 // changed on the home screen
  r.setApp('youtube'); await settle() // must not learn a volume for home
  assert.equal(r.learnedVolumes['com.webos.app.discovery'], undefined)
  r.setApp('com.webos.app.discovery'); await settle()
  assert.equal(sb.volume, 30) // home never gets a volume restored
  r.setApp('netflix'); await settle()
  assert.equal(sb.volume, 18)
})

await test('volume can never be part of a preset', async () => {
  assert.throws(() => cfg({ presets: [{ appId: 'x', title: 'X', enabled: true, settings: { volume: 30 } as never }] }))
})

console.log(`\n${passed} tests passed`)
