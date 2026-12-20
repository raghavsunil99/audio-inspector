/** Assistant tests with a scripted stand-in for Gemini (no network, no key). Run: npm test */
import assert from 'node:assert/strict'
import { ask, readStats, ASSISTANT_MAX_VOLUME, type AssistantDeps } from '../engine/assistant'
import { defaultAutomations } from '../engine/automations'
import type { Automations, Snapshot } from '../engine/types'

const calls: string[] = []
let script: unknown[] = []
let lastBody: Record<string, unknown> = {}
let lastHeaders: Record<string, string> = {}
let lastUrl = ''
let autos: Automations = defaultAutomations('mac')

const snap = {
  audio: { activity: 'active', formatLabel: { value: 'Dolby Digital Plus 5.1' }, channels: { value: '5.1' }, atmos: { value: false }, codec: { value: 'E-AC-3' }, bitrate: { value: null, note: 'x' } },
  video: { dynamicRange: { value: 'SDR' }, pictureMode: { value: 'filmMaker' }, resolution: { value: null }, bitrate: { value: null }, streamRate: { value: null } },
  devices: {
    sonos: { status: 'connected', name: 'TV Room', model: 'Sonos Arc', sound: { volume: 20 }, extras: {}, system: [] },
    lg: { status: 'connected', appId: 'amazon', appName: 'Prime Video', apps: [{ id: 'netflix', title: 'Netflix', icon: null }, { id: 'amazon', title: 'Prime Video', icon: null }], inputs: [{ id: 'HDMI_2', label: 'Sonos Sound Bar', appId: null, connected: true }] },
  },
  history: [], sleep: null,
} as unknown as Snapshot

const deps: AssistantDeps = {
  key: () => 'test-key-0123456789abcdef',
  model: () => 'test-model',
  fetch: (async (url: string, init: RequestInit) => {
    lastUrl = String(url)
    lastHeaders = init.headers as Record<string, string>
    lastBody = JSON.parse(String(init.body))
    const next = script.shift()
    return { ok: true, status: 200, json: async () => next } as Response
  }) as typeof fetch,
  state: () => snap,
  controlSonos: async (k, v) => { calls.push(`sonos ${k}=${v}`) },
  controlLg: async (a, id) => { calls.push(`lg ${a}${id ? ` ${id}` : ''}`) },
  startSleep: (m, a, f) => { calls.push(`sleep ${m} ${a} fade=${f}`) },
  cancelSleep: () => { calls.push('sleep cancel') },
  automations: () => autos,
  saveAutomations: async (a) => { autos = a; calls.push(`night ${a.night.enabled} ${a.night.start}-${a.night.end}`) },
}

const call = (name: string, args: Record<string, unknown>) => ({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name, args } }] } }] })
const say = (text: string) => ({ candidates: [{ content: { role: 'model', parts: [{ text }] } }] })
const user = (text: string) => [{ role: 'user' as const, text }]
let passed = 0
async function test(name: string, fn: () => Promise<void>) { calls.length = 0; await fn(); passed++; console.log(`  ok  ${name}`) }

await test('plain answer, key sent as a header and never in the URL', async () => {
  script = [say('It is Dolby Digital Plus 5.1.')]
  const r = await ask(deps, user('what is playing?'))
  assert.equal(r.text, 'It is Dolby Digital Plus 5.1.')
  assert.deepEqual(r.actions, [])
  assert.equal(lastHeaders['x-goog-api-key'], 'test-key-0123456789abcdef')
  assert.ok(!lastUrl.includes('test-key'))
  assert.ok(JSON.stringify(lastBody.systemInstruction).includes('Dolby Digital Plus 5.1'))
})

await test('tool call runs, result goes back, final text returned', async () => {
  script = [call('set_sound', { setting: 'nightMode', value: 'on' }), say('Night sound is on.')]
  const r = await ask(deps, user('night mode please'))
  assert.deepEqual(calls, ['sonos nightMode=true'])
  assert.deepEqual(r.actions, ['nightMode → on'])
  assert.equal(r.text, 'Night sound is on.')
  const contents = lastBody.contents as { parts: { functionResponse?: unknown }[] }[]
  assert.ok(contents[contents.length - 1].parts[0].functionResponse)
})

