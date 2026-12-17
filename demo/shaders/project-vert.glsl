uniform vec3 u_min;
uniform float u_cellSize;
uniform int u_g;
attribute float v_id;
uniform sampler2D u_particles;
uniform int u_particleTexLength;
varying vec3 fraction;
varying float speed;

@import ./include/grid;
@import ./include/scatter;

void main() {
    int pixel = int(v_id) * 2;
    int row = pixel / u_particleTexLength;
    vec2 uv = (vec2(pixel - row * u_particleTexLength, row) + 0.5) / float(u_particleTexLength);
    vec3 pos = texture2D(u_particles, uv).rgb;
    vec3 velocity = texture2D(u_particles, uv + vec2(1.0 / float(u_particleTexLength), 0)).rgb;
    vec3 axis = u_g == 0 ? vec3(1,0,0) : (u_g == 1 ? vec3(0,1,0) : vec3(0,0,1));
    vec3 face = faceIndex(pos, u_min, -0.5 * (1.0 - axis), u_count, u_cellSize);

    // At a high wall use the last pair and put all weight on its high end.
    // The point then never spills into an adjacent slice of the atlas.
    vec3 base = min(floor(face), vec3(u_count - 2));
    fraction = face - base;
    speed = dot(velocity, axis);
    gl_PointSize = 2.0;
    gl_Position = vec4((scatterPixel(ivec3(base)) + 1.0) * u_invSize * 2.0 - 1.0, 0.0, 1.0);
}
