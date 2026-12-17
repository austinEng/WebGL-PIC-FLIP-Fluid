uniform vec3 u_min;
uniform ivec3 u_count;
uniform float u_cellSize;
uniform int u_texLength;
attribute float v_id;
uniform sampler2D u_particles;
uniform int u_particleTexLength;
varying float type;

@import ./include/grid;

void main() {
    int pixel = 2 * int(v_id);
    int row = pixel / u_particleTexLength;
    vec2 uv = (vec2(pixel - row * u_particleTexLength, row) + 0.5) / float(u_particleTexLength);
    vec3 pos = texture2D(u_particles, uv).rgb;
    ivec3 idx = clampIdx(indexOf(pos, u_min, u_cellSize), ivec3(0), u_count - 2);

    type = 1.0;
    gl_PointSize = 1.0;
    gl_Position = vec4(XYZtoUV(idx, u_texLength, u_count) * 2.0 - 1.0, 0.0, 1.0);
}
