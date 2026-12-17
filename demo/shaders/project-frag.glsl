precision highp float;

varying vec2 contribution;

void main() {
    gl_FragColor = vec4(contribution, 0.0, 0.0);
}
