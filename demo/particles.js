'use strict'

const ATTRIB_COUNT = 8

function Particle(i, buffer) {
  var particle = {}
  Object.defineProperty(particle, 'px', {
    get: () => buffer[ATTRIB_COUNT * i + 0]
  })
  Object.defineProperty(particle, 'py', {
    get: () => buffer[ATTRIB_COUNT * i + 1]
  })
  Object.defineProperty(particle, 'pz', {
    get: () => buffer[ATTRIB_COUNT * i + 2]
  })
  Object.defineProperty(particle, 'vx', {
    get: () => buffer[ATTRIB_COUNT * i + 4]
  })
  Object.defineProperty(particle, 'vy', {
    get: () => buffer[ATTRIB_COUNT * i + 5]
  })
  Object.defineProperty(particle, 'vz', {
    get: () => buffer[ATTRIB_COUNT * i + 6]
  })

  return particle
}

export function _ParticleBuffer(gl) {

  const {setupFramebufferTexture} = require('./util')(gl)

  return function ParticleBuffer() {
    var particles = []

    var particleBuffer
    
    particleBuffer = {
      addRegion: region => {
        region.particleIterator((x, y, z, halfSpacing = 0) => {
          particles.push(x)
          particles.push(y)
          particles.push(z)
          particles.push(Math.random()) // filler
          particles.push(0)
          particles.push(0)
          particles.push(0)
          particles.push(halfSpacing) // wall clearance for the particle center
        })
      },

      create: () => {
        // Two adjacent RGBA texels per particle. Keep rows even so
        // position and velocity always share a row.
        const size = 2 * Math.max(1, Math.ceil(Math.sqrt(particleBuffer.length / 2)))
        particleBuffer.textureLength = size
        particleBuffer.buffer = new Float32Array(4 * size * size)
        particleBuffer.buffer.set(particles)
        const ids = new Float32Array(particleBuffer.length)
        for (let i = 0; i < ids.length; ++i) ids[i] = i

        particleBuffer.A = {
          tex: gl.createTexture(),
          fbo: gl.createFramebuffer()
        }

        particleBuffer.B = {
          tex: gl.createTexture(),
          fbo: gl.createFramebuffer()
        }

        setupFramebufferTexture(particleBuffer.A.tex, particleBuffer.A.fbo, particleBuffer.textureLength, particleBuffer.textureLength, particleBuffer.buffer)
        setupFramebufferTexture(particleBuffer.B.tex, particleBuffer.B.fbo, particleBuffer.textureLength, particleBuffer.textureLength, particleBuffer.buffer)

        particleBuffer.ids = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer.ids)
        gl.bufferData(gl.ARRAY_BUFFER, ids, gl.STATIC_DRAW)
        gl.bindBuffer(gl.ARRAY_BUFFER, null)

        console.log(`Created ${particles.length / ATTRIB_COUNT} particles`)
      },

      particle: i => {
        return Particle(i, particleBuffer.buffer)
      },

      get length() {
        return particles.length / ATTRIB_COUNT
      },

      swap() {
        var temp = particleBuffer.A
        particleBuffer.A = particleBuffer.B
        particleBuffer.B = temp
      },

      buffer: null
    }

    return particleBuffer
  }
}

class ParticleRegion {
  constructor(density) {
    this.density = density
  }
}

export class BoxRegion extends ParticleRegion {
  constructor(density, bound) {
    super(density)
    this.bound = bound
  }

  particleIterator(cb) {
    var length = 1 / Math.cbrt(this.density)
    for (let x = this.bound.minX; x < this.bound.maxX; x += length) {
      for (let y = this.bound.minY; y < this.bound.maxY; y += length) {
        for (let z = this.bound.minZ; z < this.bound.maxZ; z += length) {
          cb(x, y, z, 0.5 * length)
        }
      }
    }
  }
}