precision highp float;

uniform sampler2D u_pcg;
uniform sampler2D u_pre;
uniform ivec3 u_count;
uniform int u_texLength;
uniform int u_step;
uniform bool u_setS;
varying vec2 f_uv;

@import ./include/grid;

float neighborValue(ivec3 cell) {
    if (!checkIdx(cell, u_count - 1)) return 0.0;
    vec2 uv = XYZtoUV(cell, u_texLength, u_count);
    vec4 neighbor = texture2D(u_pcg, uv);
    // Nonfluid cells have zero inverse pivot and zero intermediate value.
    return u_step == 0 ? neighbor.y * texture2D(u_pre, uv).x : neighbor.z;
}

void main() {
    vec4 curr = texture2D(u_pcg, f_uv);
    vec2 factor = texture2D(u_pre, f_uv).xy;
    if (factor.x == 0.0) {
        gl_FragColor = vec4(0.0);
        return;
    }

    // Forward solve and diagonal scaling, then backward substitution.
    // Red values in the first pass depend only on their own residual.
    bool black = factor.y == 1.0;
    if (u_step == 0) curr.z = curr.y * factor.x;
    if (black == (u_step == 0)) {
        ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);
        float sum = neighborValue(idx - ivec3(1,0,0)) + neighborValue(idx + ivec3(1,0,0))
                  + neighborValue(idx - ivec3(0,1,0)) + neighborValue(idx + ivec3(0,1,0))
                  + neighborValue(idx - ivec3(0,0,1)) + neighborValue(idx + ivec3(0,0,1));
        curr.z += factor.x * sum;
    }
    if (u_step == 1 && u_setS) curr.w = curr.z;
    gl_FragColor = curr;
}
