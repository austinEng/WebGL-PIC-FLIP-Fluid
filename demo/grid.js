'use strict'

import {vec3} from 'gl-matrix'

export default function (gl) {

  const {createResources} = require('./util')(gl)

  class MACGrid {
    constructor(bound, cellSize, resources = createResources()) {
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

      this.A = resources.target(this.textureLength)
      this.B = resources.target(this.textureLength)
      this.old = resources.target(this.textureLength)
      this.T = resources.target(this.textureLength)
      this.P = resources.target(this.textureLength)
      this.div = resources.target(this.textureLength)
      this.MIC1 = resources.target(this.textureLength)
      this.PCG1 = resources.target(this.textureLength)
      this.PCG2 = resources.target(this.textureLength)
      this.Type = this.B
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