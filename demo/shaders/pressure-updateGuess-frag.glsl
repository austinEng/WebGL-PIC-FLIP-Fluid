precision highp float;

uniform sampler2D u_pcg;
varying float f_ratio;
varying vec2 f_uv;

void main() {
    vec4 curr = texture2D(u_pcg, f_uv);
    curr.x += f_ratio * curr.w;
    curr.y -= f_ratio * curr.z;
    gl_FragColor = curr;
}
