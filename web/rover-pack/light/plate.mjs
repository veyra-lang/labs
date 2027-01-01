// The workshop can draw several parked vehicles and take a separate
// portrait at the same time. Give each its own footprint, measured in the
// chassis frame, independent of the road shader's moving light slots.
import { REACH } from './bake.mjs'
import { MOUNTS } from '../kinds.mjs'

export function footprint(m) {
  const { hull, floor, up = 0, axles, wheel } = m
  return {
    // Ground clearance controls how far the shadow spreads past the sill.
    chassis: [
      hull.w - 0.032,
      (hull.z1 + hull.z0) * 0.5,
      (hull.z1 - hull.z0) * 0.5 - 0.038,
      floor + up,
    ],
    wheels: [wheel.x, wheel.w, wheel.r, m.track ? 1 : 0],
    axles: [axles[0], axles[1], axles.at(-1)],
  }
}

export function plate(T, root) {
  const chassis = new T.V4(),
    wheels = new T.V4(),
    axles = new T.V3()
  let current
  const update = () => {
    const m = root.userData.mounts ?? MOUNTS.courier
    if (m === current) return
    current = m
    const dims = footprint(m)
    chassis.set(...dims.chassis)
    wheels.set(...dims.wheels)
    axles.set(...dims.axles)
  }
  update()
  const material = new T.Shader({
    uniforms: { chassis: { value: chassis }, wheels: { value: wheels }, axles: { value: axles } },
    vertexShader: `
      varying vec2 site;
      void main(){
        site=vec2(position.x,-position.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 site;
      uniform vec4 chassis,wheels;
      uniform vec3 axles;
      void main(){
        vec2 body=max(vec2(abs(site.x),abs(site.y-chassis.y))-chassis.xz,0.);
        float height=chassis.w;
        float width=.126+height*.35;
        float belly=exp(-dot(body,body)/(width*width))*clamp(1.-height*1.46,.52,.88);
        vec3 d=abs(site.y-axles);
        float tire=min(d.x,min(d.y,d.z));
        float belt=max(0.,max(axles.x-site.y,site.y-axles.z));
        vec2 patchAt=vec2(max(0.,abs(abs(site.x)-wheels.x)-wheels.y*.68),mix(tire,belt,wheels.w));
        vec2 contact=patchAt/(vec2(.019,.029)+wheels.z*vec2(.048,.136));
        vec2 shoulder=patchAt/(vec2(.043,.055)+wheels.z*vec2(.29,.7));
        float sky=(1.-belly)*(1.-.63*exp(-dot(shoulder,shoulder)))*(1.-.97*exp(-dot(contact,contact)));
        gl_FragColor=vec4(.003,.002,.003,1.-sky);
      }`,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  const mesh = new T.Mesh(new T.Plane(REACH[0] * 2, REACH[1] * 2), material)
  mesh.name = 'Contact shading'
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = 0.0006
  mesh.renderOrder = -3
  root.add(mesh)
  return { update, dispose: () => material.dispose() }
}
