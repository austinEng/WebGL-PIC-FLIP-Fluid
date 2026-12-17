'use strict'

const assert = require('assert')
const {calibrate, measureFrames} = require('../demo/calibration')

async function testSearch() {
  // At exactly 30 FPS the tier must pass. Just below it must fail.
  for (const limit of [5000, 15000, 30000, 50000, 75000, 100000, 150000,
                       200000, 300000, 400000, 600000, 800000, 1000000]) {
    const probes = []
    const result = await calibrate(async density => {
      probes.push(density)
      return density <= limit ? 1000 / 30 : 1000 / 29.9
    })
    assert.strictEqual(probes[0], 100000)
    assert.strictEqual(result, limit)
    assert(probes.includes(result))
    assert(probes.length <= 5)
    assert.strictEqual(new Set(probes).size, probes.length)
  }
  assert.strictEqual(await calibrate(async () => 80), 5000)
  assert.strictEqual(await calibrate(async d => d > 50000 ? Infinity : 12), 50000)
  await assert.rejects(calibrate(async () => Infinity), /allocate/)
}

async function testTiming() {
  let now = 0, draws = 0, syncs = 0, onVisibilityChange
  Object.defineProperty(global, 'performance', {value: {now: () => now}})
  global.document = {
    hidden: false,
    addEventListener(event, fn) { onVisibilityChange = fn },
    removeEventListener(event, fn) {
      assert.strictEqual(fn, onVisibilityChange)
      onVisibilityChange = null
    }
  }
  global.requestAnimationFrame = tick => {
    if (draws === 3) {
      now += 5000
      onVisibilityChange()
    }
    tick()
  }

  const ms = await measureFrames(() => {
    // Both initial warmup and warmup after switching tabs are untimed.
    ++draws
    now += draws === 1 || draws === 4 ? 150 : 30
  }, () => {
    ++syncs
    now += 8
  })
  assert.strictEqual(ms, 31) // Eight 30 ms frames plus the final 8 ms GPU wait.
  assert.strictEqual(draws, 12)
  assert.strictEqual(syncs, 3)
  assert.strictEqual(onVisibilityChange, null)
}

testSearch().then(testTiming).then(() => {
  console.log('Startup calibration tests passed')
}).catch(error => {
  console.error(error)
  process.exitCode = 1
})
