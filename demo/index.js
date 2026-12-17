'use strict'

import {_ParticleBuffer, BoxRegion} from './particles'
import _MAC from './grid'
import Bound from './bound'
import Renderer from './renderer'
import Loop from './loop'
import Painters from './painter'
import _Sim from './sim'
import DAT from 'dat-gui'

const {calibrate, measureFrames, initialDensity, targetFPS} = require('./calibration')
const calibrationScreen = document.getElementById('calibration')
const detail = document.getElementById('calibration-detail')
const canvas = document.getElementById("canvas");

const gl = canvas.getContext('webgl2') || canvas.getContext('webgl')
function unsupported(message) {
  calibrationScreen.style.display = 'none'
  canvas.style.display = 'none'
  const notice = document.createElement('p')
  notice.textContent = message
  document.body.appendChild(notice)
  throw new Error(message)
}

if (!gl) unsupported('This simulation requires WebGL.')
gl.webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
const floatTargets = gl.webgl2
  ? gl.getExtension('EXT_color_buffer_float')
  : gl.getExtension('OES_texture_float') && gl.getExtension('WEBGL_color_buffer_float')
if (!floatTargets) unsupported('This simulation requires floating-point WebGL render targets.')
if (!gl.webgl2 && !gl.getExtension('EXT_float_blend') &&
    !(gl.getExtension('OES_texture_half_float') && gl.getExtension('EXT_color_buffer_half_float'))) {
  unsupported('This simulation requires floating-point or half-float blending.')
}

const {ParticlePainter, GridPainter} = Painters(gl)

const ParticleBuffer = _ParticleBuffer(gl)

const {MACGrid} = _MAC(gl)
const {Sim} = _Sim(gl)
const {createResources} = require('./util')(gl)
const renderer = Renderer(gl)
const particlePainter = ParticlePainter(null)
const gridPainter = GridPainter(null)
renderer.add(gridPainter)
renderer.add(particlePainter)

const STEP_SIZE = 1 / 60
let sim, drawloop, resources

function initialize(density, preview = false) {
  if (resources) {
    resources.dispose()
    particlePainter.setBuffer(null)
    sim = null
  }
  resources = createResources()
  const box = new BoxRegion(4 * density, new Bound({
    minX: -0.6, maxX: 0.0,
    minY: -0.4, maxY: 0.4,
    minZ: -0.4, maxZ: 0.4
  }))
  const particles = new ParticleBuffer(resources)
  particles.addRegion(box)
  particles.create()

  const grid = new MACGrid(new Bound({
    minX: -0.8, maxX: 0.8,
    minY: -0.5, maxY: 0.5,
    minZ: -0.5, maxZ: 0.5
  }), 2 / Math.cbrt(density), resources)

  particlePainter.setBuffer(particles)
  if (!preview) gridPainter.setBuffer(grid)
  sim = Sim(grid, particles, simulationControls.solverSteps, resources)
}

function render() {
  gl.enable(gl.DEPTH_TEST)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.viewport(0, 0, canvas.width, canvas.height)
  renderer.draw()
}

function nextFrame() {
  return new Promise(resolve => requestAnimationFrame(resolve))
}

function measure(density) {
  detail.textContent = 'Testing density ' + density.toLocaleString()
  const pixel = new Uint8Array(4)
  return nextFrame().then(() => {
    initialize(density, true)
    return measureFrames(() => {
      sim.step(STEP_SIZE, simulationControls)
      render()
    }, () => {
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      const error = gl.getError()
      if (error === gl.OUT_OF_MEMORY) throw new RangeError('Insufficient GPU memory')
      if (error !== gl.NO_ERROR) throw new Error('WebGL calibration failed')
    })
  }).catch(error => {
    // An unsupported texture size or failed allocation rules out this tier.
    // Propagate other WebGL errors rather than treating them as slow frames.
    if (error instanceof RangeError && !gl.isContextLost()) return Infinity
    throw error
  })
}

function start(density) {
  // The probes never share particle or pressure state with the visible run.
  simulationControls.density = density
  initialize(density)
  drawloop = Loop(() => sim.shouldUpdate, () => {
    if (sim.shouldUpdate) sim.step(STEP_SIZE, simulationControls)
    render()
  })
  drawloop.frameStats.setMode(0)
  document.body.appendChild(drawloop.frameStats.domElement)
  setupControls()
  calibrationScreen.remove()
  simulationControls.start()
  renderer.camera.controls.addEventListener('change', drawloop.start)
  window.addEventListener('resize', drawloop.start)
}

var simulationControls = {
  start: function() {
    sim.shouldUpdate = true
    drawloop.start()
  },
  stop: function() {
    sim.shouldUpdate = false
  },
  restart: function() {
    var running = sim.shouldUpdate
    initialize(simulationControls.density)
    sim.shouldUpdate = running
    drawloop.start()
  },
  step: function() {
    sim.step(STEP_SIZE, simulationControls)
    drawloop.start()
  },
  precondition: true,
  ipp: true,
  density: initialDensity,
  solverSteps: 100,
  earlyExit: gl.webgl2,
  smooth: 5,
  midpoint: true
}

function setupControls() {
  var gui = new DAT.GUI();
  var fluidSettings = gui.addFolder('Fluid')
  fluidSettings.add(simulationControls, 'density')
  fluidSettings.add(simulationControls, 'solverSteps', 1, 1000).name('Max iterations')
  if (gl.webgl2) fluidSettings.add(simulationControls, 'earlyExit').name('Early exit')
  fluidSettings.add(simulationControls, 'precondition')
  fluidSettings.add(simulationControls, 'ipp')
  fluidSettings.add(simulationControls, 'smooth', 0, 100)
  fluidSettings.add(simulationControls, 'midpoint').name('Midpoint flow')
  fluidSettings.open()
  var controls = gui.addFolder('Controls')
  controls.add(simulationControls, 'start')
  controls.add(simulationControls, 'stop')
  controls.add(simulationControls, 'restart')
  controls.add(simulationControls, 'step')
  controls.open()
  var display = gui.addFolder('Display')
  display.add(particlePainter, 'drawParticles').onChange(drawloop.start)
  display.add(particlePainter, 'drawParticleValues').onChange(drawloop.start)
  display.add(gridPainter, 'debugValues').onChange(drawloop.start)
  display.add(gridPainter, 'drawX').onChange(drawloop.start)
  display.add(gridPainter, 'drawY').onChange(drawloop.start)
  display.add(gridPainter, 'drawZ').onChange(drawloop.start)
  display.add(gridPainter, 'drawTypes').onChange(drawloop.start)
  display.add(gridPainter, 'drawA').onChange(drawloop.start)
  display.add(gridPainter, 'drawDiv').onChange(drawloop.start)
  display.add(gridPainter, 'drawp').onChange(drawloop.start)
  display.add(gridPainter, 'drawr').onChange(drawloop.start)
  display.add(gridPainter, 'drawz').onChange(drawloop.start)
  display.add(gridPainter, 'draws').onChange(drawloop.start)
  display.add(gridPainter, 'drawMIC').onChange(drawloop.start)
}

renderer.ready.then(() => {
  document.getElementById('calibration-title').textContent = 'Calibrating for ' + targetFPS + ' FPS'
  return calibrate(measure)
}).then(density => {
  // Present the first clean frame on a fresh drawing buffer.
  return nextFrame().then(() => start(density))
}).catch(error => {
  if (resources) resources.dispose()
  unsupported(error.message)
})
