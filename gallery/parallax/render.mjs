import { W, H, N, indexBuffer } from './geometry.mjs'

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 point;
layout(location=1) in vec2 coord;
layout(location=2) in vec3 attributes;
out vec2 uv;
out vec3 material;
uniform mat4 view;
void main(){
  gl_Position=view*vec4(point,1.0);
  uv=coord;
  material=attributes;
}`
const fragment = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
in vec3 material;
uniform sampler2D photograph;
uniform sampler2D estimate;
uniform int mode;
uniform bool fillGaps;
out vec4 colour;
void main(){
  if(material.z<0.0){
    if(mode==2)colour=vec4(1.0,.23,.42,1.0);
    else if(!fillGaps)colour=vec4(.09,.12,.17,1.0);
    else colour=texture(estimate,uv);
    return;
  }
  vec3 original=texture(photograph,uv).rgb;
  float d=material.x;
  vec3 result=original;
  if(mode==1)result=vec3(.075,.17,.36)+d*vec3(.90,.75,.48);
  if(mode==2){
    float y=dot(original,vec3(.25,.5,.25))*.32;
    result=vec3(y)+mix(vec3(0.,.61,.71),vec3(.78,.38,0.),material.y);
  }
  if(mode==3){
    vec2 grid=fract(uv*vec2(32.,18.));
    result=min(grid.x,grid.y)<.045? vec3(.12,.33,.50) :
      vec3(.18,.32,.43)+material.z*vec3(.58,.55,.51);
  }
  colour=vec4(result,1.0);
}`

function driver(canvas, arrays) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
    depth: true,
  })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [kind, text] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const shader = gl.createShader(kind)
    gl.shaderSource(shader, text)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const uniform = name => gl.getUniformLocation(program, name)
  const view = uniform('view'),
    mode = uniform('mode'),
    gaps = uniform('fillGaps')
  const vertices = gl.createBuffer(),
    indices = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices)
  gl.bufferData(gl.ARRAY_BUFFER, arrays.mesh.byteLength, gl.DYNAMIC_DRAW)
  for (const [i, count, offset] of [
    [0, 3, 0],
    [1, 2, 12],
    [2, 3, 20],
  ]) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, count, gl.FLOAT, false, 32, offset)
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indexBuffer(), gl.STATIC_DRAW)
  const textures = ['photograph', 'estimate'].map((name, i) => {
    const tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.uniform1i(uniform(name), i)
    return tex
  })
  gl.enable(gl.DEPTH_TEST)
  gl.depthFunc(gl.LESS)
  gl.clearColor(0.09, 0.12, 0.17, 1)
  gl.disable(gl.DITHER)
  function load(photo) {
    gl.activeTexture(gl.TEXTURE0)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, photo)
  }
  function geometry(back) {
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, arrays.mesh)
    if (back) {
      gl.activeTexture(gl.TEXTURE1)
      const bytes = new Uint8Array(arrays.background.buffer, arrays.background.byteOffset, N * 4)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
    }
  }
  function render(layer, fill) {
    if (gl.isContextLost()) throw Error('WebGL unavailable')
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.uniformMatrix4fv(view, false, arrays.matrix)
    gl.uniform1i(mode, layer)
    gl.uniform1i(gaps, fill ? 1 : 0)
    gl.drawElements(gl.TRIANGLES, (N + 1) * 6, gl.UNSIGNED_INT, 0)
    if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL error')
  }
  function dispose() {
    gl.deleteProgram(program)
    gl.deleteBuffer(vertices)
    gl.deleteBuffer(indices)
    for (const tex of textures) gl.deleteTexture(tex)
  }
  return { load, geometry, render, dispose }
}

export function renderer(app, holder, onFallback) {
  const { a, e, tr } = app
  const hardware = document.createElement('canvas'),
    software = document.createElement('canvas')
  for (const canvas of [hardware, software]) {
    canvas.setAttribute('role', 'img')
    app.localize(() => {
      canvas.setAttribute('aria-label', tr('Перспективный вид', 'Perspective render'))
    })
    canvas.className = 'dp-raster'
    canvas.hidden = true
    holder.prepend(canvas)
  }
  const context = software.getContext('2d', { alpha: false })
  let gpu
  function fallback() {
    gpu?.dispose()
    gpu = null
    hardware.hidden = true
    software.hidden = false
  }
  if (!new URLSearchParams(location.search).has('cpu'))
    try {
      gpu = driver(hardware, a)
    } catch {
      fallback()
    }
  hardware.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    fallback()
    onFallback()
  })
  function render(layer, fill, moving) {
    const w = holder.clientWidth || 1,
      h = holder.clientHeight || 1
    const cap = gpu ? 3145728 : moving ? 190000 : 1048576
    const scale = Math.min(
      gpu ? Math.max(1.45, devicePixelRatio) : 1.25,
      Math.sqrt(cap / (w * h)),
      2048 / w,
      2048 / h,
    )
    const width = Math.max(1, Math.floor(w * scale)),
      height = Math.max(1, Math.floor(h * scale))
    if (gpu) {
      if (hardware.width !== width || hardware.height !== height) {
        hardware.width = width
        hardware.height = height
      }
      try {
        gpu.render(layer, fill)
        hardware.hidden = false
        return
      } catch {
        fallback()
        return render(layer, fill, moving)
      }
    }
    if (software.width !== width || software.height !== height) {
      software.width = width
      software.height = height
    }
    e.render(width, height, layer, fill)
    const bytes = new Uint8ClampedArray(a.pixels.buffer, a.pixels.byteOffset, width * height * 4)
    context.putImageData(new ImageData(bytes, width, height), 0, 0)
    software.hidden = false
  }
  return {
    render,
    load: photo => gpu?.load(photo),
    geometry: back => gpu?.geometry(back),
    close: () => gpu?.dispose(),
    get canvas() {
      return gpu ? hardware : software
    },
    get backend() {
      return gpu ? 'WebGL 2' : 'Wasm'
    },
  }
}
