// GTA Collection - Main Fragment Shader
precision mediump float;

uniform sampler2D uTexture;
uniform vec3 uLightColor;
uniform float uAmbient;

varying vec2 vTexCoord;
varying vec3 vNormal;
varying vec3 vLightDir;

void main() {
    // Sample texture
    vec4 texColor = texture2D(uTexture, vTexCoord);
    
    // Calculate lighting
    float diff = max(dot(vNormal, normalize(vLightDir)), 0.0);
    vec3 diffuse = diff * uLightColor;
    
    // Combine lighting with texture
    vec3 color = (uAmbient + diffuse) * texColor.rgb;
    
    gl_FragColor = vec4(color, texColor.a);
}
