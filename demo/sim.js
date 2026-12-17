'use strict'

export default function (gl, {allowFloatBlend = true} = {}) {
    // Rendering into RGBA32F does not imply support for additive blending.
    const floatBlend = allowFloatBlend && !!gl.getExtension('EXT_float_blend')
    const {getShader, addShaders, setupFramebufferTexture} = require('./util')(gl)

    var quad_vbo = (function(){
        var buffer = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
            -1.0, -1.0,
            1.0, -1.0,
            -1.0, 1.0,
            1.0, 1.0
        ]), gl.STATIC_DRAW)
        return buffer
    })()

    function Sim (grid, particles, solverSteps) {

        function scratchTarget(size, halfFloat = false) {
            const target = {tex: gl.createTexture(), fbo: gl.createFramebuffer()}
            setupFramebufferTexture(target.tex, target.fbo, size, size, null, halfFloat)
            return target
        }

        var projectToGrid = (function() {
            var prog = gl.createProgram()

            var vs = getShader(require('./shaders/project-vert.glsl'), gl.VERTEX_SHADER);
            var fs = getShader(require('./shaders/project-frag.glsl'), gl.FRAGMENT_SHADER);
            addShaders(prog, [vs, fs]);

            var u_min = gl.getUniformLocation(prog, "u_min")
            var u_count = gl.getUniformLocation(prog, "u_count")
            var u_goffset = gl.getUniformLocation(prog, "u_goffset")
            var u_cellSize = gl.getUniformLocation(prog, "u_cellSize")
            var u_texLength = gl.getUniformLocation(prog, "u_texLength")
            var u_g = gl.getUniformLocation(prog, "u_g")

            var v_id = gl.getAttribLocation(prog, "v_id")
            var u_particles = gl.getUniformLocation(prog, "u_particles")
            var u_particleTexLength = gl.getUniformLocation(prog, "u_particleTexLength")


            var progAvg = gl.createProgram()
            
            var vsAvg = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER);
            var fsAvg = getShader(require('./shaders/project-avg-frag.glsl'), gl.FRAGMENT_SHADER);
            addShaders(progAvg, [vsAvg, fsAvg]);

            var v_pos = gl.getAttribLocation(progAvg, "v_pos")
            var sums = ['u_sumX', 'u_sumY', 'u_sumZ'].map(name => gl.getUniformLocation(progAvg, name))
            // Only the local weighted sums need to be blendable. Normalize
            // into the full-precision grid before computing the FLIP delta.
            const size = grid.textureLength
            const scratch = scratchTarget(size, !floatBlend)
            const halfTargets = floatBlend ? null : [scratchTarget(size, true), scratch, scratchTarget(size, true)]

            return function() {
                // B and old are available until the next grid swap and copy.
                var targets = halfTargets || [grid.B, scratch, grid.old]
                gl.useProgram(prog)

                gl.activeTexture(gl.TEXTURE0)
                gl.bindTexture(gl.TEXTURE_2D, particles.A.tex)
                gl.uniform1i(u_particles, 0)

                gl.uniform1i(u_particleTexLength, particles.textureLength)
                
                gl.uniform3fv(u_min, grid.min)
                gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])
                gl.uniform1f(u_cellSize, grid.cellSize)
                gl.uniform1i(u_texLength, grid.textureLength)

                gl.bindBuffer(gl.ARRAY_BUFFER, particles.ids)
                gl.enableVertexAttribArray(v_id)
                gl.vertexAttribPointer(v_id, 1, gl.FLOAT, false, 0, 0)

                gl.viewport(0, 0, grid.textureLength, grid.textureLength)
                gl.enable(gl.BLEND)
                gl.blendFunc(gl.ONE, gl.ONE)
                for (let g = 0; g < 3; ++g) {
                    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[g].fbo)
                    gl.clear(gl.COLOR_BUFFER_BIT)
                    gl.uniform1i(u_g, g)
                    for (let i = 0; i <= 1; ++i) {
                        for (let j = 0; j <= 1; ++j) {
                            for (let k = 0; k <= 1; ++k) {
                                gl.uniform3i(u_goffset, i, j, k)
                                gl.drawArrays(gl.POINTS, 0, particles.length)
                            }
                        }
                    }
                }
                gl.disable(gl.BLEND)
                gl.disableVertexAttribArray(v_id)

                gl.useProgram(progAvg)
                gl.bindFramebuffer(gl.FRAMEBUFFER, grid.A.fbo)
                for (let g = 0; g < 3; ++g) {
                    gl.activeTexture(gl.TEXTURE0 + g)
                    gl.bindTexture(gl.TEXTURE_2D, targets[g].tex)
                    gl.uniform1i(sums[g], g)
                }
                gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                gl.enableVertexAttribArray(v_pos)
                gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0)
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
                gl.disableVertexAttribArray(v_pos)
            }
        })()

        var copyGrid = (function() {
            var prog = gl.createProgram()

            var vs = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER);
            var fs = getShader(require('./shaders/copy-frag.glsl'), gl.FRAGMENT_SHADER);
            addShaders(prog, [vs, fs]);

            var v_pos = gl.getAttribLocation(prog, "v_pos")
            var u_grid = gl.getUniformLocation(prog, "u_grid")

            return function() {
                gl.useProgram(prog)
                
                gl.activeTexture(gl.TEXTURE0)
                gl.bindTexture(gl.TEXTURE_2D, grid.A.tex)
                gl.uniform1i(u_grid, 0)

                gl.bindFramebuffer(gl.FRAMEBUFFER, grid.old.fbo)
                gl.clear(gl.COLOR_BUFFER_BIT)
                gl.viewport(0, 0, grid.textureLength, grid.textureLength)

                gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                gl.enableVertexAttribArray(v_pos)
                gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0)
                
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
                gl.disableVertexAttribArray(v_pos)
            }
        })()

        var gravityUpdate = (function() {
            var prog = gl.createProgram()

            var vs = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER);
            var fs = getShader(require('./shaders/gravity-frag.glsl'), gl.FRAGMENT_SHADER);
            addShaders(prog, [vs, fs]);

            var v_pos = gl.getAttribLocation(prog, "v_pos")
            var gU_old = gl.getUniformLocation(prog, "gU_old")
            var u_t = gl.getUniformLocation(prog, "u_t")

            var u_types = gl.getUniformLocation(prog, "u_types")
            var u_texLength = gl.getUniformLocation(prog, "u_texLength")
            var u_count = gl.getUniformLocation(prog, "u_count")

            return function(t) {
                gl.bindFramebuffer(gl.FRAMEBUFFER, grid.B.fbo)
                gl.viewport(0, 0, grid.textureLength, grid.textureLength)

                gl.useProgram(prog)

                gl.activeTexture(gl.TEXTURE0)
                gl.bindTexture(gl.TEXTURE_2D, grid.A.tex)
                gl.uniform1i(gU_old, 0)
                gl.uniform1f(u_t, t)

                gl.activeTexture(gl.TEXTURE1)
                gl.bindTexture(gl.TEXTURE_2D, grid.T.tex)
                gl.uniform1i(u_types, 1)

                gl.uniform1i(u_texLength, grid.textureLength)
                gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])

                gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                
                gl.enableVertexAttribArray(v_pos)
                gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0)
                
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

                gl.disableVertexAttribArray(v_pos)

                grid.swap()
            }
        })()

        var markCells = (function() {
            var prog = gl.createProgram()
            
            var vs = getShader(require('./shaders/mark-vert.glsl'), gl.VERTEX_SHADER);
            var fs = getShader(require('./shaders/mark-frag.glsl'), gl.FRAGMENT_SHADER);
            addShaders(prog, [vs, fs]);

            var u_min = gl.getUniformLocation(prog, "u_min")
            var u_count = gl.getUniformLocation(prog, "u_count")
            var u_cellSize = gl.getUniformLocation(prog, "u_cellSize")
            var u_texLength = gl.getUniformLocation(prog, "u_texLength")
            var u_particles = gl.getUniformLocation(prog, "u_particles")
            var u_particleTexLength = gl.getUniformLocation(prog, "u_particleTexLength")

            var v_id = gl.getAttribLocation(prog, "v_id")

            return function() {
                gl.useProgram(prog)

                gl.bindFramebuffer(gl.FRAMEBUFFER, grid.T.fbo)
                gl.viewport(0, 0, grid.textureLength, grid.textureLength)
                gl.clear(gl.COLOR_BUFFER_BIT)
                
                gl.activeTexture(gl.TEXTURE0)
                gl.bindTexture(gl.TEXTURE_2D, particles.A.tex)
                gl.uniform1i(u_particles, 0)

                gl.uniform1i(u_texLength, grid.textureLength)
                gl.uniform1i(u_particleTexLength, particles.textureLength)
                gl.uniform1f(u_cellSize, grid.cellSize)
                gl.uniform3fv(u_min, grid.min)
                gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])

                // A pressure row belongs only to a cell containing a particle.
                gl.bindBuffer(gl.ARRAY_BUFFER, particles.ids)
                gl.enableVertexAttribArray(v_id)
                gl.vertexAttribPointer(v_id, 1, gl.FLOAT, false, 0, 0)
                gl.drawArrays(gl.POINTS, 0, particles.length)
                gl.disableVertexAttribArray(v_id)
            }
        })()

        var enforceBoundary = (function() {
            var prog = gl.createProgram()

            var vs = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER);
            var fs = getShader(require('./shaders/boundary-frag.glsl'), gl.FRAGMENT_SHADER);
            addShaders(prog, [vs, fs]);

            var v_pos = gl.getAttribLocation(prog, "v_pos")
            var u_texLength = gl.getUniformLocation(prog, "u_texLength")
            var u_grid = gl.getUniformLocation(prog, "u_grid")
            var u_types = gl.getUniformLocation(prog, "u_types")
            var u_count = gl.getUniformLocation(prog, "u_count")

            return function() {
                gl.useProgram(prog)

                gl.activeTexture(gl.TEXTURE0)
                gl.bindTexture(gl.TEXTURE_2D, grid.A.tex)
                gl.uniform1i(u_grid, 0)

                gl.activeTexture(gl.TEXTURE1)
                gl.bindTexture(gl.TEXTURE_2D, grid.T.tex)
                gl.uniform1i(u_types, 1)

                gl.uniform1i(u_texLength, grid.textureLength)
                gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])

                gl.bindFramebuffer(gl.FRAMEBUFFER, grid.B.fbo)
                gl.viewport(0, 0, grid.textureLength, grid.textureLength)

                gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                
                gl.enableVertexAttribArray(v_pos)
                gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0)
                
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

                gl.disableVertexAttribArray(v_pos)

                grid.swap()
            }
        })()

        var pressureSolve = (function() {

            const tempTex = scratchTarget(2)

            // An entire grid's dot product can overflow FP16 or lose small
            // residuals. Reduce in FP32 without blending on those devices.
            function makeReduction() {
                const prog = gl.createProgram()
                addShaders(prog, [
                    getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER),
                    getShader(require('./shaders/pressure-reduce-frag.glsl'), gl.FRAGMENT_SHADER)
                ])
                const position = gl.getAttribLocation(prog, 'v_pos')
                const input = gl.getUniformLocation(prog, 'u_input')
                const inputSize = gl.getUniformLocation(prog, 'u_inputSize')
                const outputSize = gl.getUniformLocation(prog, 'u_outputSize')
                const product = gl.getUniformLocation(prog, 'u_product')
                const levels = []
                let size = grid.textureLength
                do {
                    const next = Math.ceil(size / 8)
                    const target = next === 1 ? tempTex : scratchTarget(next)
                    levels.push({size, next, target})
                    size = next
                } while (size > 1)

                return function(x, y, operation) {
                    gl.useProgram(prog)
                    gl.activeTexture(gl.TEXTURE0)
                    gl.uniform1i(input, 0)
                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                    gl.enableVertexAttribArray(position)
                    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
                    let source = grid.PCG1
                    for (let i = 0; i < levels.length; ++i) {
                        const {size, next, target} = levels[i]
                        gl.bindTexture(gl.TEXTURE_2D, source.tex)
                        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo)
                        gl.uniform1f(inputSize, size)
                        gl.uniform1f(outputSize, next)
                        gl.uniform1i(product, i === 0 ? operation : 0)
                        // Only touch the requested scalar in the shared 2x2 target.
                        if (next === 1) gl.viewport(x, y, 1, 1)
                        else gl.viewport(0, 0, next, next)
                        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
                        source = target
                    }
                    gl.disableVertexAttribArray(position)
                }
            }
            const reduce = floatBlend ? null : makeReduction()

            var buildA = (function() {
                var prog = gl.createProgram()

                var vs = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER);
                var fs = getShader(require('./shaders/pressure-buildA-frag.glsl'), gl.FRAGMENT_SHADER);
                addShaders(prog, [vs, fs]);

                var u_count = gl.getUniformLocation(prog, "u_count")
                var u_types = gl.getUniformLocation(prog, "u_types")
                var u_texLength = gl.getUniformLocation(prog, "u_texLength")

                var v_pos = gl.getAttribLocation(prog, "v_pos")

                return function() {
                    gl.useProgram(prog)

                    gl.activeTexture(gl.TEXTURE0)
                    gl.bindTexture(gl.TEXTURE_2D, grid.T.tex)
                    gl.uniform1i(u_types, 0)
                    gl.uniform1i(u_texLength, grid.textureLength)
                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])

                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.P.fbo)
                    gl.clearColor(0,0,0,0)
                    gl.clear(gl.COLOR_BUFFER_BIT)
                    gl.viewport(0, 0, grid.textureLength, grid.textureLength)

                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                
                    gl.enableVertexAttribArray(v_pos)
                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0)

                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

                    gl.disableVertexAttribArray(v_pos)
                }
            })()

            var setupb = (function() {
                var prog = gl.createProgram()

                var vs = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER);
                var fs = getShader(require('./shaders/pressure-setupb-frag.glsl'), gl.FRAGMENT_SHADER);
                addShaders(prog, [vs, fs]);
                
                var v_pos = gl.getAttribLocation(prog, "v_pos")
                var u_count = gl.getUniformLocation(prog, "u_count")
                var u_types = gl.getUniformLocation(prog, "u_types")
                var u_A = gl.getUniformLocation(prog, "u_A")
                var u_texLength = gl.getUniformLocation(prog, "u_texLength")
                var u_scale = gl.getUniformLocation(prog, "u_scale")


                return function() {
                    gl.useProgram(prog)

                    gl.activeTexture(gl.TEXTURE0)
                    gl.bindTexture(gl.TEXTURE_2D, grid.T.tex)
                    gl.uniform1i(u_types, 0)
                    gl.activeTexture(gl.TEXTURE1)
                    gl.bindTexture(gl.TEXTURE_2D, grid.A.tex)
                    gl.uniform1i(u_A, 1)
                    gl.uniform1i(u_texLength, grid.textureLength)
                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])
                    gl.uniform1f(u_scale, 1.0 / grid.cellSize)

                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.PCG1.fbo)
                    gl.clearColor(0,0,0,0)
                    gl.clear(gl.COLOR_BUFFER_BIT)
                    gl.viewport(0, 0, grid.textureLength, grid.textureLength)

                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                
                    gl.enableVertexAttribArray(v_pos)
                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0)

                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.div.fbo)

                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

                    gl.disableVertexAttribArray(v_pos)

                }
            })()

            // Red-black IC(0) has no same-color dependencies for this stencil.
            // Compute all inverse pivots once, then use two passes per application.
            var buildIC = (function() {
                var prog = gl.createProgram()
                var vs = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER)
                var fs = getShader(require('./shaders/pressure-precondition-frag.glsl'), gl.FRAGMENT_SHADER)
                addShaders(prog, [vs, fs])
                var v_pos = gl.getAttribLocation(prog, "v_pos")
                var u_A = gl.getUniformLocation(prog, "u_A")
                var u_count = gl.getUniformLocation(prog, "u_count")
                var u_texLength = gl.getUniformLocation(prog, "u_texLength")
                return function() {
                    gl.useProgram(prog)
                    gl.activeTexture(gl.TEXTURE0)
                    gl.bindTexture(gl.TEXTURE_2D, grid.P.tex)
                    gl.uniform1i(u_A, 0)
                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])
                    gl.uniform1i(u_texLength, grid.textureLength)
                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.MIC1.fbo)
                    gl.viewport(0, 0, grid.textureLength, grid.textureLength)
                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                    gl.enableVertexAttribArray(v_pos)
                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0)
                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
                    gl.disableVertexAttribArray(v_pos)
                }
            })()

            function makePreconditioner(source, matrixName, matrix) {
                var prog = gl.createProgram()
                var vs = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER)
                var fs = getShader(source, gl.FRAGMENT_SHADER)
                addShaders(prog, [vs, fs])
                var v_pos = gl.getAttribLocation(prog, "v_pos")
                var u_matrix = gl.getUniformLocation(prog, matrixName)
                var u_pcg = gl.getUniformLocation(prog, "u_pcg")
                var u_step = gl.getUniformLocation(prog, "u_step")
                var u_setS = gl.getUniformLocation(prog, "u_setS")
                var u_count = gl.getUniformLocation(prog, "u_count")
                var u_texLength = gl.getUniformLocation(prog, "u_texLength")

                return function(setS) {
                    gl.useProgram(prog)
                    gl.activeTexture(gl.TEXTURE0)
                    gl.bindTexture(gl.TEXTURE_2D, matrix.tex)
                    gl.uniform1i(u_matrix, 0)
                    gl.uniform1i(u_setS, setS)
                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])
                    gl.uniform1i(u_texLength, grid.textureLength)
                    gl.viewport(0, 0, grid.textureLength, grid.textureLength)
                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                    gl.enableVertexAttribArray(v_pos)
                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0)
                    gl.activeTexture(gl.TEXTURE1)
                    gl.uniform1i(u_pcg, 1)
                    for (let pass = 0; pass < 2; ++pass) {
                        gl.uniform1i(u_step, pass)
                        gl.bindTexture(gl.TEXTURE_2D, grid.PCG1.tex)
                        gl.bindFramebuffer(gl.FRAMEBUFFER, grid.PCG2.fbo)
                        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
                        var temp = grid.PCG1
                        grid.PCG1 = grid.PCG2
                        grid.PCG2 = temp
                    }
                    gl.disableVertexAttribArray(v_pos)
                }
            }

            var IPPprecondition = makePreconditioner(require('./shaders/pressure-ipp-frag.glsl'), 'u_A', grid.P)
            var preconditionZ = makePreconditioner(require('./shaders/pressure-preconditionz-frag.glsl'), 'u_pre', grid.MIC1)

            var computeSigma = (function() {
                if (reduce) return (row, preconditioned) => reduce(0, row, preconditioned ? 2 : 1)

                var prog = gl.createProgram()
                
                var vs = getShader(require('./shaders/pressure-sigma-vert.glsl'), gl.VERTEX_SHADER);
                var fs = getShader(require('./shaders/set-frag.glsl'), gl.FRAGMENT_SHADER);
                addShaders(prog, [vs, fs]);

                var u_count = gl.getUniformLocation(prog, "u_count")
                var u_texLength = gl.getUniformLocation(prog, "u_texLength")
                var u_pcg = gl.getUniformLocation(prog, "u_pcg")
                var u_preconditioned = gl.getUniformLocation(prog, "u_preconditioned")

                var v_id = gl.getAttribLocation(prog, "v_id")

                var pointCount = grid.count[0]*grid.count[1]*grid.count[2]
                var pointBuffer = gl.createBuffer()
                gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer)
                var data = new Float32Array(pointCount)
                for (var i = 0; i < pointCount; ++i) { data[i] = i }
                gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
                gl.bindBuffer(gl.ARRAY_BUFFER, null)

                return function(sigmaRow, isPreconditioned) {
                    gl.useProgram(prog)

                    gl.activeTexture(gl.TEXTURE0)
                    gl.bindTexture(gl.TEXTURE_2D, grid.PCG1.tex)
                    gl.uniform1i(u_pcg, 0);
                    gl.uniform1i(u_texLength, grid.textureLength)
                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])

                    gl.uniform1i(u_preconditioned, isPreconditioned)

                    gl.bindFramebuffer(gl.FRAMEBUFFER, tempTex.fbo)
                    gl.enable(gl.SCISSOR_TEST)
                    gl.viewport(0, sigmaRow, 1, 1)
                    gl.scissor(0, sigmaRow, 1, 1)

                    gl.clearColor(0,0,0,0)
                    gl.clear(gl.COLOR_BUFFER_BIT)
                    

                    gl.enable(gl.BLEND)
                    gl.blendFunc(gl.ONE, gl.ONE)
                    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer)
                    gl.enableVertexAttribArray(v_id)
                    gl.vertexAttribPointer(v_id, 1, gl.FLOAT, false, 0, 0)
                    gl.drawArrays(gl.POINTS, 0, pointCount)
                    gl.disableVertexAttribArray(v_id)
                    gl.bindBuffer(gl.ARRAY_BUFFER, null)
                    gl.disable(gl.BLEND)

                    gl.disable(gl.SCISSOR_TEST)

                    // var buf = new Float32Array(4)
                    // gl.readPixels(0,0,1,1, gl.RGBA, gl.FLOAT, buf)
                    // console.log('sigma:', buf)
                }
            })()

            var computeAs = (function() {
                var prog = gl.createProgram()

                var vs = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER);
                var fs = getShader(require('./shaders/pressure-As-frag.glsl'), gl.FRAGMENT_SHADER);
                addShaders(prog, [vs, fs]);

                var u_A = gl.getUniformLocation(prog, "u_A")
                var u_pcg = gl.getUniformLocation(prog, "u_pcg")
                var u_count = gl.getUniformLocation(prog, "u_count")
                var u_texLength = gl.getUniformLocation(prog, "u_texLength")
                var u_scale = gl.getUniformLocation(prog, "u_scale")

                var v_pos = gl.getAttribLocation(prog, "v_pos")

                return function() {
                    gl.useProgram(prog)

                    var temp = grid.PCG1
                    grid.PCG1 = grid.PCG2
                    grid.PCG2 = temp
                    
                    gl.activeTexture(gl.TEXTURE1)
                    gl.bindTexture(gl.TEXTURE_2D, grid.PCG2.tex)
                    gl.uniform1i(u_pcg, 1);
                    gl.activeTexture(gl.TEXTURE2)
                    gl.bindTexture(gl.TEXTURE_2D, grid.P.tex)
                    gl.uniform1i(u_A, 2);

                    gl.uniform1f(u_scale, 1 / (grid.cellSize * grid.cellSize))

                    gl.uniform1i(u_texLength, grid.textureLength)
                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])

                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                    gl.enableVertexAttribArray(v_pos)
                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0)
                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.PCG1.fbo)
                    gl.viewport(0, 0, grid.textureLength, grid.textureLength)
                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
                    gl.disableVertexAttribArray(v_pos)
                }
            })()

            var computeAlpha = (function() {
                if (reduce) return () => reduce(1, 0, 3)

                var prog = gl.createProgram()
                
                var vs = getShader(require('./shaders/pressure-alpha-vert.glsl'), gl.VERTEX_SHADER);
                var fs = getShader(require('./shaders/set-frag.glsl'), gl.FRAGMENT_SHADER);
                addShaders(prog, [vs, fs]);

                var u_count = gl.getUniformLocation(prog, "u_count")
                var u_texLength = gl.getUniformLocation(prog, "u_texLength")
                var u_pcg = gl.getUniformLocation(prog, "u_pcg")

                var v_id = gl.getAttribLocation(prog, "v_id")

                var pointCount = grid.count[0]*grid.count[1]*grid.count[2]
                var pointBuffer = gl.createBuffer()
                gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer)
                var data = new Float32Array(pointCount)
                for (var i = 0; i < pointCount; ++i) { data[i] = i }
                gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
                gl.bindBuffer(gl.ARRAY_BUFFER, null)

                return function() {
                    gl.useProgram(prog)

                    gl.activeTexture(gl.TEXTURE0)
                    gl.bindTexture(gl.TEXTURE_2D, grid.PCG1.tex)
                    gl.uniform1i(u_pcg, 0);
                    gl.uniform1i(u_texLength, grid.textureLength)
                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])

                    gl.bindFramebuffer(gl.FRAMEBUFFER, tempTex.fbo)
                    gl.enable(gl.SCISSOR_TEST)
                    gl.viewport(1,0,1,1)
                    gl.scissor(1,0,1,1)
                    gl.clearColor(0,0,0,0)
                    gl.clear(gl.COLOR_BUFFER_BIT)
                    

                    gl.enable(gl.BLEND)
                    gl.blendFunc(gl.ONE, gl.ONE)
                    gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer)
                    gl.enableVertexAttribArray(v_id)
                    gl.vertexAttribPointer(v_id, 1, gl.FLOAT, false, 0, 0)
                    gl.drawArrays(gl.POINTS, 0, pointCount)
                    gl.disableVertexAttribArray(v_id)
                    gl.bindBuffer(gl.ARRAY_BUFFER, null)
                    gl.disable(gl.BLEND)

                    gl.disable(gl.SCISSOR_TEST)

                    // var buf = new Float32Array(4)
                    // gl.readPixels(0,0,1,1, gl.RGBA, gl.FLOAT, buf)
                    // console.log('sigma:', buf[0])
                    // gl.readPixels(1,0,1,1, gl.RGBA, gl.FLOAT, buf)
                    // console.log('alphap:', buf[0])
                }
            })()

            var updateGuess = (function() {
                var prog = gl.createProgram();
                var vs = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER);
                var fs = getShader(require('./shaders/pressure-updateGuess-frag.glsl'), gl.FRAGMENT_SHADER);
                addShaders(prog, [vs, fs])

                var v_pos = gl.getAttribLocation(prog, "v_pos")

                var u_pcg = gl.getUniformLocation(prog, "u_pcg")
                var u_const = gl.getUniformLocation(prog, "u_const")
                var u_sigmaRow = gl.getUniformLocation(prog, "u_sigmaRow")

                return function(sigmaRow) {
                    gl.useProgram(prog)

                    var temp = grid.PCG1
                    grid.PCG1 = grid.PCG2
                    grid.PCG2 = temp

                    gl.activeTexture(gl.TEXTURE0)
                    gl.bindTexture(gl.TEXTURE_2D, grid.PCG2.tex)
                    gl.uniform1i(u_pcg, 0)

                    gl.activeTexture(gl.TEXTURE1)
                    gl.bindTexture(gl.TEXTURE_2D, tempTex.tex)
                    gl.uniform1i(u_const, 1)

                    gl.uniform1f(u_sigmaRow, sigmaRow)

                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.PCG1.fbo)

                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                
                    gl.enableVertexAttribArray(v_pos)
                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0)

                    gl.viewport(0,0,grid.textureLength,grid.textureLength)
                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

                    gl.disableVertexAttribArray(v_pos)
                        
                }
            })()

            var updateSearch = (function() {
                var prog = gl.createProgram();
                var vs = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER);
                var fs = getShader(require('./shaders/pressure-updateSearch-frag.glsl'), gl.FRAGMENT_SHADER);
                addShaders(prog, [vs, fs])

                var v_pos = gl.getAttribLocation(prog, "v_pos")

                var u_pcg = gl.getUniformLocation(prog, "u_pcg")
                var u_const = gl.getUniformLocation(prog, "u_const")
                var u_sigmaRow = gl.getUniformLocation(prog, "u_sigmaRow")
                var u_preconditioned = gl.getUniformLocation(prog, "u_preconditioned")

                return function(sigmaRow, preconditioned) {
                    gl.useProgram(prog)

                    var temp = grid.PCG1
                    grid.PCG1 = grid.PCG2
                    grid.PCG2 = temp

                    gl.activeTexture(gl.TEXTURE0)
                    gl.bindTexture(gl.TEXTURE_2D, grid.PCG2.tex)
                    gl.uniform1i(u_pcg, 0)

                    gl.activeTexture(gl.TEXTURE1)
                    gl.bindTexture(gl.TEXTURE_2D, tempTex.tex)
                    gl.uniform1i(u_const, 1)

                    gl.uniform1f(u_sigmaRow, sigmaRow)
                    gl.uniform1i(u_preconditioned, preconditioned)

                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.PCG1.fbo)

                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                
                    gl.enableVertexAttribArray(v_pos)
                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0)

                    gl.viewport(0,0,grid.textureLength,grid.textureLength)
                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

                    gl.disableVertexAttribArray(v_pos)
                }
            })()

            var velocityUpdate = (function() {
                var prog = gl.createProgram()
                var vs = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER)
                var fs = getShader(require('./shaders/pressure-velocityUpdate-frag.glsl'), gl.FRAGMENT_SHADER)
                addShaders(prog, [vs, fs])

                var v_pos = gl.getAttribLocation(prog, "v_pos")
                var u_texLength = gl.getUniformLocation(prog, "u_texLength")
                var u_count = gl.getUniformLocation(prog, "u_count")

                var u_grid = gl.getUniformLocation(prog, "u_grid")
                var u_types = gl.getUniformLocation(prog, "u_types")
                var u_pcg = gl.getUniformLocation(prog, "u_pcg")
                var u_scale = gl.getUniformLocation(prog, "u_scale")
                
                return function(t) {
                    gl.useProgram(prog)

                    gl.activeTexture(gl.TEXTURE0)
                    gl.bindTexture(gl.TEXTURE_2D, grid.A.tex)
                    gl.uniform1i(u_grid, 0)

                    gl.activeTexture(gl.TEXTURE1)
                    gl.bindTexture(gl.TEXTURE_2D, grid.PCG1.tex)
                    gl.uniform1i(u_pcg, 1)

                    gl.activeTexture(gl.TEXTURE2)
                    gl.bindTexture(gl.TEXTURE_2D, grid.T.tex)
                    gl.uniform1i(u_types, 2)

                    gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])
                    gl.uniform1i(u_texLength, grid.textureLength)
                    gl.uniform1f(u_scale, 1 / grid.cellSize)

                    gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                    
                    gl.enableVertexAttribArray(v_pos)
                    gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0)
                    
                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.B.fbo)
                    gl.viewport(0, 0, grid.textureLength, grid.textureLength)
                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

                    gl.disableVertexAttribArray(v_pos)

                    grid.swap()
                }
            })()

            return function(t, settings) {
                buildA()
                setupb()

                var apply = settings.ipp ? IPPprecondition : preconditionZ
                if (settings.precondition) {
                    if (!settings.ipp) buildIC()
                    apply(true)
                }

                // One row holds dot(r, z) for the current iteration, the other for
                // the next. All matrix and preconditioner passes overwrite z.
                var sigmaRow = 0
                computeSigma(sigmaRow, settings.precondition)
                for (var i = 0; i < solverSteps; ++i) {
                    computeAs()
                    computeAlpha()
                    updateGuess(sigmaRow)
                    if (settings.precondition) apply(false)
                    computeSigma(1 - sigmaRow, settings.precondition)
                    updateSearch(sigmaRow, settings.precondition)
                    sigmaRow = 1 - sigmaRow
                }

                velocityUpdate(t)
            }
        })()

        var extrapolateVelocity = (function() {
            
            var prog = gl.createProgram();
            var vs = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER);
            var fs = getShader(require('./shaders/extrapolate-frag.glsl'), gl.FRAGMENT_SHADER);
            addShaders(prog, [vs, fs])

            var v_pos = gl.getAttribLocation(prog, "v_pos")
            var u_texLength = gl.getUniformLocation(prog, "u_texLength")
            var u_first = gl.getUniformLocation(prog, "u_first")
            var u_extend = gl.getUniformLocation(prog, "u_extend")
            var u_grid = gl.getUniformLocation(prog, "u_grid")
            var u_types = gl.getUniformLocation(prog, "u_types")
            var u_count = gl.getUniformLocation(prog, "u_count")

            return function(layers) {
                gl.useProgram(prog);
                gl.uniform1i(u_extend, layers > 1)

                gl.uniform1i(u_grid, 0)

                gl.activeTexture(gl.TEXTURE1)
                gl.bindTexture(gl.TEXTURE_2D, grid.T.tex)
                gl.uniform1i(u_types, 1)

                gl.uniform1i(u_texLength, grid.textureLength)
                gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])

                gl.viewport(0, 0, grid.textureLength, grid.textureLength)

                gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                
                gl.enableVertexAttribArray(v_pos)
                gl.vertexAttribPointer(v_pos, 2, gl.FLOAT, false, 0, 0)
                gl.activeTexture(gl.TEXTURE0)
                for (let layer = 0; layer < layers; ++layer) {
                    gl.uniform1i(u_first, layer === 0)
                    gl.bindTexture(gl.TEXTURE_2D, grid.A.tex)
                    gl.bindFramebuffer(gl.FRAMEBUFFER, grid.B.fbo)
                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
                    grid.swap()
                }
                gl.disableVertexAttribArray(v_pos)
            }
        })()

        var updateParticles = (function() {
            var prog = gl.createProgram()

            var vs = getShader(require('./shaders/updateVel-vert.glsl'), gl.VERTEX_SHADER);
            var fs = getShader(require('./shaders/updateVel-frag.glsl'), gl.FRAGMENT_SHADER);
            addShaders(prog, [vs, fs]);

            var u_gA = gl.getUniformLocation(prog, "u_gA")
            var u_gOld = gl.getUniformLocation(prog, "u_gOld")
            var u_particles = gl.getUniformLocation(prog, "u_particles")
            var u_particleTexLength = gl.getUniformLocation(prog, "u_particleTexLength")
            var u_gridTexLength = gl.getUniformLocation(prog, "u_gridTexLength")
            var u_max = gl.getUniformLocation(prog, "u_max")
            
            var u_min = gl.getUniformLocation(prog, "u_min")
            var u_cellSize = gl.getUniformLocation(prog, "u_cellSize")
            var u_count = gl.getUniformLocation(prog, "u_count")
            var u_t = gl.getUniformLocation(prog, "u_t")
            var u_smooth = gl.getUniformLocation(prog, "u_smooth")
            var u_midpoint = gl.getUniformLocation(prog, "u_midpoint")

            var v_id = gl.getAttribLocation(prog, "v_id")

            var pointCount = 2*particles.length
            var pointBuffer = gl.createBuffer()
            gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer)
            var data = new Float32Array(pointCount)
            for (var i = 0; i < pointCount; ++i) { data[i] = i }
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
            gl.bindBuffer(gl.ARRAY_BUFFER, null)

            return function(t, smooth, midpoint) {
                gl.useProgram(prog)

                gl.bindFramebuffer(gl.FRAMEBUFFER, particles.B.fbo)
                gl.viewport(0, 0, particles.textureLength, particles.textureLength)

                gl.activeTexture(gl.TEXTURE0)
                gl.bindTexture(gl.TEXTURE_2D, particles.A.tex)
                gl.uniform1i(u_particles, 0)

                gl.activeTexture(gl.TEXTURE1)
                gl.bindTexture(gl.TEXTURE_2D, grid.A.tex)
                gl.uniform1i(u_gA, 1)

                gl.activeTexture(gl.TEXTURE2)
                gl.bindTexture(gl.TEXTURE_2D, grid.old.tex)
                gl.uniform1i(u_gOld, 2)

                gl.uniform1f(u_smooth, smooth / 100)
                gl.uniform1i(u_midpoint, midpoint)

                gl.uniform1i(u_particleTexLength, particles.textureLength)
                gl.uniform1i(u_gridTexLength, grid.textureLength)
                gl.uniform3fv(u_min, grid.min)
                gl.uniform3fv(u_max, grid.max)
                gl.uniform3i(u_count, grid.count[0], grid.count[1], grid.count[2])
                gl.uniform1f(u_cellSize, grid.cellSize)
                gl.uniform1f(u_t, t);

                gl.bindBuffer(gl.ARRAY_BUFFER, pointBuffer)
                gl.enableVertexAttribArray(v_id)
                gl.vertexAttribPointer(v_id, 1, gl.FLOAT, false, 0, 0)

                gl.drawArrays(gl.POINTS, 0, pointCount)

                gl.disableVertexAttribArray(v_id)

                gl.bindBuffer(gl.ARRAY_BUFFER, null)
                gl.bindTexture(gl.TEXTURE_2D, null)
                gl.bindFramebuffer(gl.FRAMEBUFFER, null)

                particles.swap()
            }
        })()

        return {
            step: function(t, settings) {
                const midpoint = settings.midpoint !== false
                gl.clearColor(0, 0, 0, 0.0);
                gl.disable(gl.DEPTH_TEST)

                projectToGrid();

                markCells()

                // Extend both snapshots with the same face stencil. A particle
                // can sample air up to two transverse cells from its own cell.
                if (midpoint) extrapolateVelocity(2)
                copyGrid()

                gravityUpdate(t);

                enforceBoundary();

                pressureSolve(t, settings);

                // Reserve two more layers for sampling the RK2 midpoint.
                extrapolateVelocity(midpoint ? 4 : 1)

                updateParticles(t, settings.smooth, midpoint)

            },
            shouldUpdate: false
        }
    }

    return {
        Sim
    }
}