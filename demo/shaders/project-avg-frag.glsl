precision highp float;

uniform sampler2D u_sumX;
uniform sampler2D u_sumY;
uniform sampler2D u_sumZ;
varying vec2 f_uv;

float average(vec2 sums) {
    return sums.y > 0.0 ? sums.x / sums.y : 0.0;
}

void main() {
    gl_FragColor = vec4(average(texture2D(u_sumX, f_uv).rg),
                        average(texture2D(u_sumY, f_uv).rg),
                        average(texture2D(u_sumZ, f_uv).rg), 0.0);
}
