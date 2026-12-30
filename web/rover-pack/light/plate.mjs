// The darkness under the rover in the garage: a plate just over the floor.
import { REACH } from './bake.mjs'
import { STANDING } from './stand.mjs'
import { COURIER } from './bake.mjs'

export function plate(T, root, standing) {
  standing.shapesOf([COURIER])
  const material = new T.Shader({
    uniforms: standing.uniforms,
    vertexShader: `varying vec3 vAt; void main(){ vAt=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vAt,1.); }`,
    fragmentShader: `varying vec3 vAt; ${STANDING}
      void main(){ vec2 s=standing(vAt); gl_FragColor=vec4(.004,.003,.004,1.-s.x*(1.-.9*smoothstep(.25,.95,s.y))); }`,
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
  return {
    update(state) {
      const at = standing.uniforms.standAt.value
      const turn = standing.uniforms.standTurn.value
      at[0].set(state.x || 0, state.y || 0, state.z || 0, 0)
      turn[0].set(Math.cos(state.yaw || 0), Math.sin(state.yaw || 0), 0, 1)
      for (let i = 1; i < at.length; i++) at[i].y = -99
    },
    dispose: () => material.dispose(),
  }
}
