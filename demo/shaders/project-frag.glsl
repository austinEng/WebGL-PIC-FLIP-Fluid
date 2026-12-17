precision highp float;

varying vec3 fraction;
varying float speed;

void main() {
    // Point coordinates start at the upper left, framebuffer rows at the bottom.
    vec2 corner = step(vec2(0.5), vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y));
    vec2 w = 1.0 - abs(fraction.xy - corner);
    vec2 weights = (w.x * w.y) * vec2(1.0 - fraction.z, fraction.z);
    vec2 value = vec2(speed, 1.0);
    gl_FragColor = vec4(weights.x * value, weights.y * value);
}
