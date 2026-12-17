uniform ivec3 u_count;
uniform int u_columns;
uniform vec2 u_invSize;

// XY address of a face in the tiled Z slices of a scatter texture.
vec2 scatterPixel(ivec3 idx) {
    int row = idx.z / u_columns;
    ivec2 tile = ivec2(idx.z - row * u_columns, row);
    return vec2(tile * u_count.xy + idx.xy);
}
