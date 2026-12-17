precision highp float;

uniform sampler2D u_pcg;
uniform sampler2D u_A;
varying vec2 f_uv;
varying float f_ratio;

@import ./include/pressure;

// Read the updated residual directly from (r, A*s). The initial application
// uses alpha = 0 and the right-hand side already stored in r.
float residual(float idx) {
    vec4 state = texture2D(u_pcg, pressureUV(idx));
    return state.y - f_ratio * state.z;
}

// q = H^T r. The positive boundary faces occupy allocated padding.
float upper(float idx, vec4 row, float r) {
    vec3 neighbors = vec3(residual(idx + u_stride.x),
                          residual(idx + u_stride.y),
                          residual(idx + u_stride.z));
    return r - dot(row.xyz, neighbors) / row.w;
}

// Reconstruct the three preceding q values instead of storing a temporary grid.
float lowerTerm(float idx) {
    vec4 row = texture2D(u_A, pressureUV(idx));
    if (row.w == 0.0) return 0.0;
    return upper(idx, row, residual(idx)) / row.w;
}

void main() {
    vec4 row = texture2D(u_A, f_uv);
    if (row.w == 0.0) {
        gl_FragColor = vec4(0.0);
        return;
    }
    float idx = pressureIndex();
    vec4 curr = texture2D(u_pcg, f_uv);
    curr.x += f_ratio * curr.w;
    curr.y -= f_ratio * curr.z;
    // H = I - L D^-1, and every connected off-diagonal is -1.
    curr.z = upper(idx, row, curr.y) + lowerTerm(idx - u_stride.x)
           + lowerTerm(idx - u_stride.y) + lowerTerm(idx - u_stride.z);
    gl_FragColor = curr;
}
