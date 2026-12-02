// GTA Collection - Main Vertex Shader
attribute vec3 aPosition;
attribute vec2 aTexCoord;
attribute vec3 aNormal;

uniform mat4 uProjectionMatrix;
uniform mat4 uViewMatrix;
uniform mat4 uModelMatrix;

varying vec2 vTexCoord;
varying vec3 vNormal;
varying vec3 vLightDir;

void main() {
    // Transform position
    vec4 position = vec4(aPosition, 1.0);
    gl_Position = uProjectionMatrix * uViewMatrix * uModelMatrix * position;
    
    // Pass texture coordinates
    vTexCoord = aTexCoord;
    
    // Transform normal for lighting
    mat3 normalMatrix = mat3(uModelMatrix);
    vNormal = normalize(normalMatrix * aNormal);
    
    // Calculate light direction (simplified)
    vec3 worldPos = vec3(uModelMatrix * position);
    vLightDir = normalize(vec3(0.5, 1.0, -0.3)) - worldPos;
}
