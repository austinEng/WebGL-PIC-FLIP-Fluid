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

  const {createResources} = require('./util')(gl)

  return function ParticleBuffer(resources = createResources()) {
    let count = 0
    let data = new Float32Array(0)

    // Two adjacent RGBA texels per marker. Even rows keep each pair together.
    function textureSize(n) {
      return 2 * Math.max(1, Math.ceil(Math.sqrt(n / 2)))
    }

    function reserve(n) {
      if (n * ATTRIB_COUNT <= data.length) return
      const size = textureSize(n)
      const buffer = new Float32Array(4 * size * size)
      buffer.set(data)
      data = buffer
    }

    const particleBuffer = {
      addRegion: region => {
        // Box probes can have over a million particles. Write directly into
        // the upload array instead of holding a second JS array of doubles.
        const n = region.particleCount
        if (n) reserve(count + n)
        region.particleIterator((x, y, z, halfSpacing = 0) => {
          if (count * ATTRIB_COUNT === data.length) reserve(2 * count + 1)
          const i = ATTRIB_COUNT * count++
          data[i] = x
          data[i + 1] = y
          data[i + 2] = z
          data[i + 3] = Math.random()
          data[i + 7] = halfSpacing
        })
      },

      create: () => {
        const size = textureSize(count)
        reserve(1)
        particleBuffer.textureLength = size
        particleBuffer.buffer = data.subarray(0, 4 * size * size)
        const ids = new Float32Array(particleBuffer.length)
        for (let i = 0; i < ids.length; ++i) ids[i] = i

        particleBuffer.A = resources.target(size, size, particleBuffer.buffer)
        particleBuffer.B = resources.target(size, size, particleBuffer.buffer)
        particleBuffer.ids = resources.buffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, particleBuffer.ids)
        gl.bufferData(gl.ARRAY_BUFFER, ids, gl.STATIC_DRAW)
        gl.bindBuffer(gl.ARRAY_BUFFER, null)
      },

      particle: i => {
        return Particle(i, particleBuffer.buffer)
      },

      get length() {
        return count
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

  get particleCount() {
    if (!(this.density > 0 && Number.isFinite(this.density))) throw new RangeError('Invalid density')
    // Match the iterator even if repeated addition lands just shy of max.
    const step = 1 / Math.cbrt(this.density)
    const b = this.bound
    function samples(lo, hi) {
      let n = 0
      for (let v = lo; v < hi; v += step) ++n
      return n
    }
    return samples(b.minX, b.maxX) * samples(b.minY, b.maxY) * samples(b.minZ, b.maxZ)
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