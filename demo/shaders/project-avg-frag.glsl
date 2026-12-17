precision highp float;

uniform sampler2D u_sumX;
uniform sampler2D u_sumY;
uniform sampler2D u_sumZ;
uniform int u_texLength;
varying vec2 f_uv;

@import ./include/grid;
@import ./include/scatter;

float average(sampler2D sums, vec2 here, vec2 below, bool hasBelow) {
    vec2 total = texture2D(sums, here).rg;
    if (hasBelow) total += texture2D(sums, below).ba;
    return total.y > 0.0 ? total.x / total.y : 0.0;
}

void main() {
    ivec3 idx = UVtoXYZ(f_uv, u_texLength, u_count);
    if (idx.z >= u_count.z) {
        gl_FragColor = vec4(0.0);
        return;
    }
    // A face receives low-Z contributions in RG and high-Z contributions
    // from the preceding slice in BA. Normalize only after joining them.
    vec2 here = (scatterPixel(idx) + 0.5) * u_invSize;
    vec2 below = (scatterPixel(idx - ivec3(0, 0, 1)) + 0.5) * u_invSize;
    gl_FragColor = vec4(average(u_sumX, here, below, idx.z > 0),
                        average(u_sumY, here, below, idx.z > 0),
                        average(u_sumZ, here, below, idx.z > 0), 0.0);
}
