import Bound from '../demo/bound'
import MAC from '../demo/grid'
import {_ParticleBuffer, BoxRegion} from '../demo/particles'
import Simulation from '../demo/sim'

const results = document.getElementById('results')
const gl = document.createElement('canvas').getContext('webgl2')
const log = text => { results.textContent += '\n' + text }

function check(ok, message) {
  if (!ok) throw new Error(message)
}

function near(actual, expected, message, tolerance = 1e-5) {
  check(Math.abs(actual - expected) < tolerance, message + ': got ' + actual + ', expected ' + expected)
}

function read(target, size) {
  const values = new Float32Array(4 * size * size)
  gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo)
  gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, values)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  check(gl.getError() === gl.NO_ERROR, 'WebGL error during simulation or readback')
  return values
}

// Independently interpolate on the staggered face lattice, skipping texture padding.
function sample(grid, field, pos, axis) {
  const [nx, ny] = grid.count
  const coord = pos.map((x, i) => {
    const centered = i !== axis
    const u = (x - grid.min[i]) / grid.cellSize - (centered ? 0.5 : 0)
    return Math.max(0, Math.min(u, grid.count[i] - (centered ? 2 : 1)))
  })
  let result = 0
  for (let mask = 0; mask < 8; ++mask) {
    let weight = 1
    const [x, y, z] = coord.map((u, i) => {
      const high = mask & (1 << i)
      const fraction = u - Math.floor(u)
      weight *= high ? fraction : 1 - fraction
      return high ? Math.ceil(u) : Math.floor(u)
    })
    result += weight * field[4 * (x + nx * (y + ny * z)) + axis]
  }
  return result
}

// Direct evaluation of the tent kernel at a face, independent of the GPU's
// choice of which eight points to rasterize for each particle.
function deposited(grid, points, face, axis) {
  let weight = 0
  let sum = 0
  points.forEach(p => {
    let w = 1
    face.forEach((x, i) => {
      const shift = i === axis ? 0 : 0.5
      const u = (p[i] - grid.min[i]) / grid.cellSize - shift
      const clamped = Math.max(0, Math.min(u, grid.count[i] - 1 - 2 * shift))
      w *= Math.max(0, 1 - Math.abs(clamped - x))
    })
    weight += w
    sum += w * p[3 + axis]
  })
  return weight ? sum / weight : 0
}

// A converged solution alone cannot tell whether the search direction was
// preserved. Compare two iterations against an independent double-precision
// solve on the fluid rows, using unit cell width and the actual initial RHS.
function checkIterations(grid, types, rhs, pressure, ipp) {
  const [nx, ny] = grid.count
  const rows = []
  const offsets = new Map()
  for (let k = 0; k < types.length; k += 4) {
    if (types[k] !== 1) continue
    offsets.set(k, rows.length)
    rows.push(k)
  }
  const diagonal = rows.map(k => {
    const idx = k / 4
    const xyz = [idx % nx, Math.floor(idx / nx) % ny, Math.floor(idx / (nx * ny))]
    return xyz.reduce((d, x, i) => d + Number(x > 0) + Number(x < grid.count[i] - 2), 0)
  })
  const edges = []
  rows.forEach((k, i) => {
    for (const h of [4, 4 * nx, 4 * nx * ny]) {
      if (offsets.has(k + h)) edges.push([i, offsets.get(k + h)])
    }
  })
  function apply(r) {
    if (!ipp) return r.slice()
    const q = r.slice()
    edges.forEach(([i, j]) => { q[i] += r[j] / diagonal[i] })
    const z = q.slice()
    edges.forEach(([i, j]) => { z[j] += q[i] / diagonal[i] })
    return z
  }
  const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0)
  let r = rows.map(k => rhs[k + 1])
  let s = apply(r)
  let sigma = dot(s, r)
  const p = rows.map(() => 0)
  for (let step = 0; step < 2; ++step) {
    const As = s.map((v, i) => v * diagonal[i])
    edges.forEach(([i, j]) => { As[i] -= s[j]; As[j] -= s[i] })
    const alpha = sigma / dot(s, As)
    s.forEach((v, i) => { p[i] += alpha * v })
    r = r.map((v, i) => v - alpha * As[i])
    const z = apply(r)
    const next = dot(z, r)
    s = s.map((v, i) => z[i] + (next / sigma) * v)
    sigma = next
  }
  rows.forEach((k, i) => near(pressure[k], p[i], 'Two-step pressure at row ' + i))
}

