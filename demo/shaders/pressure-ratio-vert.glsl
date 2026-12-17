attribute vec2 v_pos;
uniform bool u_initial;
uniform sampler2D u_numerator;
uniform sampler2D u_denominator;
varying vec2 f_uv;
varying float f_ratio;

// Each vertex sees the same tile sums, so the ratio is constant over the
// quad. The two updates use alpha = sigma / sAs and beta = next / sigma.
void main() {
    f_uv = v_pos * 0.5 + 0.5;
    gl_Position = vec4(v_pos, 0.0, 1.0);
    if (u_initial) {
        f_ratio = 0.0;
        return;
    }
    vec2 sum = vec2(0.0);
    for (int y = 0; y < SIZE; ++y) {
        for (int x = 0; x < SIZE; ++x) {
            vec2 uv = (vec2(x, y) + 0.5) / float(SIZE);
            sum += vec2(texture2D(u_numerator, uv).x, texture2D(u_denominator, uv).x);
        }
    }
    f_ratio = sum.x > 0.0 && sum.y > 0.0 ? sum.x / sum.y : 0.0;
}
