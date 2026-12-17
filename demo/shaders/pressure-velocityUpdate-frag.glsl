precision highp float;

uniform sampler2D u_grid;
uniform sampler2D u_types;
uniform sampler2D u_pcg;
uniform float u_scale;
uniform int u_texLength;
uniform ivec3 u_count;
varying vec2 f_uv;

@import ./include/grid;

float projectFace(float velocity, ivec3 lo, float pressure) {
    if (!checkIdx(lo, u_count - 1)) return 0.0;
    vec2 uv = XYZtoUV(lo, u_texLength, u_count);
    if (texture2D(u_types, uv).r == 2.0) return 0.0;
    // Air has zero pressure, so an air-air face is unchanged.
    return velocity - u_scale * (pressure - texture2D(u_pcg, uv).r);
}

void main() {
    ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);
    vec4 velocity = texture2D(u_grid, f_uv);
    if (!checkIdx(idx, u_count - 1) || texture2D(u_types, f_uv).r == 2.0) {
        velocity.xyz = vec3(0.0);
    } else {
        float pressure = texture2D(u_pcg, f_uv).r;
        velocity.x = projectFace(velocity.x, idx - ivec3(1,0,0), pressure);
        velocity.y = projectFace(velocity.y, idx - ivec3(0,1,0), pressure);
        velocity.z = projectFace(velocity.z, idx - ivec3(0,0,1), pressure);
    }
    gl_FragColor = velocity;
}
