precision highp float;

uniform sampler2D u_A;
uniform int u_texLength;
uniform ivec3 u_count;
varying vec2 f_uv;

@import ./include/grid;

float inverseDiagonal(ivec3 cell) {
    if (!checkIdx(cell, u_count - 1)) return 0.0;
    float d = gridAt(u_A, cell, u_count, u_texLength).w;
    return d > 0.0 ? 1.0 / d : 0.0;
}

void main() {
    ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);
    float d = texture2D(u_A, f_uv).w;
    if (d == 0.0) {
        gl_FragColor = vec4(0.0);
        return;
    }

    // Red-black IC(0), stored in LDL^T form. Every edge joins opposite
    // colors, so only black pivots depend on previously eliminated cells.
    bool black = mod(float(idx.x + idx.y + idx.z), 2.0) == 1.0;
    float pivot = d;
    if (black) {
        pivot -= inverseDiagonal(idx - ivec3(1,0,0)) + inverseDiagonal(idx + ivec3(1,0,0))
               + inverseDiagonal(idx - ivec3(0,1,0)) + inverseDiagonal(idx + ivec3(0,1,0))
               + inverseDiagonal(idx - ivec3(0,0,1)) + inverseDiagonal(idx + ivec3(0,0,1));
        if (pivot < 0.25 * d) pivot = d;
    }
    gl_FragColor = vec4(1.0 / pivot, float(black), 0.0, 0.0);
}
