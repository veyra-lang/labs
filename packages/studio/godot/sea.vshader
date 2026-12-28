shader_type spatial;
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;

uniform vec4 tint : source_color;
uniform vec4 crest : source_color;
uniform float tick_time;
varying vec2 world;

void vertex() {
    world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xz;
}

void fragment() {
    vec2 p = world;
    float t = tick_time;
    float d = sin(p.y * 6.7 + sin(p.x * 2.3 + t * 0.5) + 1.3 * t);
    float c = cos(p.x * 3.2 - t + cos(p.y * 2.0));
    float foam = smoothstep(0.94, 1.0, d * c);
    float ripple = sin(p.y * 19.0 + 1.9 * t + sin(p.x * 8.0) + c);
    ALBEDO = mix(tint.rgb, crest.rgb, 0.045 + 0.025 * d + 0.016 * ripple + 0.22 * foam);
    ALBEDO *= vec3(0.65, 0.74, 0.82);
    ROUGHNESS = 0.44 + 0.12 * c;
    SPECULAR = 0.27;
}
