uniform float u_width;
uniform vec3 u_stride;

// Use flattened half-texel centers throughout the stencil. Each axis has
// a zero high-side padding cell, so stepping off a low face wraps into
// padding in the preceding row or plane. Negative indices read the last
// texel, which is also padding.
float pressureIndex() {
    return gl_FragCoord.x + floor(gl_FragCoord.y) * u_width;
}

vec2 pressureUV(float index) {
    if (index < 0.0) return vec2(1.0);
    float row = floor(index / u_width);
    return vec2(index - row * u_width, row + 0.5) / u_width;
}
