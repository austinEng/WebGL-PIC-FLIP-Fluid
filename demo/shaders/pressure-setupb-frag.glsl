precision highp float;

uniform ivec3 u_count;
uniform sampler2D u_types;
uniform sampler2D u_A;
uniform int u_texLength;
uniform float u_scale;
varying vec2 f_uv;

@import ./include/grid;

void main() {
    ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);
    if (!checkIdx(idx, u_count - 1) || texture2D(u_types, f_uv).r != 1.0) {
        gl_FragColor = vec4(0.0);
        return;
    }

    // enforceBoundary has already substituted the stationary wall velocities.
    vec3 lo = texture2D(u_A, f_uv).xyz;
    vec3 hi = vec3(gridAt(u_A, idx + ivec3(1,0,0), u_count, u_texLength).x,
                   gridAt(u_A, idx + ivec3(0,1,0), u_count, u_texLength).y,
                   gridAt(u_A, idx + ivec3(0,0,1), u_count, u_texLength).z);
    float b = -u_scale * dot(hi - lo, vec3(1.0));
    // Channels are pressure, residual, temporary vector, search direction.
    gl_FragColor = vec4(0.0, b, 0.0, b);
}
