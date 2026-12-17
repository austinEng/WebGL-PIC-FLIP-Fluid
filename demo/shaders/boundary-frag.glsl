precision highp float;

uniform sampler2D u_grid;
uniform sampler2D u_types;
uniform int u_texLength;
uniform ivec3 u_count;
varying vec2 f_uv;

@import ./include/grid;

bool blocked(ivec3 cell) {
    return !checkIdx(cell, u_count - 1) || gridAt(u_types, cell, u_count, u_texLength).r == 2.0;
}

void main() {
    ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);
    vec4 velocity = texture2D(u_grid, f_uv);
    // Either side of a stationary wall fixes the normal velocity to zero.
    if (blocked(idx)) {
        velocity.xyz = vec3(0.0);
    } else {
        if (blocked(idx - ivec3(1,0,0))) velocity.x = 0.0;
        if (blocked(idx - ivec3(0,1,0))) velocity.y = 0.0;
        if (blocked(idx - ivec3(0,0,1))) velocity.z = 0.0;
    }
    gl_FragColor = velocity;
}
