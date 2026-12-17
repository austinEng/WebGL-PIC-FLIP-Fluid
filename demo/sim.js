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

        function scratchTarget(width, height = width, halfFloat = false) {
            const target = {tex: gl.createTexture(), fbo: gl.createFramebuffer()}
            setupFramebufferTexture(target.tex, target.fbo, width, height, null, halfFloat)
            return target
        }

        var projectToGrid = (function() {
            var prog = gl.createProgram()

            var vs = getShader(require('./shaders/project-vert.glsl'), gl.VERTEX_SHADER);
            var fs = getShader(require('./shaders/project-frag.glsl'), gl.FRAGMENT_SHADER);
            addShaders(prog, [vs, fs]);

            var u_min = gl.getUniformLocation(prog, "u_min")
            var u_cellSize = gl.getUniformLocation(prog, "u_cellSize")
            var u_g = gl.getUniformLocation(prog, "u_g")

            var v_id = gl.getAttribLocation(prog, "v_id")
            var u_particles = gl.getUniformLocation(prog, "u_particles")
            var u_particleTexLength = gl.getUniformLocation(prog, "u_particleTexLength")


            var progAvg = gl.createProgram()
            
            var vsAvg = getShader(require('./shaders/quad-vert.glsl'), gl.VERTEX_SHADER);
            var fsAvg = getShader(require('./shaders/project-avg-frag.glsl'), gl.FRAGMENT_SHADER);
            addShaders(progAvg, [vsAvg, fsAvg]);

            var v_pos = gl.getAttribLocation(progAvg, "v_pos")
            var u_texLength = gl.getUniformLocation(progAvg, "u_texLength")
            var sums = ['u_sumX', 'u_sumY', 'u_sumZ'].map(name => gl.getUniformLocation(progAvg, name))
            // In the scatter targets, each Z slice is a contiguous rectangle
            // so one 2x2 point can cover four neighboring XY faces.
            const [nx, ny, nz] = grid.count
            const columns = Math.min(nz, Math.ceil(Math.sqrt(ny * nz / nx)))
            const width = nx * columns
            const height = ny * Math.ceil(nz / columns)
            const targets = sums.map(() => scratchTarget(width, height, !floatBlend))
            for (const program of [prog, progAvg]) {
                gl.useProgram(program)
                gl.uniform3i(gl.getUniformLocation(program, 'u_count'), nx, ny, nz)
                gl.uniform1i(gl.getUniformLocation(program, 'u_columns'), columns)
                gl.uniform2f(gl.getUniformLocation(program, 'u_invSize'), 1 / width, 1 / height)
            }

            return function() {
                gl.useProgram(prog)

                gl.activeTexture(gl.TEXTURE0)
                gl.bindTexture(gl.TEXTURE_2D, particles.A.tex)
                gl.uniform1i(u_particles, 0)

                gl.uniform1i(u_particleTexLength, particles.textureLength)
                
                gl.uniform3fv(u_min, grid.min)
                gl.uniform1f(u_cellSize, grid.cellSize)

                gl.bindBuffer(gl.ARRAY_BUFFER, particles.ids)
                gl.enableVertexAttribArray(v_id)
                gl.vertexAttribPointer(v_id, 1, gl.FLOAT, false, 0, 0)

                gl.viewport(0, 0, width, height)
                gl.enable(gl.BLEND)
                gl.blendFunc(gl.ONE, gl.ONE)
                for (let g = 0; g < 3; ++g) {
                    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[g].fbo)
                    gl.clear(gl.COLOR_BUFFER_BIT)
                    gl.uniform1i(u_g, g)
                    gl.drawArrays(gl.POINTS, 0, particles.length)
                }
                gl.disable(gl.BLEND)
                gl.disableVertexAttribArray(v_id)

                gl.useProgram(progAvg)
                gl.uniform1i(u_texLength, grid.textureLength)
                gl.viewport(0, 0, grid.textureLength, grid.textureLength)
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

            // All passes inside the PCG loop draw the same quad. Fix its
            // attribute location before linking so it can stay bound.
            const position = 0
            function iterationProgram(fragment, vertex = require('./shaders/quad-vert.glsl')) {
                const prog = gl.createProgram()
                gl.bindAttribLocation(prog, position, 'v_pos')
                addShaders(prog, [
                    getShader(vertex, gl.VERTEX_SHADER),
                    getShader(fragment, gl.FRAGMENT_SHADER)
                ])
                gl.useProgram(prog)
                return prog
            }

            // Reduce independent tiles in FP32. The last tile is summed in
            // the vertices of the update pass, avoiding a separate scalar draw.
            const tileSize = 14
            const tileDefine = '#define TILE ' + tileSize + '\n'
            const levels = []
            let finalSize = grid.textureLength
            do {
                finalSize = Math.ceil(finalSize / tileSize)
                levels.push(finalSize)
            } while (finalSize > tileSize)
            const partials = levels.slice(0, -1).map(n => scratchTarget(n))
            const sigma = [scratchTarget(finalSize), scratchTarget(finalSize)]
            const sAs = scratchTarget(finalSize)

            // Product selectors in pressure-reduce-frag.glsl (0 sums existing partials).
            const dotRR = 1, dotRZ = 2, dotSAs = 3
            const reduce = (function() {
                const prog = iterationProgram(tileDefine + require('./shaders/pressure-reduce-frag.glsl'))
                gl.uniform1i(gl.getUniformLocation(prog, 'u_input'), 0)
                const inputSize = gl.getUniformLocation(prog, 'u_inputSize')
                const product = gl.getUniformLocation(prog, 'u_product')
                return function(output, operation) {
                    gl.useProgram(prog)
                    for (let i = 0; i < levels.length; ++i) {
                        const source = i === 0 ? grid.PCG1 : partials[i - 1]
                        const target = i === partials.length ? output : partials[i]
                        gl.bindTexture(gl.TEXTURE_2D, source.tex)
                        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo)
                        gl.uniform1f(inputSize, i === 0 ? grid.textureLength : levels[i - 1])
                        gl.uniform1i(product, i === 0 ? operation : 0)
                        gl.viewport(0, 0, levels[i], levels[i])
                        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
                    }
                }
            })()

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

            const applyIC = (function() {
                const prog = iterationProgram(require('./shaders/pressure-preconditionz-frag.glsl'))
                gl.uniform1i(gl.getUniformLocation(prog, 'u_pcg'), 0)
                const step = gl.getUniformLocation(prog, 'u_step')
                gl.uniform1i(gl.getUniformLocation(prog, 'u_pre'), 4)
                gl.uniform3i(gl.getUniformLocation(prog, 'u_count'), ...grid.count)
                gl.uniform1i(gl.getUniformLocation(prog, 'u_texLength'), grid.textureLength)

                return function() {
                    gl.useProgram(prog)
                    for (let pass = 0; pass < 2; ++pass) {
                        gl.uniform1i(step, pass)
                        drawUpdate()
                    }
                }
            })()

            function drawUpdate() {
                gl.activeTexture(gl.TEXTURE0)
                gl.bindTexture(gl.TEXTURE_2D, grid.PCG1.tex)
                gl.bindFramebuffer(gl.FRAMEBUFFER, grid.PCG2.fbo)
                gl.viewport(0, 0, grid.textureLength, grid.textureLength)
                gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
                const temp = grid.PCG1
                grid.PCG1 = grid.PCG2
                grid.PCG2 = temp
            }

            // Form the scalar coefficient once per quad vertex. The fragment
            // shader uses that same coefficient for the center and its stencil.
            function makeUpdate(shader) {
                const vs = '#define SIZE ' + finalSize + '\n' + require('./shaders/pressure-ratio-vert.glsl')
                const prog = iterationProgram(shader, vs)
                const initial = gl.getUniformLocation(prog, 'u_initial')
                const precondition = gl.getUniformLocation(prog, 'u_preconditioned')
                const searchOnly = gl.getUniformLocation(prog, 'u_searchOnly')
                gl.uniform1i(gl.getUniformLocation(prog, 'u_pcg'), 0)
                gl.uniform1i(gl.getUniformLocation(prog, 'u_numerator'), 1)
                gl.uniform1i(gl.getUniformLocation(prog, 'u_denominator'), 2)
                gl.uniform1i(gl.getUniformLocation(prog, 'u_A'), 3)
                const [nx, ny] = grid.count
                gl.uniform3f(gl.getUniformLocation(prog, 'u_stride'), 1, nx, nx * ny)
                gl.uniform1f(gl.getUniformLocation(prog, 'u_width'), grid.textureLength)
                gl.uniform1f(gl.getUniformLocation(prog, 'u_scale'), 1 / (grid.cellSize * grid.cellSize))

                return function(numerator, denominator, preconditioned, onlySearch = false) {
                    gl.useProgram(prog)
                    gl.uniform1i(initial, !denominator)
                    if (precondition) gl.uniform1i(precondition, preconditioned)
                    if (searchOnly) gl.uniform1i(searchOnly, onlySearch)
                    gl.activeTexture(gl.TEXTURE1)
                    gl.bindTexture(gl.TEXTURE_2D, numerator.tex)
                    gl.activeTexture(gl.TEXTURE2)
                    gl.bindTexture(gl.TEXTURE_2D, (denominator || numerator).tex)
                    drawUpdate()
                }
            }

            const updateGuess = makeUpdate(require('./shaders/pressure-updateGuess-frag.glsl'))
            const updateIPP = makeUpdate(require('./shaders/pressure-ipp-frag.glsl'))
            const updateSearch = makeUpdate(require('./shaders/pressure-As-frag.glsl'))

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

                const ipp = settings.precondition && settings.ipp
                const ic = settings.precondition && !settings.ipp
                if (ic) {
                    buildIC()
                    gl.activeTexture(gl.TEXTURE4)
                    gl.bindTexture(gl.TEXTURE_2D, grid.MIC1.tex)
                }
                gl.activeTexture(gl.TEXTURE3)
                gl.bindTexture(gl.TEXTURE_2D, grid.P.tex)
                gl.activeTexture(gl.TEXTURE0)
                gl.bindBuffer(gl.ARRAY_BUFFER, quad_vbo)
                gl.enableVertexAttribArray(position)
                gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

                if (ic) applyIC()
                // No previous coefficient on initialization: p = 0, r = b, s = z.
                if (ipp) updateIPP(sigma[0], null)
                const update = ipp ? updateIPP : updateGuess
                const sigmaProduct = settings.precondition ? dotRZ : dotRR
                let current = 0
                reduce(sigma[current], sigmaProduct)
                for (let i = 0; i < solverSteps; ++i) {
                    // Compute s and A*s together, then p, r and (for IPP) z.
                    updateSearch(sigma[current], i ? sigma[1 - current] : null, settings.precondition)
                    reduce(sAs, dotSAs)
                    update(sigma[current], sAs)
                    if (ic) applyIC()
                    current = 1 - current
                    reduce(sigma[current], sigmaProduct)
                }
                // Keep the final direction and preconditioned residual for debug views.
                updateSearch(sigma[current], solverSteps ? sigma[1 - current] : null, settings.precondition, true)

                gl.disableVertexAttribArray(position)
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