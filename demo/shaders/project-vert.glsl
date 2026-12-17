uniform vec3 u_min;
uniform ivec3 u_count;
uniform ivec3 u_goffset;
uniform float u_cellSize;
uniform int u_texLength;
uniform int u_g;

attribute float v_id;
uniform sampler2D u_particles;
uniform int u_particleTexLength;
varying vec2 contribution;

@import ./include/grid;

void main() {
    int pixel = int(v_id) * 2;
    int row = pixel / u_particleTexLength;
    vec2 uv = (vec2(pixel - row * u_particleTexLength, row) + 0.5) / float(u_particleTexLength);
    vec3 pos = texture2D(u_particles, uv).rgb;
    vec3 axis = u_g == 0 ? vec3(1,0,0) : (u_g == 1 ? vec3(0,1,0) : vec3(0,0,1));
    vec3 offset = 0.5 * (1.0 - axis);

    // Deposit at the eight corners used by trilinear interpolation.
    vec3 face = faceIndex(pos, u_min, -offset, u_count, u_cellSize);
    ivec3 idx = ivec3(floor(face)) + u_goffset;
    vec3 weights = 1.0 - abs(face - vec3(idx));
    float weight = weights.x * weights.y * weights.z;
    gl_PointSize = 1.0;
    if (weight <= 0.0 || !checkIdx(idx, u_count - 1 + ivec3(axis))) {
        gl_Position = vec4(2,2,0,1);
        return;
    }

    // Position and velocity occupy adjacent texels in an even-width texture.
    vec3 velocity = texture2D(u_particles, uv + vec2(1.0 / float(u_particleTexLength), 0)).rgb;
    contribution = vec2(weight * dot(velocity, axis), weight);
    gl_Position = vec4(XYZtoUV(idx, u_texLength, u_count) * 2.0 - 1.0, 0.0, 1.0);
}
