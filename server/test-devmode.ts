/** RateMeter window maths. Run: tsx server/test-devmode.ts */
import assert from 'node:assert/strict'
import { formatRate, parseRxLine, RateMeter } from '../engine/devmode'

const m = new RateMeter()
assert.equal(m.rate(), null)
// 10 Mbps = 1.25 MB/s, bursty: all bytes arrive every 4th second
let bytes = 1e9
for (let t = 0; t <= 29; t++) { if (t % 4 === 0) bytes += 5_000_000; m.push(1000 + t, bytes) }
assert.equal(m.rate(), null, 'no rate before 30 s')
for (let t = 30; t <= 100; t++) { if (t % 4 === 0) bytes += 5_000_000; m.push(1000 + t, bytes) }
const r = m.rate()!
assert.ok(r.window >= 59 && r.window <= 61, `window ${r.window}`)
assert.ok(Math.abs(r.bps - 10e6) < 0.8e6, `rate ${r.bps}`)
// counter reset starts over
m.push(1101, 5)
assert.equal(m.rate(), null)
m.reset(); assert.equal(m.rate(), null)

assert.deepEqual(parseRxLine('1766250000 2971969501\r'), { at: 1766250000, bytes: 2971969501 })
assert.equal(parseRxLine('sh: oops'), null)
assert.equal(formatRate(9_634_000), '9.6 Mbps')
assert.equal(formatRate(768_000), '768 kbps')
console.log('devmode: all passed')