// Use an odd number of tiles to catch incorrect weighting at the outer
// edge of a filtered texture. The larger case needs a second reduction.
function checkLargeGrid(MACGrid, Particles, Sim, maxX, maxY, maxZ) {
  const grid = new MACGrid(new Bound({
    minX: 0, minY: 0, minZ: 0, maxX, maxY, maxZ
  }), 1)
  const particles = new Particles()
  particles.addRegion({particleIterator: emit => {
    for (const x of [0.25, 1.75, maxX - 1.25, maxX - 0.5]) {
      for (const y of [0.5, 1.25, maxY - 1.75, maxY - 0.25]) {
        for (const z of [0.5, 1.5, 14.75, 15.25, maxZ - 1.25, maxZ - 0.5]) emit(x, y, z)
      }
    }
  }})
  particles.create()
  for (let i = 0; i < particles.length; ++i) {
    particles.buffer.set([Math.sin(i), Math.cos(i), (i % 7) / 7], 8 * i + 4)
  }
  const size = particles.textureLength
  gl.bindTexture(gl.TEXTURE_2D, particles.A.tex)
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RGBA, gl.FLOAT, particles.buffer)
  Sim(grid, particles, 2).step(0, {precondition: true, ipp: true, smooth: 5})
  const n = grid.textureLength
  const types = read(grid.T, n)
  check(types.filter((v, i) => i % 4 === 0 && v === 1).length === particles.length,
        'All corner cells must be occupied')
  checkIterations(grid, types, read(grid.div, n), read(grid.PCG1, n), true)
  log('Pressure reduction and corner stencils passed at ' + n + '×' + n + '.')
}

// Use a connected body with a free top and a nontrivial pressure field.
// The first checkpoint should fail. Later ones may end the solve only
// when the residual in the current grid has dropped by six orders.
function checkConvergence(MACGrid, Particles, Sim) {
  const grid = new MACGrid(new Bound({
    minX: 0, minY: 0, minZ: 0, maxX: 18, maxY: 17, maxZ: 16
  }), 1)
  const particles = new Particles()
  particles.addRegion(new BoxRegion(1, new Bound({
    minX: 0.5, minY: 0.5, minZ: 0.5, maxX: 18, maxY: 15, maxZ: 16
  })))
  particles.create()
  for (let i = 0; i < particles.length; ++i) {
    particles.buffer.set([Math.sin(i), 1, Math.cos(i)], 8 * i + 4)
  }
  const settings = {precondition: false, smooth: 5}
  const n = grid.textureLength
  const solve = (sim, earlyExit) => {
    gl.bindTexture(gl.TEXTURE_2D, particles.A.tex)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, particles.textureLength, particles.textureLength,
                     gl.RGBA, gl.FLOAT, particles.buffer)
    const steps = sim.step(0, Object.assign({earlyExit}, settings))
    const squaredNorm = target => {
      const values = read(target, n)
      let sum = 0
      for (let k = 1; k < values.length; k += 4) sum += values[k] * values[k]
      return sum
    }
    return {steps, residual: Math.sqrt(squaredNorm(grid.PCG1) / squaredNorm(grid.div))}
  }
  const capped = solve(Sim(grid, particles, 40), true)
  check(capped.steps === 40 && capped.residual > 1e-6, 'Continue an unconverged solve to the cap')
  const sim = Sim(grid, particles, 200)
  const adaptive = solve(sim, true)
  check(adaptive.steps < 200 && adaptive.residual <= 1e-6, 'Stop only after convergence')
  check(solve(sim, false).steps === 200, 'Retain the fixed iteration option')
  log('Pressure convergence and fixed iteration count passed.')
}

