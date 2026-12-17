'use strict'

module.exports = function(gl) {
  function getShader(source, type) {
    var shader = gl.createShader(type);
    // Mobile GLSL defaults can truncate texture reads and flattened indices.
    gl.shaderSource(shader, 'precision highp sampler2D;\nprecision highp int;\n' + source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error("Could not compile shader!");
      console.error(source);
      console.error(gl.getShaderInfoLog(shader));
    }
    return shader;
  }

  function addShaders(program, shaders) {
    for (let i = 0; i < shaders.length; ++i) {
      gl.attachShader(program, shaders[i])
    }

    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error("Failed to link program");
      console.error(gl.getProgramInfoLog(program));
    }
  }

  function setupFramebufferTexture(tex, fbo, width, height, buffer, halfFloat = false) {
    gl.bindTexture(gl.TEXTURE_2D, tex)
    if (halfFloat) {
      const type = gl.webgl2 ? gl.HALF_FLOAT : gl.getExtension('OES_texture_half_float').HALF_FLOAT_OES
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.webgl2 ? gl.RGBA16F : gl.RGBA, width, height, 0, gl.RGBA, type, buffer)
    } else if (gl.webgl2) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, buffer)
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.FLOAT, buffer)
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.bindTexture(gl.TEXTURE_2D, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error('Incomplete simulation framebuffer (' + width + ' × ' + height + ')')
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }

  return {
    getShader,
    addShaders,
    setupFramebufferTexture
  }
}
