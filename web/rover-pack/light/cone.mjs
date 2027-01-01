// The beam of the own headlights in fog, rain, snow and dust. The light is added up
// along the line of sight in a few steps, inside a box around the beam. The box is
// drawn only while it is dark and something floats in the air.
const NEAR = 0.46
const FAR = 9

/** Corners of the box in the frame of the rover: x right, y up, z back. */
function shape() {
  const a = [-0.3, 0.3, 0.12, 0.56, -NEAR]
  const b = [-4.4, 4.4, -0.05, 1.05, -FAR]
  const at = []
  for (const [l, r, low, top, z] of [a, b]) at.push(l, low, z, r, low, z, r, top, z, l, top, z)
  // Outside faces only, counted against the clock.
  const quads = [
    [0, 1, 2, 3],
    [5, 4, 7, 6],
    [4, 0, 3, 7],
    [1, 5, 6, 2],
    [3, 2, 6, 7],
    [4, 5, 1, 0],
  ]
  return { at, index: quads.flatMap(([p, q, r, s]) => [p, q, r, p, r, s]) }
}

const BOX = `varying vec3 vLtAt; void main(){ vec4 p=modelMatrix*vec4(position,1.); vLtAt=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }`
const beam = steps => `
varying vec3 vLtAt; uniform vec4 headAt[1]; uniform vec4 headTo[1]; uniform float mist; uniform float floorAt;
void main(){
  vec3 d=normalize(vLtAt-cameraPosition),f=headTo[0].xyz;
  vec3 side=vec3(-f.z,0.,f.x),up=cross(side,f);
  // The line of sight ends on the road.
  float end=d.y<-.001?min(9.,(floorAt-vLtAt.y)/d.y):9.;
  float step1=max(0.,end)/${steps}.;
  // Neighbours start at evenly spread depths: no bands, and no grain that one sees.
  float t=(.3+.4*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))*step1;
  float sum=0.;
  for(int i=0;i<${steps};i++){
    vec3 p=vLtAt+d*t-headAt[0].xyz; t+=step1;
    float z=dot(p,f);
    if(z<.03||z>${FAR.toFixed(1)}) continue;
    float v=dot(p,up)/z;
    vec2 h=(vec2(abs(dot(p,side)))+vec2(-1.,1.)*headTo[0].w)/z;
    // Gone before the side of the box.
    vec2 wide=exp(-h*h*9.)*(1.-smoothstep(.16,.46,abs(h)));
    float end2=1.-z/${FAR.toFixed(1)};
    sum+=(wide.x+wide.y)*(1.-smoothstep(-.015,.03,v))*exp(-v*v*7.)*end2*end2*smoothstep(0.,1.3,z)/(1.+z*z*.22);
  }
  gl_FragColor=vec4(vec3(1.,.92,.80)*(1.-exp(-sum*step1*mist*headAt[0].w*.55)),1.);
  #include <colorspace_fragment>
}`

export function cone(T, world) {
  const steps = world.quality === 3 ? 10 : world.quality ? 6 : 4
  const { at, index } = shape()
  const geometry = new T.Geometry()
  geometry.setAttribute('position', new T.Attribute(new Float32Array(at), 3))
  geometry.setIndex(new T.Attribute(new Uint16Array(index), 1))
  const material = new T.Shader({
    vertexShader: BOX,
    fragmentShader: beam(steps),
    uniforms: {
      headAt: world.uniforms.headAt,
      headTo: world.uniforms.headTo,
      mist: { value: 0 },
      floorAt: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: 2,
    toneMapped: false,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'Light in the mist'
  mesh.frustumCulled = false
  mesh.renderOrder = 6
  mesh.visible = false
  mesh.rotation.order = 'YXZ'
  return {
    mesh,
    /** `mist` 0..1: how much floats in the air. Seen only from outside the rover. */
    update(car, mist, outside) {
      mesh.visible = outside && mist > 0.02 && world.uniforms.headAt.value[0].w > 0.02
      if (!mesh.visible) return
      mesh.position.set(car.x, car.y, car.z)
      mesh.rotation.set(car.pitch || 0, -car.yaw, 0)
      material.uniforms.mist.value = mist
      material.uniforms.floorAt.value = car.y
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}
