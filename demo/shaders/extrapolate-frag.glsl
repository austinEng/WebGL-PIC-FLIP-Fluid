precision highp float;

uniform sampler2D u_grid;
uniform sampler2D u_types;
uniform int u_texLength;
uniform ivec3 u_count;
uniform bool u_first;
uniform bool u_extend;
varying vec2 f_uv;

@import ./include/grid;

bool fluid(ivec3 cell) {
    return gridAt(u_types, cell, u_count, u_texLength).r == 1.0;
}

// At each texel the three lower faces can belong to different layers.
// Pack their validity flags in the unused alpha channel between passes.
vec3 knownFaces(ivec3 cell, float flags) {
    if (!u_first) return mod(floor(flags / vec3(1.0, 2.0, 4.0)), 2.0);
    if (fluid(cell)) return vec3(1.0);
    return vec3(cell.x > 0 && fluid(cell - ivec3(1,0,0)),
                cell.y > 0 && fluid(cell - ivec3(0,1,0)),
                cell.z > 0 && fluid(cell - ivec3(0,0,1)));
}

void accumulate(ivec3 center, ivec3 offset, inout vec3 sum, inout vec3 weights) {
    ivec3 cell = center + offset;
    if (!checkIdx(cell, u_count - 1)) return;
    vec4 v = gridAt(u_grid, cell, u_count, u_texLength);
    vec3 known = knownFaces(cell, v.w);
    // The single-layer transfer uses only neighbors transverse to each face.
    if (!u_extend) known *= 1.0 - abs(vec3(offset));
    sum += v.xyz * known;
    weights += known;
}

void main() {
    ivec3 cell = UVtoXYZ(f_uv, u_texLength, u_count);
    vec4 v = texture2D(u_grid, f_uv);
    if (!checkIdx(cell, u_count - 1)) {
        gl_FragColor = v;
        return;
    }

    vec3 known = knownFaces(cell, v.w);
    // Preserve the normal component on a wall, including the original
    // pre-projection velocity needed to compute the FLIP increment.
    vec3 writable = (1.0 - known) * sign(vec3(cell));
    if (any(greaterThan(writable, vec3(0.0)))) {
        vec3 sum = vec3(0.0), weights = vec3(0.0);
        accumulate(cell,  ivec3(1,0,0), sum, weights);
        accumulate(cell, -ivec3(1,0,0), sum, weights);
        accumulate(cell,  ivec3(0,1,0), sum, weights);
        accumulate(cell, -ivec3(0,1,0), sum, weights);
        accumulate(cell,  ivec3(0,0,1), sum, weights);
        accumulate(cell, -ivec3(0,0,1), sum, weights);
        vec3 fill = writable * sign(weights);
        v.xyz = mix(v.xyz, sum / max(weights, vec3(1.0)), fill);
        known += fill;
    }
    gl_FragColor = vec4(v.xyz, dot(known, vec3(1.0, 2.0, 4.0)));
}
