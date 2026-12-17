precision highp float;

uniform sampler2D u_pcg;
uniform sampler2D u_const;
uniform float u_sigmaRow;
uniform bool u_preconditioned;
varying vec2 f_uv;

void main() {
    vec4 curr = texture2D(u_pcg, f_uv);
    float sigma = texture2D(u_const, vec2(0.0, u_sigmaRow)).x;
    float sigmaNew = texture2D(u_const, vec2(0.0, 1.0 - u_sigmaRow)).x;
    float beta = sigma > 0.0 ? sigmaNew / sigma : 0.0;
    // Without preconditioning, z still holds A*s. CG needs the new residual.
    curr.w = (u_preconditioned ? curr.z : curr.y) + beta * curr.w;
    gl_FragColor = curr;
}