function run(allowFloatBlend, allowFloatLinear) {
  log((allowFloatBlend ? 'Float blending' : 'Half-float scatter') +
      (allowFloatLinear ? ' with filtered partial sums' : ' with individual partial sums'))
  const {MACGrid} = MAC(gl)
  const Particles = _ParticleBuffer(gl)
  const {Sim} = Simulation(gl, {allowFloatBlend, allowFloatLinear})
  const grid = new MACGrid(new Bound({
    minX: 0, minY: 0, minZ: 0, maxX: 7.8, maxY: 8.2, maxZ: 9.4
  }), 1)
  const [nx, ny, nz] = grid.count
  const index = (x, y, z) => 4 * (x + nx * (y + ny * z))
  const strides = [4, 4 * nx, 4 * nx * ny]
  check(nx === 9 && ny === 10 && nz === 11, 'Non-integral grid dimensions')
  grid.max.forEach((x, i) => near(x, grid.min[i] + (grid.count[i] - 1) * grid.cellSize, 'Upper wall'))

  // The first particle is isolated. The others test edges, corners and an
  // irregular connected patch of fluid touching the low X wall.
  const points = [
    [3.9, 3.5, 3.5, 1, 0, 0],
    [7.75, 6.25, 3.5, 0.5, 1, -1], [6.2, 8.9, 5, 1, -1, 0.1],
    [5.2, 6, 9.8, 0.1, 0.2, 1], [8, 9, 10, 1, 2, 3],
    [0.2, 2.3, 6.5, 1, 0, 1], [0.3, 3.3, 7.1, 1, 1, 0],
    [0.5, 3.2, 6.1, 1, -1, 1], [0.1, 4.1, 6.4, -2, 0, 1], [1.4, 3, 6.7, 2, 1, -2]
  ]
  const occupied = new Set(points.map(p => {
    const cell = p.slice(0, 3).map((x, i) => Math.min(Math.floor(x), grid.count[i] - 2))
    return index(...cell)
  }))
  const particles = new Particles()
  particles.addRegion({particleIterator: emit => points.forEach(p => emit(p[0], p[1], p[2]))})
  particles.create()
  points.forEach((p, i) => particles.buffer.set(p.slice(3), 8 * i + 4))
  const size = particles.textureLength
  const twoSteps = Sim(grid, particles, 2)
  const sim = Sim(grid, particles, 40)
  const modes = [
    {name: 'IPP', precondition: true, ipp: true},
    {name: 'CG', precondition: false, ipp: false},
    {name: 'Red-black IC(0)', precondition: true, ipp: false}
  ]

  function resetParticles() {
    gl.bindTexture(gl.TEXTURE_2D, particles.A.tex)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, size, size, gl.RGBA, gl.FLOAT, particles.buffer)
  }
  for (const mode of modes) {
    if (mode.ipp || !mode.precondition) {
      resetParticles()
      twoSteps.step(0, Object.assign({smooth: 100, midpoint: false}, mode))
      checkIterations(grid, read(grid.T, grid.textureLength), read(grid.div, grid.textureLength),
                      read(grid.PCG1, grid.textureLength), mode.ipp)
    }
    resetParticles()
    // A zero timestep isolates the transfers and projection from gravity/advection.
    sim.step(0, Object.assign({smooth: 100, midpoint: false}, mode))
    const types = read(grid.T, grid.textureLength)
    const field = read(grid.A, grid.textureLength)
    const old = read(grid.old, grid.textureLength)
    const rhs = read(grid.div, grid.textureLength)
    const pressure = read(grid.PCG1, grid.textureLength)
    const pic = read(particles.A, size)
    points.forEach((pos, i) => {
      for (let axis = 0; axis < 3; ++axis) {
        near(pic[8 * i + 4 + axis], sample(grid, field, pos.slice(0, 3), axis), 'PIC interpolation')
      }
    })

    let maxDiv = 0
    let maxResidual = 0
    let maxRhs = 0
    for (let z = 0; z < nz; ++z) for (let y = 0; y < ny; ++y) for (let x = 0; x < nx; ++x) {
      const k = index(x, y, z)
      const cell = [x, y, z]
      near(types[k], Number(occupied.has(k)), 'Cell occupancy ' + cell)
      for (let a = 0; a < 3; ++a) {
        if (cell[a] === 0 || cell[a] === grid.count[a] - 1) near(field[k + a], 0, 'Wall flux')
        // Only the fallback's local scatter sums are rounded to half precision.
        const expected = deposited(grid, points, cell, a)
        const tolerance = allowFloatBlend ? 1e-5 : 0.003 * Math.max(1, Math.abs(expected))
        near(old[k + a], expected, 'Scatter at ' + cell + ' axis ' + a, tolerance)
      }
      if (types[k] !== 1) {
        near(pressure[k], 0, 'Pressure outside fluid')
        continue
      }
      let div = 0
      let Ap = 0
      strides.forEach((h, a) => {
        div += field[k + h + a] - field[k + a]
        if (cell[a] > 0) Ap += pressure[k] - pressure[k - h]
        if (cell[a] < grid.count[a] - 2) Ap += pressure[k] - pressure[k + h]
      })
      maxRhs = Math.max(maxRhs, Math.abs(rhs[k + 1]))
      maxDiv = Math.max(maxDiv, Math.abs(div))
      maxResidual = Math.max(maxResidual, Math.abs(Ap - rhs[k + 1]))
    }
    check(maxRhs > 0.1, 'Pressure test needs nonzero divergence')
    near(maxResidual, 0, mode.name + ' pressure residual')
    near(maxDiv, 0, mode.name + ' final divergence')
    log(mode.name + ' passed. Max residual ' + maxResidual.toExponential(2) +
        ', max divergence ' + maxDiv.toExponential(2))
  }
  // Check both ways of moving particles against CPU samples of the projected
  // field. FLIP must always sample the change at the original position.
  const initial = particles.buffer.slice()
  const dt = 1 / 60
  const axes = [0, 1, 2]
  for (const midpoint of [false, true]) {
    resetParticles()
    const settings = {smooth: 5, precondition: true, ipp: true}
    if (!midpoint) settings.midpoint = false // Omitting the option must enable RK2.
    sim.step(dt, settings)
    const field = read(grid.A, grid.textureLength)
    const old = read(grid.old, grid.textureLength)
    const next = read(particles.A, size)
    // The isolated particle's unit X speed should reach a diagonal face two
    // hops away in both midpoint snapshots, and four hops away only after projection.
    near(old[index(3, 2, 2)], Number(midpoint), 'Saved surface velocity')
    near(old[index(3, 1, 1)], 0, 'Saved extrapolation limit')
    near(field[index(3, 1, 1)], Number(midpoint), 'Midpoint sampling band')
    const clamp = (x, i) => Math.max(grid.min[i], Math.min(x, grid.max[i]))
    points.forEach((p, i) => {
      const pos = p.slice(0, 3)
      const current = axes.map(a => sample(grid, field, pos, a))
      const mid = axes.map(a => clamp(pos[a] + 0.5 * dt * current[a], a))
      axes.forEach(a => {
        const flip = p[3 + a] + current[a] - sample(grid, old, pos, a)
        const velocity = 0.95 * flip + 0.05 * current[a]
        const motion = midpoint ? sample(grid, field, mid, a) : velocity
        near(next[8 * i + 4 + a], velocity, 'Blended FLIP velocity')
        near(next[8 * i + a], clamp(pos[a] + dt * motion, a), 'Advection')
      })
    })
    // With no timestep, a uniformly moving block must keep its speed even
    // when its surface lies close to a cell boundary.
    for (const offset of [0.12, 0.49, 0.58, 0.79]) {
      for (let i = 0; i < particles.length; i++) {
        particles.buffer.set([2.12 + (i & 1), 2 + offset + ((i >> 1) & 1),
                              2.12 + (i >> 2), 0, 0, 1, 0, 0], 8 * i)
      }
      resetParticles()
      sim.step(0, {smooth: 5, precondition: true, ipp: true, midpoint})
      const state = read(particles.A, size)
      for (let i = 0; i < particles.length; i++) {
        axes.forEach(a => near(state[8 * i + 4 + a], Number(a === 1), 'Uniform translation'))
      }
    }
    particles.buffer.set(initial)
    log((midpoint ? 'Midpoint (default)' : 'Euler') + ' advection and uniform translation passed.')
  }

  // At density 8 the marker spacing is 1/2. Aim a marker at the lid
  // and check that it stays in contact while the projected flow is up,
  // then leaves under gravity with no added downward velocity.
  const drop = new Particles()
  const contact = grid.max[1] - 0.25
  drop.addRegion(new BoxRegion(8, new Bound({
    minX: 3.5, minY: contact, minZ: 3.5, maxX: 3.6, maxY: contact + 0.1, maxZ: 3.6
  })))
  drop.create()
  check(drop.length === 1, 'Single ceiling marker')
  const fall = Sim(grid, drop, 4)
  for (const midpoint of [false, true]) {
    drop.buffer[5] = 4
    gl.bindTexture(gl.TEXTURE_2D, drop.A.tex)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, drop.textureLength, drop.textureLength,
                     gl.RGBA, gl.FLOAT, drop.buffer)
    const settings = {smooth: 5, precondition: true, ipp: true, midpoint}
    fall.step(dt, settings)
    const hit = read(drop.A, drop.textureLength)
    near(hit[1], contact, 'Center limited by particle spacing')
    check(hit[5] > 0, 'Contact should not reverse particle velocity')
    near(hit[7], 0.25, 'Preserve the marker half-spacing')
    for (let i = 0; i < 8; ++i) fall.step(dt, settings)
    const released = read(drop.A, drop.textureLength)
    check(released[1] < contact - 0.001 && released[5] < 0, 'Droplet must separate under gravity')
    near(released[0], 3.5, 'No sideways impulse at the lid')
    near(released[2], 3.5, 'No lateral drift at the lid')
  }
  log('Ceiling contact and release passed for both advection modes.')
  checkLargeGrid(MACGrid, Particles, Sim, 42, 32, 29)
  checkLargeGrid(MACGrid, Particles, Sim, 58, 47, 42)
  checkConvergence(MACGrid, Particles, Sim)
}

try {
  results.textContent = 'WebGL2'
  check(gl && gl.getExtension('EXT_color_buffer_float'), 'WebGL2 float render targets required')
  gl.webgl2 = true
  const blend = !!gl.getExtension('EXT_float_blend')
  const linear = !!gl.getExtension('OES_texture_float_linear')
  if (blend || linear) run(blend, linear)
  run(false, false)
  log('All checks passed.')
} catch (error) {
  log('FAILED — ' + error.message)
  throw error
}
