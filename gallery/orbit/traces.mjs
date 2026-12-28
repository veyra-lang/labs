import * as T from 'three'
import { samples, trajectories } from './cohort.mjs'

export function traces(vm, world) {
  const paths = trajectories(vm)
  const layers = [true, false].map((both, j) => {
    const color = both ? 0x73ffd7 : 0xff9adc
    const base = { depthTest: false, depthWrite: false, transparent: true }
    const lines = new Float32Array(paths.slots * paths.group * 6)
    const points = new Float32Array(paths.group * 3)
    const make = arr => {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(arr, 3).setUsage(T.DynamicDrawUsage))
      return g
    }
    const trail = new T.LineSegments(
      make(lines),
      new T.LineBasicMaterial({ ...base, color, opacity: 0.66 }),
    )
    const marker = new T.Points(
      make(points),
      new T.ShaderMaterial({
        ...base,
        uniforms: { size: { value: 1 }, tint: { value: new T.Color(color) }, ring: { value: j } },
        vertexShader: `uniform float size;
        void main(){
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          gl_PointSize=size;
        }`,
        fragmentShader: `uniform float ring; uniform vec3 tint;
        void main(){
          vec2 pos=abs(2.*gl_PointCoord-1.);
          float r=mix(length(pos),pos.x+pos.y,ring);
          if(r>1.||ring>.5&&r<.37)discard;
          vec3 color=mix(tint,vec3(.02,.035,.075),smoothstep(.65,.86,r));
          gl_FragColor=vec4(color,1.-smoothstep(.86,1.,r));
          #include <colorspace_fragment>
        }`,
      }),
    )
    trail.renderOrder = 10 + j
    marker.renderOrder = 12 + j
    trail.frustumCulled = marker.frustumCulled = false
    world.add(trail, marker)
    return (frames, ratio) => {
      const count = paths.geometry(both, lines, points, frames)
      marker.material.uniforms.size.value = (both ? 9 : 15) * ratio
      trail.geometry.attributes.position.needsUpdate = true
      marker.geometry.attributes.position.needsUpdate = true
      trail.geometry.setDrawRange(0, count)
      marker.geometry.setDrawRange(0, vm.exports.selected.value)
    }
  })
  return {
    csv: paths.csv,
    update(ratio) {
      const frames = samples(vm)
      layers.forEach(fn => fn(frames, ratio))
    },
  }
}
