// Replay-only light trailing the two rear wheels of the selected rover.
// The turbine nozzles are part of the normal vehicle rig. The wake gives
// a readable cue from a high camera or in a simplified 201-rover field.
// Everything follows the displayed tick, including a paused export.
const VERTEX = `
uniform float seconds;
uniform float reach;
varying vec2 uvWake;
varying float shade;
void main(){
  float side=sign(position.z);
  float flank=abs(position.z);
  float x=position.x;
  float t=position.y;
  float z=t*reach;
  float roll=sin(t*4.-seconds*14.+side)*t*.022;
  vec3 p=vec3(side*(.225+t*.094+roll),.048,.245+z);
  float width=.065*(1.+.56*t);
  if(flank<1.5){
    p.x+=x*width;
  }else if(flank<2.5){
    p.y+=x*width*.68+t*.055;
    p.x+=x*width*.38;
  }else{
    p.x+=x*.31;
    p.y=.025;
  }
  uvWake=vec2(x,t);
  shade=flank;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`
const FRAGMENT = `
uniform float seconds;
varying vec2 uvWake;
varying float shade;
void main(){
  float t=uvWake.y;
  float x=abs(uvWake.x);
  float fall=(1.-smoothstep(.12,1.,t))*smoothstep(.0,.07,t);
  float beat=.79+.21*sin(15.*t-seconds*29.);
  float line=1.-smoothstep(.1,1.,x);
  vec3 body=mix(vec3(.009,.092,.62),vec3(.015,.89,1.),line*beat);
  vec3 color=mix(body,vec3(.75,1.,1.),(1.-smoothstep(.0,.32,x))*fall);
  float alpha=line*fall*.94;
  if(shade>2.5){
    color=vec3(.005,.38,.95);
    alpha=line*line*fall*.32;
  }
  gl_FragColor=vec4(color,alpha);
  #include <colorspace_fragment>
}`

export function wake(T, scene) {
  const geometry = new T.Geometry()
  const positions = []
  for (const side of [-1, 1])
    for (const face of [3, 1, 2])
      for (const [x, z] of [
        [-1, 0],
        [1, 0],
        [1, 1],
        [-1, 0],
        [1, 1],
        [-1, 1],
      ])
        positions.push(x, z, face * side)
  geometry.setAttribute('position', new T.Attribute(new Float32Array(positions), 3))
  const uniforms = { seconds: { value: 0 }, reach: { value: 0 } }
  const material = new T.Shader({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    side: 2,
    transparent: true,
    depthWrite: false,
    fog: false,
  })
  material.forceSinglePass = true
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'Nitro wake'
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.renderOrder = 3
  scene.add(mesh)
  return {
    show(car, seconds) {
      mesh.visible = !!car
      if (!car) return
      mesh.position.set(car.x, car.y, car.z)
      mesh.rotation.set(car.pitch || 0, -car.yaw, car.roll || 0, 'YXZ')
      uniforms.seconds.value = seconds
      uniforms.reach.value = 0.85 + Math.min(1.25, Math.abs(car.speed || 0) * 0.083)
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}
