precision highp float;

uniform sampler2D u_pcg;
uniform sampler2D u_const;
uniform float u_sigmaRow;
varying vec2 f_uv;

void main() {
    vec4 curr = texture2D(u_pcg, f_uv);
    float sigma = texture2D(u_const, vec2(0.0, u_sigmaRow)).x;
    float sAs = texture2D(u_const, vec2(1.0, 0.0)).x;
    float alpha = sigma > 0.0 && sAs > 0.0 ? sigma / sAs : 0.0;
    curr.x += alpha * curr.w;
    curr.y -= alpha * curr.z;
    gl_FragColor = curr;
}
