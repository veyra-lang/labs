import { colours, painting, crop } from './appearance.mjs'
import { MeshAssets, visiblePixel } from './render/glb.mjs'
import { actorState } from './assets/clips.mjs'
import { bases, envelope, inverse, floorSurface, setBasis } from './transforms.mjs'
import { instanceKey } from './assets/placement.mjs'
import * as R from './render/index.mjs'
import { geometrySet, harbour, makeModel } from './art.mjs'

function guideLines() {
  const segments = []
  for (let n = -20; n <= 20; n++) segments.push(-20, 0, n, 20, 0, n, n, 0, -20, n, 0, 20)
  const geometry = new R.Geometry({ positions: new Float32Array(segments) })
  return new R.LineSegments(geometry, new R.LinePaint({ color: 0xfffcde, depthWrite: false }))
}
// A screen-aligned image is independent of the orbit and lighting.
function backdrop(map) {
  const sky = new R.Mesh(
    R.plane(2, 2),
    new R.Program({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        picture: { value: map },
        span: { value: map.repeat },
        start: { value: map.offset },
      },
      vertexShader:
        'varying vec2 skyUv; void main(){skyUv=uv;gl_Position=vec4(position.xy,.999,1.);}',
      fragmentShader:
        'varying vec2 skyUv; uniform sampler2D picture; uniform vec2 span,start; void main(){gl_FragColor=texture2D(picture,skyUv*span+start);\n #include <colorspace_fragment>\n}',
    }),
  )
  sky.frustumCulled = false
  sky.renderOrder = -300
  return sky
}
function water(colors) {
  const shader = new R.Program({
    uniforms: {
      uDeep: { value: new R.RGB(colors.surface) },
      uShine: { value: new R.RGB(colors.accent) },
      clock: { value: 0 },
      banks: { value: new Float32Array(18 * 4) },
      count: { value: 0 },
    },
    vertexShader: `
      varying vec3 world;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        world=p.xyz;
        gl_Position=projectionMatrix*viewMatrix*p;
      }
    `,
    fragmentShader: `
      uniform vec3 uDeep;
      uniform vec3 uShine;
      uniform float clock;
      uniform int count;
      uniform vec4 banks[18];
      varying vec3 world;
      float hash(vec2 p) {
        return fract(sin(dot(mod(p,47.),vec2(71.7,91.3)))*4375.3);
      }
      void main(){
        vec2 p=world.xz;
        float rip=sin(p.x*.74+sin(p.y*.35))*.5+sin(p.y*1.1)*.5;
        float shore=60.;
        float shadow=60.;
        for(int i=0;i<18;i++){
          if(i>=count) break;
          vec4 b=banks[i];
          vec2 d=abs(p-b.xy)-b.zw;
          shore=min(shore,length(max(d,0.))+.03*(sin(p.x*11.)+cos(p.y*10.)));
          vec2 q=abs(p-b.xy-vec2(.64,-.42))-b.zw;
          shadow=min(shadow,length(max(q,0.)));
        }
        float phase=clock*.56+sin(p.x*3.+clock)*.28+sin(p.y*6.-clock)*.16;
        float foam=1.-smoothstep(.05,.12,abs(shore-.17+.05*sin(phase*3.+p.x+p.y)));
        float shoreLight=(1.-smoothstep(.05,1.52,shore));
        float shade=.044+smoothstep(-1.,1.,rip)*.12+.39*shoreLight;
        shade+=.24*(1.-smoothstep(.02,.04,abs(shore-.55-.12*sin(phase*2.))))*smoothstep(.52,.9,.5+.5*cos(p.x*1.6+p.y*1.7));
        vec2 sampleAt=p*vec2(1.05,3.8)+vec2(clock*.14,.06*sin(p.x*3.+clock));
        vec2 grid=floor(sampleAt);
        vec2 delta=fract(sampleAt)-.5;
        float ink=hash(grid);
        float pulse=.5+.5*sin(clock*1.7+ink*71.);
        float streak=1.-smoothstep(.41,.5,length(delta*vec2(1.3,5.)));
        shade+=step(.825,ink)*streak*pulse*.65;
        float dist=length(world.xz-cameraPosition.xz*.08);
        vec3 col=mix(uDeep,uShine,clamp(shade+smoothstep(6.,24.,dist)*.5,0.,1.));
        col*=.72+.28*smoothstep(.03,1.6,shadow);
        col=mix(col,vec3(.91,.99,.94),.81*foam);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }
    `,
  })
  const lake = new R.Mesh(R.plane(20000, 20000), shader)
  lake.rotation.x = -Math.PI * 0.5
  lake.position.y = -2.3
  return lake
}
function free(root, materials = false) {
  const disposed = new Set()
  root.traverse(obj => {
    obj.geometry?.dispose()
    if (materials && obj.material && !disposed.has(obj.material)) {
      obj.material.dispose()
      disposed.add(obj.material)
    }
  })
}
export class HarbourView {
  constructor(canvas, context) {
    this.canvas = canvas
    const engine = (this.renderer = new R.Renderer({
      canvas,
      context,
      antialias: true,
      alpha: true,
    }))
    engine.shadowMap.enabled = true
    this.scene = new R.Scene()
    this.camera = new R.Orthographic(-12, 12, 8, -8, 1, 160)
    this.ray = new R.Raycaster()
    const hemi = (this.hemi = new R.Hemisphere(0xffeed9, 0xc0ddde, 1.65))
    const sun = (this.sun = new R.Sun(0xfff0ce, 2.13))
    sun.castShadow = true
    sun.position.set(-11, 18, 8)
    sun.shadow.mapSize.setScalar(canvas.clientWidth < 540 ? 1024 : 2048)
    Object.assign(sun.shadow.camera, {
      left: -16,
      right: 16,
      top: 15,
      bottom: -15,
      near: 0.1,
      far: 75,
    })
    sun.shadow.normalBias = 0.018
    sun.shadow.bias = -0.00015
    sun.shadow.radius = 2
    this.stage = new R.Group()
    this.assets = new MeshAssets()
    this.sky = new R.Group()
    this.material = new R.Standard({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.015,
      flatShading: true,
    })
    this.light = new R.Flat({ vertexColors: true })
    this.registry = geometrySet()
    this.outline = new R.LineSegments(
      R.edges(R.box()),
      new R.LinePaint({ color: 0xfff3a5, depthWrite: false }),
    )
    this.selectionBounds = new R.Box3()
    this.outline.material.depthTest = false
    this.outline.renderOrder = 10
    this.outline.visible = false
    this.grid = guideLines()
    this.grid.material.transparent = true
    this.grid.material.opacity = 0.32
    this.grid.material.depthTest = false
    this.grid.renderOrder = 4
    this.grid.visible = false
    this.shadow = new R.Mesh(
      R.circle(0.37, 20),
      new R.Flat({
        color: 0x142738,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    )
    this.shadow.rotation.x = -Math.PI * 0.5
    this.marker = new R.Group()
    const tips = this.registry.batch()
    tips.add('spike', 0, 0, 0, 0.36, 0.33, 0.36, '#fffae6', Math.PI)
    tips.finish(this.marker, this.light, false)
    this.scene.add(
      sun,
      sun.target,
      hemi,
      this.sky,
      this.stage,
      this.outline,
      this.grid,
      this.shadow,
      this.marker,
    )
    this.yaw = 0.31
    this.pitch = 0.515
    this.zoom = 1
    this.center = new R.Vec3(0, 0.65, 0)
    this.aim = this.center.clone()
    this.follow = false
    this.width = 0
    this.height = 0
    this.face = 1.13
    this.look = new R.Vec3()
    this.quality = Infinity
    this.display = new R.DisplayQuality({ gl: engine.getContext() })
  }
  clearBackdrop() {
    if (this.texture) {
      this.texture.dispose()
      this.texture.image.width = this.texture.image.height = 0
      this.texture = null
    }
    this.plate?.material.dispose()
    this.plate = null
    this.sea?.material.dispose()
    free(this.sky)
    this.sky.clear()
    this.sea = this.boats = null
    this.scene.background = null
    this.scene.fog = null
  }
  setup(level, nodes) {
    const palette = colours(level)
    const key = JSON.stringify([level.theme, palette])
    this.level = level
    if (this.paletteKey !== key) {
      this.clearBackdrop()
      const art = painting(palette)
      if (art) {
        const map = (this.texture = new R.Bitmap(art))
        map.colorSpace = 'srgb'
        map.minFilter = 'linear'
        map.generateMipmaps = false
        this.plate = backdrop(map)
        this.sky.add(this.plate)
      } else if (palette.backdrop !== 'transparent') this.scene.background = new R.RGB(palette.sky)
      this.renderer.setClearColor(0, 0)
      if (palette.backdrop === 'classic') {
        this.sea = water(palette)
        this.sky.add(this.sea)
        this.boats = harbour(this.sky, this.registry, this.material, level.theme)
        this.scene.fog = new R.Fog(palette.sky, 49, 82)
      }
      this.sun.color.set(palette.sun)
      this.hemi.color.set(palette.horizon)
      this.hemi.groundColor.set(palette.shade)
      this.paletteKey = key
    }
    this.assets.setup(level, nodes)
    const frames = bases(nodes, level.mode === '2d')
    const before = this.objects ?? []
    this.nodes = nodes
    const previous = new Map(before.map(obj => [obj.id, obj]))
    this.stage.clear()
    this.objects = nodes.map((n, i) => {
      const asset = this.assets.get(n.asset)
      const key = asset ? instanceKey(n) : [n.kind, n.color, n.width, n.height, n.depth].join('|')
      let obj = previous.get(n.id)
      if (!obj || obj.key !== key || obj.asset !== asset) {
        obj = asset
          ? { group: asset.instance(n), asset }
          : makeModel(n, i, this.registry, this.material, this.light)
        obj.id = n.id
        obj.key = key
      } else previous.delete(n.id)
      // Keep local artwork animation below the full world linear map.
      // Decomposing that map into Euler angles loses inherited shear.
      const m = frames.get(n.id)
      obj.root = obj.group
      obj.floor = null
      if (m) {
        obj.root = new R.Group()
        obj.root.matrixAutoUpdate = false
        setBasis(obj.root.matrix, m)
        obj.group.position.set(0, 0, 0)
        obj.root.add(obj.group)
        if (n.kind === 'floor') obj.floor = { ...envelope(n, m), inv: inverse(m) }
      }
      obj.root.userData.index = i
      this.stage.add(obj.root)
      return obj
    })
    for (const obj of previous.values()) if (!obj.asset) free(obj.group)
    this.outline.visible = false
    this.marker.visible = false
  }
  size(w, h, dpr) {
    const q = this.display
    this.width = w
    this.height = h
    if (q.resize(w, h, Math.min(this.quality, dpr))) this.renderer.setSize(q.width, q.height, false)
    this.renderer.shadowMap.enabled = q.shadows !== 'off'
    this.sun.shadow.mapSize.setScalar(q.shadows === 'full' ? 2048 : 1024)
  }
  recenter(point) {
    this.center.set(point?.x ?? 0, point?.y ?? 0.65, point?.z ?? 0)
    this.aim.copy(this.center)
  }
  render(vm, options) {
    const { editing, selection, grid, follow, time } = options
    const e = vm.exports,
      a = vm.arrays
    const tx = e.playerX.value,
      ty = e.playerY.value,
      tz = e.playerZ.value
    const t = time
    if (this.sea) {
      this.sea.material.uniforms.clock.value = t
      this.sea.position.y = -1.98
      this.boats.position.y = Math.sin(t * 1.3) * 0.06 + this.sea.position.y + 2.3
    }
    const mobile = this.width < 590
    if (!options.snapshot) {
      if (follow && !this.follow) this.aim.set(tx, ty + 0.75, tz)
      this.follow = follow
      if (follow) this.aim.lerp(this.look.set(tx, Math.max(-1, ty * 0.72 + 0.85), tz), 0.14)
      else this.aim.copy(this.center)
    }
    const cam = this.camera
    const { x, y, z } = this.aim
    const automatic = follow && !this.level.shot
    const width = automatic ? Math.min(mobile ? 11 : 16, this.level.camera) : this.level.camera
    const vertical =
      Math.max((width * 0.5 * this.height) / this.width, automatic ? 3.5 : 3.75) / this.zoom
    const horizontal = (vertical * this.width) / this.height
    cam.top = vertical
    cam.bottom = -vertical
    cam.left = -horizontal
    cam.right = horizontal
    const distance = Math.max(45, vertical * 1.75, horizontal * 1.75)
    cam.far = distance * 3 + 80
    cam.position.set(
      x + Math.sin(this.yaw) * Math.cos(this.pitch) * distance,
      y + Math.sin(this.pitch) * distance,
      z + Math.cos(this.yaw) * Math.cos(this.pitch) * distance,
    )
    cam.lookAt(this.aim)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    if (this.scene.fog) {
      this.scene.fog.near = distance + 1
      this.scene.fog.far = distance + 26
    }
    if (this.texture) {
      const { start, span } = crop(this.width, this.height, x, this.yaw)
      this.texture.repeat.set(span, 1)
      this.texture.offset.set(start, 0)
    }
    this.sun.position.set(x - 11, y + 18, z + 8)
    this.sun.target.position.copy(this.aim)
    const xs = a['item.x'],
      ys = a['item.y'],
      zs = a['item.z'],
      active = a['item.active'],
      enabled = a['item.enabled']
    this.marker.visible = false
    const actor = actorState(vm)
    let below = -Infinity,
      bankCount = 0
    for (let i = 0; i < this.objects.length; i++) {
      const part = this.objects[i],
        n = this.nodes[i]
      const obj = part.group
      if (part.root === obj) obj.position.set(xs[i], ys[i], zs[i])
      else part.root.matrix.setPosition(xs[i], ys[i], zs[i])
      part.root.visible = obj.visible = Boolean(enabled[i])
      if (!obj.visible) continue
      if (part.floor) {
        const { center, radii, inv } = part.floor
        if (this.sea && ys[i] + center[1] - radii[1] <= -1.9 && bankCount < 18) {
          const banks = this.sea.material.uniforms.banks.value
          const base = 4 * bankCount++
          banks[base] = xs[i] + center[0]
          banks[base + 1] = zs[i] + center[2]
          banks[base + 2] = radii[0] + 0.045
          banks[base + 3] = radii[2] + 0.05
        }
        const top = ys[i] + floorSurface(n, inv, tx - xs[i], tz - zs[i])
        if (top <= ty + 0.01) below = Math.max(below, top)
      } else if (this.sea && n.kind === 'floor' && ys[i] - n.height <= -1.9 && bankCount < 18) {
        const banks = this.sea.material.uniforms.banks.value
        const base = 4 * bankCount++
        banks[base] = xs[i]
        banks[base + 1] = zs[i]
        banks[base + 2] = n.width * 0.5 + 0.045
        banks[base + 3] = n.depth * 0.5 + 0.05
      }
      if (
        n.kind === 'floor' &&
        !part.floor &&
        ys[i] <= ty + 0.01 &&
        Math.abs(tx - xs[i]) <= n.width * 0.5 + 0.1 &&
        Math.abs(tz - zs[i]) <= n.depth * 0.5 + 0.1
      )
        below = Math.max(below, ys[i])
      if (obj.sampleClip) obj.rotation.y = obj.sampleClip(e.tick.value, actor)
      if (part.asset && n.kind === 'player') {
        obj.position.set(tx, ty, tz)
        this.marker.position.set(tx, ty + n.height * (n.scale ?? 1) + 0.52, tz)
        this.marker.visible = !editing && e.tick.value < 160
      } else if (part.body) {
        obj.position.set(tx, ty, tz)
        const v = Math.hypot(e.vx.value, e.vz.value)
        if (v > 0.12) this.face = Math.atan2(e.vx.value, e.vz.value)
        if (editing) this.face = 0.78
        obj.rotation.y = this.face
        const stride = e.grounded.value ? Math.sin(e.tick.value * 0.16) * Math.min(1, v / 4) : 0.25
        part.body.position.y = 0.054 * Math.abs(stride) - 0.025
        part.body.rotation.x = Math.min(v * 0.026, 0.24)
        part.body.rotation.z = Math.sin(t * 3) * 0.022
        part.feet[0].position.z = stride * 0.148
        part.feet[0].position.y = 0.11 + Math.max(0, stride) * 0.115
        part.feet[1].position.z = -stride * 0.148
        part.feet[1].position.y = 0.11 + Math.max(0, -stride) * 0.115
        part.scarf.rotation.x = -0.46 + Math.sin(t * 9) * 0.13 + Math.min(0.48, v * 0.1)
        this.marker.position.set(tx, ty + 1.93 + Math.sin(t * 3) * 0.07, tz)
        this.marker.visible = !editing && e.tick.value < 160
      } else if (part.light) {
        part.light.rotation.y = this.yaw + Math.sin(t * 2.35 + i) * 0.76
        part.light.position.y = n.height * 0.53 + 0.105 * Math.sin(t * 3 + i)
      } else if (part.flag) {
        part.flag.rotation.y = 0.27 + Math.sin(t * 4 + i) * 0.3
        part.flag.position.y = n.height * (e.home.value === i ? 0.91 : 0.71)
      } else if (part.portal) {
        part.portal.visible = e.lights.value === e.required.value
        part.portal.rotation.y = this.yaw
        part.portal.rotation.z = t * 0.75
      } else if (part.rotor) part.rotor.rotation.z = -t * 2.7
      if (n.kind === 'switch') obj.scale.y = active[i] ? 0.25 : 1
    }
    if (this.sea) this.sea.material.uniforms.count.value = bankCount
    this.shadow.visible = Number.isFinite(below)
    this.shadow.position.set(tx, below + 0.023, tz)
    this.shadow.material.opacity = Math.max(0.08, 0.33 - (ty - below) * 0.063)
    const selected = editing ? this.objects[selection] : null
    this.outline.visible = !!selected && this.nodes[selection].kind !== 'group'
    if (this.outline.visible) {
      selected.group.updateWorldMatrix(true, true)
      this.selectionBounds.setFromObject(selected.group).expandByScalar(0.09)
      this.selectionBounds.getCenter(this.outline.position)
      this.selectionBounds.getSize(this.outline.scale)
    }
    this.grid.visible = editing && !!grid
    if (this.grid.visible)
      this.grid.position.set(Math.round(x), selected ? ys[selection] + 0.02 : 0, Math.round(z))
    if (editing || options.snapshot) {
      if (this.display.last) this.display.pause()
      this.renderer.render(this.scene, this.camera)
    } else {
      this.display.begin(performance.now(), !document.hidden)
      try {
        this.renderer.render(this.scene, this.camera)
      } finally {
        this.display.end()
      }
    }
  }
  rayAt(x, y) {
    this.ray.setFromCamera(
      new R.Vec2((x * 2) / this.width - 1, 1 - (y * 2) / this.height),
      this.camera,
    )
    return this.ray
  }
  pick(x, y) {
    const hits = this.rayAt(x, y).intersectObject(this.stage, true)
    for (const hit of hits) {
      let obj = hit.object
      while (obj.parent !== this.stage && obj.parent) obj = obj.parent
      if (obj.visible && Number.isInteger(obj.userData.index) && visiblePixel(hit))
        return obj.userData.index
    }
    return -1
  }
  point(x, y, h = 0) {
    const result = this.rayAt(x, y).ray.intersectPlane(
      new R.Plane(new R.Vec3(0, 1, 0), -h),
      new R.Vec3(),
    )
    return result ? { x: result.x, y: h, z: result.z } : null
  }
  project(x, y, z) {
    const v = new R.Vec3(x, y, z).project(this.camera)
    return { x: (1 + v.x) * 0.5 * this.width, y: (1 - v.y) * 0.5 * this.height }
  }
  dispose() {
    this.clearBackdrop()
    for (const item of this.objects ?? []) if (item.asset) item.group.removeFromParent()
    this.assets.dispose()
    free(this.scene, true)
    this.registry.dispose()
    this.material.dispose()
    this.light.dispose()
    this.sun.shadow.dispose()
    this.display.dispose()
    this.renderer.dispose()
  }
}
