'use strict'

import {vec3} from 'gl-matrix'

export default function (gl) {

  const {setupFramebufferTexture} = require('./util')(gl)

  class MACGrid {
    constructor(bound, cellSize) {
      this.cellSize = cellSize
      this.min = vec3.fromValues(bound.minX, bound.minY, bound.minZ)
      // N cells need N + 1 faces along their normal. Derive both the
      // particle clamp and the allocation from the same integer dimensions.
      this.count = vec3.fromValues(
        1 + Math.ceil((bound.maxX - bound.minX) / cellSize),
        1 + Math.ceil((bound.maxY - bound.minY) / cellSize),
        1 + Math.ceil((bound.maxZ - bound.minZ) / cellSize))
      this.max = vec3.fromValues(
        this.min[0] + (this.count[0] - 1) * cellSize,
        this.min[1] + (this.count[1] - 1) * cellSize,
        this.min[2] + (this.count[2] - 1) * cellSize)

      let minPixels = this.count[0] * this.count[1] * this.count[2]
      // The grid uses nearest sampling and clamp-to-edge. A tight square
      // avoids a 4x jump in pressure-pass work at power-of-two thresholds.
      this.textureLength = Math.ceil(Math.sqrt(minPixels))

      this.A = {
        tex: gl.createTexture(),
        fbo: gl.createFramebuffer()
      }

      this.B = {
        tex: gl.createTexture(),
        fbo: gl.createFramebuffer()
      }

      this.old = {
        tex: gl.createTexture(),
        fbo: gl.createFramebuffer()
      }
      
      this.T = {
        tex: gl.createTexture(),
        fbo: gl.createFramebuffer()
      }

      this.P = {
        tex: gl.createTexture(),
        fbo: gl.createFramebuffer()
      }

      this.div = {
        tex: gl.createTexture(),
        fbo: gl.createFramebuffer()
      }

      this.MIC1 = {
        tex: gl.createTexture(),
        fbo: gl.createFramebuffer()
      }

      this.PCG1 = {
        tex: gl.createTexture(),
        fbo: gl.createFramebuffer()
      }

      this.PCG2 = {
        tex: gl.createTexture(),
        fbo: gl.createFramebuffer()
      }

      this.Type = {
        tex: this.B.tex,
        fbo: this.B.fbo
      }

      setupFramebufferTexture(this.A.tex, this.A.fbo, this.textureLength, this.textureLength, null)
      setupFramebufferTexture(this.B.tex, this.B.fbo, this.textureLength, this.textureLength, null)
      setupFramebufferTexture(this.old.tex, this.old.fbo, this.textureLength, this.textureLength, null)
      setupFramebufferTexture(this.T.tex, this.T.fbo, this.textureLength, this.textureLength, null)
      setupFramebufferTexture(this.P.tex, this.P.fbo, this.textureLength, this.textureLength, null)
      setupFramebufferTexture(this.div.tex, this.div.fbo, this.textureLength, this.textureLength, null)
      setupFramebufferTexture(this.MIC1.tex, this.MIC1.fbo, this.textureLength, this.textureLength, null)
      setupFramebufferTexture(this.PCG1.tex, this.PCG1.fbo, this.textureLength, this.textureLength, null)
      setupFramebufferTexture(this.PCG2.tex, this.PCG2.fbo, this.textureLength, this.textureLength, null)

      console.log(this)
    }

    swap() {
      var temp = this.A
      this.A = this.B
      this.B = temp
    }
  }

  return {
    MACGrid
  }
}