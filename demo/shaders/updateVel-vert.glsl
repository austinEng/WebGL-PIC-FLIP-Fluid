attribute float v_id;
uniform sampler2D u_particles;
uniform sampler2D u_gA;
uniform sampler2D u_gOld;
uniform float u_cellSize;
uniform vec3 u_min;
uniform vec3 u_max;
uniform ivec3 u_count;
uniform int u_particleTexLength;
uniform int u_gridTexLength;
uniform float u_t;
uniform float u_smooth;
uniform bool u_midpoint;
varying vec4 val;

@import ./include/grid;

vec3 velocityAt(sampler2D grid, vec3 pos) {
    return vec3(
        gridComponentInterpolate(grid, pos, u_min, -vec3(0,0.5,0.5), u_count, u_gridTexLength, u_cellSize, 0),
        gridComponentInterpolate(grid, pos, u_min, -vec3(0.5,0,0.5), u_count, u_gridTexLength, u_cellSize, 1),
        gridComponentInterpolate(grid, pos, u_min, -vec3(0.5,0.5,0), u_count, u_gridTexLength, u_cellSize, 2)
    );
}

void main() {
    int id = int(v_id);
    int pixel = 2 * (id / 2);
    int row = pixel / u_particleTexLength;
    vec2 uv = (vec2(pixel - row * u_particleTexLength, row) + 0.5) / float(u_particleTexLength);
    vec4 pos = texture2D(u_particles, uv);
    vec2 velUV = uv + vec2(1.0 / float(u_particleTexLength), 0.0);
    vec4 vel = texture2D(u_particles, velUV);
    vec3 current = velocityAt(u_gA, pos.xyz);

    // Each marker represents a volume of fluid. Clip its center half a
    // particle spacing inside every wall, away from the zero-flux face.
    vec3 inset = min(vec3(vel.w), 0.5 * (u_max - u_min));
    vec3 lo = u_min + inset;
    vec3 hi = u_max - inset;

    if (id == pixel && u_t == 0.0) {
        val = pos;
    } else if (id == pixel && u_midpoint) {
        // Follow the projected velocity field with a midpoint (RK2) step.
        vec3 mid = clamp(pos.xyz + 0.5 * u_t * current, lo, hi);
        val = vec4(clamp(pos.xyz + u_t * velocityAt(u_gA, mid), lo, hi), pos.w);
    } else {
        // The FLIP increment is sampled at the original particle position.
        vec3 flip = vel.xyz + (current - velocityAt(u_gOld, pos.xyz));
        vec3 next = (1.0 - u_smooth) * flip + u_smooth * current;
        if (id == pixel) {
            val = vec4(clamp(pos.xyz + u_t * next, lo, hi), pos.w);
        } else {
            uv = velUV;
            val = vec4(next, vel.w);
        }
    }
    gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
    gl_PointSize = 1.0;
}
