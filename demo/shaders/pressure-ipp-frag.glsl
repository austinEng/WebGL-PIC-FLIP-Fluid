precision highp float;

uniform sampler2D u_pcg;
uniform sampler2D u_A;
uniform int u_step;
uniform int u_texLength;
uniform ivec3 u_count;
uniform bool u_setS;
varying vec2 f_uv;

@import ./include/grid;

// H = I - L D^-1. The stored off-diagonals point in the positive directions.
// For H, read the entry and the diagonal from the preceding row.
float lowerTerm(ivec3 neighbor, int axis) {
    if (!checkIdx(neighbor, u_count - 1)) return 0.0;
    vec2 uv = XYZtoUV(neighbor, u_texLength, u_count);
    vec4 row = texture2D(u_A, uv);
    float a = axis == 0 ? row.x : (axis == 1 ? row.y : row.z);
    return a * texture2D(u_pcg, uv).z / max(row.w, 1.0);
}

void main() {
    ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);
    vec4 curr = texture2D(u_pcg, f_uv);
    vec4 row = texture2D(u_A, f_uv);
    if (row.w == 0.0) {
        gl_FragColor = vec4(0.0);
        return;
    }

    if (u_step == 0) {
        // H^T r uses the current row's diagonal. The positive boundary
        // faces occupy allocated padding, and their coefficients are zero.
        vec3 r = vec3(gridAt(u_pcg, idx + ivec3(1,0,0), u_count, u_texLength).y,
                      gridAt(u_pcg, idx + ivec3(0,1,0), u_count, u_texLength).y,
                      gridAt(u_pcg, idx + ivec3(0,0,1), u_count, u_texLength).y);
        curr.z = curr.y - dot(row.xyz, r) / row.w;
    } else {
        // H (H^T r). Only the initial application initializes s.
        curr.z -= lowerTerm(idx - ivec3(1,0,0), 0)
                + lowerTerm(idx - ivec3(0,1,0), 1)
                + lowerTerm(idx - ivec3(0,0,1), 2);
        if (u_setS) curr.w = curr.z;
    }
    gl_FragColor = curr;
}
