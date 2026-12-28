const vertex = `#version 300 es
void main(){
  vec2 p=gl_VertexID==0?vec2(-1,-1):gl_VertexID==1?vec2(3,-1):vec2(-1,3);
  gl_Position=vec4(p,0,1);
}`

export function fragment(program) {
  const args = program.parameters.slice(2).map((p, i) => {
    const read = 'uArgs[' + i + ']'
    return p.glsl === 'float' ? read : p.glsl + '(' + read + ')'
  })
  return `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uSize;
uniform float uArgs[${args.length}];
out vec4 outputColour;
${program.source}
void main() {
  vec2 p=(gl_FragCoord.xy-.5*uSize)/uSize.y;
  int rgb=${program.entry}(p.x,p.y,${args.join(',')});
  outputColour=vec4(float((rgb >> 16) & 255),float((rgb >> 8) & 255),float(rgb & 255),255.0)/255.0;
}`
}

export function webgl(canvas, program) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  })
  if (!gl) return null
  const handle = gl.createProgram()
  function shader(type, source) {
    const module = gl.createShader(type)
    gl.shaderSource(module, source)
    gl.compileShader(module)
    if (!gl.getShaderParameter(module, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(module)
      gl.deleteShader(module)
      throw Error('Shader compilation failed · ' + message)
    }
    gl.attachShader(handle, module)
    gl.deleteShader(module)
  }
  try {
    shader(gl.VERTEX_SHADER, vertex)
    shader(gl.FRAGMENT_SHADER, fragment(program))
    gl.linkProgram(handle)
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(handle))
  } catch (error) {
    gl.deleteProgram(handle)
    throw error
  }
  const size = gl.getUniformLocation(handle, 'uSize')
  const args = gl.getUniformLocation(handle, 'uArgs[0]')
  gl.disable(gl.DITHER)
  gl.useProgram(handle)
  const first = new Uint8Array(4)
  function draw(w, h, values, read = false, wait = false) {
    if (values.length !== program.parameters.length - 2) throw Error('Unexpected sample signature')
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    gl.viewport(0, 0, w, h)
    gl.uniform2f(size, w, h)
    gl.uniform1fv(args, values)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    let output = null
    if (read) {
      const bytes = new Uint8Array(w * h * 4)
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
      output = new ImageData(w, h)
      const stride = w * 4
      for (let y = 0; y < h; y++)
        output.data.set(bytes.subarray((h - y - 1) * stride, (h - y) * stride), y * stride)
    } else if (wait) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, first)
    else gl.flush()
    if ((read || wait) && (gl.getError() !== gl.NO_ERROR || gl.isContextLost()))
      throw Error('WebGL draw failed')
    return output
  }
  function settle() {
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    if (!fence) return Promise.reject(Error('Missing WebGL fence'))
    gl.flush()
    const started = performance.now()
    return new Promise((resolve, reject) => {
      function check() {
        const state = gl.clientWaitSync(fence, 0, 0)
        if (state === gl.TIMEOUT_EXPIRED && performance.now() - started < 12000) {
          setTimeout(check, 2)
          return
        }
        gl.deleteSync(fence)
        if (state === gl.CONDITION_SATISFIED || state === gl.ALREADY_SIGNALED) resolve()
        else reject(Error('WebGL renderer unavailable'))
      }
      check()
    })
  }
  return { draw, settle, close: () => gl.deleteProgram(handle) }
}

export function comparePixels(a, b) {
  if (a.width !== b.width || a.height !== b.height) throw Error('Different raster sizes')
  let sum = 0,
    outliers = 0
  for (let i = 0; i < a.data.length; i += 4) {
    let high = 0
    for (let j = 0; j < 3; j++) {
      const delta = Math.abs(a.data[i + j] - b.data[i + j])
      high = Math.max(high, delta)
      sum += delta
    }
    if (high > 32) outliers++
    if (a.data[i + 3] !== 255 || b.data[i + 3] !== 255) throw Error('Expected an opaque raster')
  }
  const pixels = a.width * a.height
  const mean = sum / (pixels * 3),
    fraction = outliers / pixels
  return { mean, fraction, equivalent: mean <= 3 && fraction <= 0.035 }
}
