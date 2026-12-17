precision highp float;

uniform sampler2D u_input;
uniform float u_inputSize;
uniform int u_product;

// Sum tiles into successively smaller 32-bit textures. The first
// level forms the dot product from PCG channels (p, r, z or As, s).
// Inactive rows and texture padding are zeroed by the pressure passes.
void main() {
    vec2 start = float(TILE) * floor(gl_FragCoord.xy);
    float sum = 0.0;
    for (int y = 0; y < TILE; ++y) {
        for (int x = 0; x < TILE; ++x) {
            vec2 pos = start + vec2(x, y);
            if (pos.x < u_inputSize && pos.y < u_inputSize) {
                vec4 v = texture2D(u_input, (pos + 0.5) / u_inputSize);
                if (u_product == 1) sum += v.y * v.y;
                else if (u_product == 2) sum += v.y * v.z;
                else if (u_product == 3) sum += v.w * v.z;
                else sum += v.x;
            }
        }
    }
    gl_FragColor = vec4(sum, 0.0, 0.0, 0.0);
}