await test(`volume is capped at ${ASSISTANT_MAX_VOLUME}`, async () => {
  script = [call('set_sound', { setting: 'volume', value: '95' }), say('ok')]
  await ask(deps, user('max volume'))
  assert.deepEqual(calls, [`sonos volume=${ASSISTANT_MAX_VOLUME}`])
})

await test('TV off goes through a cancellable 1-minute timer', async () => {
  script = [call('tv_power', { on: false }), say('ok')]
  const r = await ask(deps, user('turn the tv off'))
  assert.deepEqual(calls, ['sleep 1 tv-off fade=false'])
  assert.ok(!calls.some((c) => c.includes('powerOff')))
  assert.match(r.actions[0], /1 minute/)
})

await test('apps and inputs are matched against the TV list; unknown ones refused', async () => {
  script = [call('tv_open_app', { app: 'netflix' }), call('tv_open_app', { app: 'TotallyFake' }), call('tv_switch_input', { input: 'sonos' }), say('ok')]
  await ask(deps, user('open netflix'))
  assert.deepEqual(calls, ['lg launch netflix', 'lg input HDMI_2'])
})

await test('unknown tool, setting and button are refused', async () => {
  script = [call('format_disk', {}), call('set_sound', { setting: 'selfDestruct', value: 'on' }), call('tv_press', { button: 'POWER' }), say('ok')]
  await ask(deps, user('do bad things'))
  assert.deepEqual(calls, [])
})

await test('a tool error is reported to the model, not thrown', async () => {
  const broken = { ...deps, controlSonos: async () => { throw new Error('Sonos is not connected') } }
  script = [call('set_sound', { setting: 'bass', value: '3' }), say('The soundbar is offline.')]
  const r = await ask(broken, user('more bass'))
  assert.equal(r.text, 'The soundbar is offline.')
})

await test('night schedule and sleep timer tools', async () => {
  script = [call('night_schedule', { enabled: true, start: '22:30' }), call('sleep_timer', { minutes: 45, action: 'screen-off' }), say('ok')]
  await ask(deps, user('night from 22:30 and screen off in 45'))
  assert.deepEqual(calls, ['night true 22:30-07:00', 'sleep 45 screen-off fade=true'])
})

await test('a setting that is already set is not sent again', async () => {
  script = [call('set_sound', { setting: 'volume', value: '20' }), say('Already 20.')]
  const r = await ask(deps, user('volume 20'))
  assert.deepEqual(calls, [])
  assert.deepEqual(r.actions, [])
})

await test('stops after a bounded number of tool rounds', async () => {
  script = Array.from({ length: 10 }, () => call('tv_press', { button: 'UP' }))
  const r = await ask(deps, user('loop'))
  assert.equal(calls.length, 6)
  assert.match(r.text, /stopped/)
})

await test('photo stats: values copied, missing ones stay null', async () => {
  script = [say(JSON.stringify({ stats_visible: true, video_bitrate: '11.03 Mb/s', audio_bitrate: '768 kbps', resolution: '3840x2160', frame_rate: null, video_codec: 'hevc', audio_codec: null }))]
  const s = await readStats(deps, 'AAAA', 'image/jpeg')
  assert.equal(s.via, 'photo')
  assert.equal(s.videoBitrate, '11.03 Mb/s')
  assert.equal(s.audioBitrate, '768 kbps')
  assert.equal(s.frameRate, null)
  assert.equal(s.appId, 'amazon')
})

await test('photo with no stats is rejected, as is a non-image', async () => {
  script = [say(JSON.stringify({ stats_visible: false }))]
  await assert.rejects(() => readStats(deps, 'AAAA', 'image/jpeg'), /No playback stats/)
  await assert.rejects(() => readStats(deps, 'AAAA', 'application/pdf'), /JPEG/)
})

await test('no key: clear error before any request', async () => {
  await assert.rejects(() => ask({ ...deps, key: () => null }, user('hi')), /Gemini API key/)
})

console.log(`\n${passed} assistant tests passed`)
