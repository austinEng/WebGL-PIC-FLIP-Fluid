precision highp float;

uniform sampler2D u_A;
uniform sampler2D u_pcg;
uniform float u_scale;
uniform bool u_preconditioned;
uniform bool u_searchOnly;
varying vec2 f_uv;
varying float f_ratio;

@import ./include/pressure;

// Form s = z + beta * s_old at each stencil sample. Plain CG uses r for z.
float direction(vec4 state) {
    return (u_preconditioned ? state.z : state.y) + f_ratio * state.w;
}

float neighbor(float idx) {
    return direction(texture2D(u_pcg, pressureUV(idx)));
}

void main() {
    vec4 curr = texture2D(u_pcg, f_uv);
    curr.w = direction(curr);
    if (u_searchOnly) {
        gl_FragColor = curr;
        return;
    }
    float diagonal = texture2D(u_A, f_uv).w;
    if (diagonal == 0.0) {
        gl_FragColor = vec4(0.0);
        return;
    }
    // Each fluid neighbor has coefficient -1. Non-fluid rows of r, z
    // and the search vector are zero throughout the solve.
    float idx = pressureIndex();
    float sum = neighbor(idx - u_stride.x) + neighbor(idx + u_stride.x)
              + neighbor(idx - u_stride.y) + neighbor(idx + u_stride.y)
              + neighbor(idx - u_stride.z) + neighbor(idx + u_stride.z);
    curr.z = u_scale * (diagonal * curr.w - sum);
    gl_FragColor = curr;
}
