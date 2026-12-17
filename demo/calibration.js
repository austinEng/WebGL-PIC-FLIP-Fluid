'use strict'

const targetFPS = 30
const frameBudget = 1000 / targetFPS
const initialDensity = 100000
// Try roughly double the density on each successful probe, then refine
// between the last success and the first miss. Bound the peak allocation.
const densities = [5000, 15000, 30000, 50000, 75000, initialDensity, 150000,
                   200000, 300000, 400000, 600000, 800000, 1000000]

function calibrate(measure) {
  let pass = -1
  let fail = densities.length
  function probe(index) {
    const density = densities[index]
    return measure(density).then(ms => {
      if (index === 0 && !Number.isFinite(ms)) {
        throw new Error('Unable to allocate the smallest simulation grid.')
      }
      if (ms <= frameBudget) pass = index
      else fail = index
      // If even the smallest grid is slow, use it as a best effort.
      if (fail - pass <= 1) return densities[Math.max(pass, 0)]
      if (fail === densities.length) return probe(Math.min(index + 2, fail - 1))
      return probe(Math.floor((pass + fail) / 2))
    })
  }
  return probe(densities.indexOf(initialDensity))
}

// Time the opening frames at display cadence. Drain the GPU queue at the
// boundaries so the measurement includes rendering without stalling every frame.
function measureFrames(draw, sync) {
  const samples = 8
  return new Promise((resolve, reject) => {
    let start, count
    function reset() {
      count = -1
    }
    function tick() {
      if (document.hidden) return requestAnimationFrame(tick)
      try {
        if (count < 0) {
          draw()
          sync() // Leave first-use shader compilation out of the sample.
          count = 0
        } else {
          if (!count) start = performance.now()
          draw()
          ++count
          if (count === samples || performance.now() - start > samples * frameBudget) {
            sync()
            document.removeEventListener('visibilitychange', reset)
            resolve((performance.now() - start) / count)
            return
          }
        }
        requestAnimationFrame(tick)
      } catch (error) {
        document.removeEventListener('visibilitychange', reset)
        reject(error)
      }
    }
    reset()
    // Don't charge the time spent in a background tab to the device.
    document.addEventListener('visibilitychange', reset)
    requestAnimationFrame(tick)
  })
}

module.exports = {calibrate, measureFrames, initialDensity, targetFPS}
