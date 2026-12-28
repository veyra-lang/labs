extends Node2D

# The geometry can be saved as an editable Godot scene. Only pivots are
# driven by the simulation. Their MeshInstance3D children stay editable.
const GEOMETRY := "res://geometry.tscn"
var info: Dictionary
var world: Node3D
var camera: Camera3D
var render: SubViewport
var picture: TextureRect
var pivots: Array[Node3D] = []
var fixed := false
var centre := Vector3.ZERO
var yaw := 0.31
var pitch := 0.515
var side := false
var water: MeshInstance3D


func normal_color(array: Array) -> Color:
	return Color(array[0], array[1], array[2])


func surface(desc: Dictionary, textures: Array) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.vertex_color_use_as_albedo = true
	m.vertex_color_is_srgb = true
	m.metallic = desc.metal
	m.roughness = desc.rough
	if desc.unlit:
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	if desc.double:
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
	if desc.texture >= 0:
		m.albedo_texture = textures[int(desc.texture)]
		var cfg: Dictionary = info.geometry.images[int(desc.texture)]
		m.texture_repeat = cfg.wrapS != 33071 or cfg.wrapT != 33071
	if desc.cutoff > 0:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA_SCISSOR
		m.alpha_scissor_threshold = desc.cutoff
	elif desc.blend:
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	if desc.emissive.max() > 0:
		m.emission_enabled = true
		m.emission = normal_color(desc.emissive).linear_to_srgb()
	return m


func make_part(bytes: PackedByteArray, textures: Array, part: Dictionary) -> MeshInstance3D:
	var mesh := ArrayMesh.new()
	var vertices := PackedVector3Array()
	var normals := PackedVector3Array()
	var colors := PackedColorArray()
	var uv := PackedVector2Array()
	var count := int(part.count)
	vertices.resize(count)
	normals.resize(count)
	colors.resize(count)
	uv.resize(count)
	var at := 40 * int(part.first)
	for i in count:
		# Studio writes counterclockwise triangles. Godot uses clockwise fronts.
		var j := i + (1 if i % 3 == 1 else (-1 if i % 3 == 2 else 0))
		vertices[j] = Vector3(
			bytes.decode_float(at), bytes.decode_float(at + 4), bytes.decode_float(at + 8)
		)
		normals[j] = Vector3(
			bytes.decode_float(at + 12), bytes.decode_float(at + 16), bytes.decode_float(at + 20)
		)
		uv[j] = Vector2(bytes.decode_float(at + 24), bytes.decode_float(at + 28))
		colors[j] = Color8(bytes[at + 32], bytes[at + 33], bytes[at + 34], bytes[at + 35])
		at += 40
	var arrays: Array = []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = vertices
	arrays[Mesh.ARRAY_NORMAL] = normals
	arrays[Mesh.ARRAY_TEX_UV] = uv
	arrays[Mesh.ARRAY_COLOR] = colors
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	mesh.surface_set_material(0, surface(part, textures))
	var instance := MeshInstance3D.new()
	instance.mesh = mesh
	instance.name = "Artwork"
	return instance


func build_artwork() -> Node3D:
	var root := Node3D.new()
	root.name = "Artwork"
	var spec: Dictionary = info.geometry
	var packed := FileAccess.get_file_as_bytes("res://stage.vmesh")
	var bytes := packed.decompress(int(spec.bytes), FileAccess.COMPRESSION_DEFLATE)
	if bytes.size() != int(spec.bytes):
		push_error("Could not read the Studio mesh")
		return root
	var textures: Array = []
	for cfg in spec.images:
		var w := int(cfg.width)
		var h := int(cfg.height)
		var p := int(cfg.offset)
		var image := Image.create_from_data(
			w, h, false, Image.FORMAT_RGBA8, bytes.slice(p, p + 4 * w * h)
		)
		image.generate_mipmaps()
		textures.append(ImageTexture.create_from_image(image))
	for k in spec.parts.size():
		var part: Dictionary = spec.parts[k]
		var pivot := Node3D.new()
		pivot.name = "Part%04d" % k
		pivot.set_meta("object", part.node)
		pivot.set_meta("role", part.role)
		root.add_child(pivot)
		pivot.owner = root
		var piece := make_part(bytes, textures, part)
		piece.name = part.role.capitalize().replace(" ", "")
		pivot.add_child(piece)
		piece.owner = root
	return root


func start(description: Dictionary) -> void:
	info = description
	world = Node3D.new()
	camera = Camera3D.new()
	render = SubViewport.new()
	picture = TextureRect.new()
	side = info.mode == "2d"
	render.size = Vector2i(info.width, info.height)
	render.world_3d = World3D.new()
	render.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	render.msaa_3d = Viewport.MSAA_4X
	add_child(render)
	picture.texture = render.get_texture()
	picture.mouse_filter = Control.MOUSE_FILTER_IGNORE
	picture.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	add_child(picture)
	render.add_child(world)
	var model: Node3D
	if ResourceLoader.exists(GEOMETRY):
		model = load(GEOMETRY).instantiate()
	else:
		model = build_artwork()
	world.add_child(model)
	for i in info.geometry.parts.size():
		var part: Node3D = model.get_node_or_null("Part%04d" % i)
		pivots.append(part)
	var palette: Dictionary = info.geometry.palette
	var light := DirectionalLight3D.new()
	light.light_color = Color(palette.sun)
	light.light_energy = 0.94
	light.shadow_enabled = true
	light.directional_shadow_max_distance = maxf(54, info.camera * 2.4)
	light.shadow_normal_bias = 1.4
	light.shadow_bias = 0.125
	light.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	world.add_child(light)
	light.position = Vector3(-11, 18, 8)
	light.look_at(Vector3.ZERO, Vector3.UP)
	var environment := WorldEnvironment.new()
	var lighting := Environment.new()
	lighting.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var material := ProceduralSkyMaterial.new()
	material.sky_top_color = Color(palette.sky)
	material.sky_horizon_color = Color(palette.horizon)
	material.ground_horizon_color = Color(palette.horizon)
	material.ground_bottom_color = Color(palette.sky)
	material.sun_angle_max = 0.0
	sky.sky_material = material
	lighting.sky = sky
	lighting.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	lighting.ambient_light_color = Color(palette.horizon).lerp(Color.WHITE, 0.65)
	lighting.ambient_light_energy = 0.60
	environment.environment = lighting
	world.add_child(environment)
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.current = true
	camera.far = 440
	world.add_child(camera)
	if info.has("shot") and info.shot:
		var shot: Dictionary = info.shot
		fixed = shot.mode == "fixed"
		centre = Vector3(shot.x, shot.y, shot.z)
		pitch = deg_to_rad(shot.pitch)
		yaw = deg_to_rad(shot.yaw)
		camera.size = 2 * maxf(3.75, info.camera * 9.0 / 32.0) / shot.zoom
	else:
		camera.size = 2 * maxf(3.5, minf(19.5, info.camera) * 9.0 / 32.0)
	if side:
		pitch = 0
		yaw = 0
	if palette.backdrop == "classic" and not side:
		water = MeshInstance3D.new()
		var plane := PlaneMesh.new()
		plane.size = Vector2(256, 256)
		water.mesh = plane
		var shader: Shader = load("res://sea.gdshader")
		var shader_material := ShaderMaterial.new()
		shader_material.shader = shader
		shader_material.set_shader_parameter("tint", Color(palette.surface))
		shader_material.set_shader_parameter("crest", Color(palette.accent))
		water.material_override = shader_material
		water.position.y = -1.9
		world.add_child(water)


func place(area: Rect2, _factor: float) -> void:
	picture.position = area.position
	picture.size = area.size
	var pixels := get_viewport().get_visible_rect().size
	if pixels.x > 0:
		var density := get_window().size.x / pixels.x
		var w := clampi(roundi(area.size.x * density), 960, 2560)
		render.size = Vector2i(w, roundi(w * 9.0 / 16.0))


func pose(data: PackedFloat64Array) -> void:
	var t := data[0] / data[4]
	var player := Vector3(data[14], data[15], data[16])
	var velocity := Vector3(data[17], data[18], data[19])
	var speed := Vector2(velocity.x, velocity.z).length()
	var stride := sin(data[0] * 0.16) * minf(1, speed / 4.0) if data[20] != 0 else 0.25
	var face := Basis(Vector3.UP, atan2(velocity.x, velocity.z) if speed > 0.12 else 1.13)
	var body := face * Basis.from_euler(Vector3(minf(speed * 0.026, 0.24), 0, sin(t * 3) * 0.022))
	var chest := player + Vector3.UP * (0.054 * absf(stride) - 0.025)
	var first := 9 + int(data[5])
	for i in pivots.size():
		var part := pivots[i]
		if part == null:
			continue
		var desc: Dictionary = info.geometry.parts[i]
		var k := int(desc.node)
		var p := first + 5 * k
		var offset := Vector3(desc.origin[0], desc.origin[1], desc.origin[2])
		var axes := Basis.IDENTITY
		var anchor := Vector3.ZERO
		part.visible = not side if k < 0 else data[p + 3] != 0
		if k >= 0:
			anchor = (
				player
				if info.nodes[k].kind == "player"
				else Vector3(data[p], data[p + 1], data[p + 2])
			)
		match desc.role:
			"body":
				axes = body
				anchor = chest
			"leftFoot", "rightFoot":
				var step := stride if desc.role == "leftFoot" else -stride
				offset.y = 0.11 + maxf(0, step) * 0.115
				offset.z = step * 0.148
				anchor = chest
				axes = body
				offset = body * offset
			"scarf":
				anchor = chest
				axes = (
					body * Basis(Vector3.RIGHT, -0.46 + sin(t * 9) * 0.13 + minf(0.48, speed * 0.1))
				)
				offset = body * offset
			"light":
				axes = Basis(Vector3.UP, yaw + sin(t * 2.35 + k) * 0.76)
				offset.y = info.nodes[k].height * 0.53 + 0.105 * sin(t * 3 + k)
			"flag":
				axes = Basis(Vector3.UP, 0.27 + sin(t * 4 + k) * 0.3)
				offset.y = info.nodes[k].height * (0.91 if data[22] == k else 0.71)
			"portal":
				axes = Basis(Vector3.UP, yaw) * Basis(Vector3.BACK, t * 0.75)
				part.visible = part.visible and data[10] == data[11]
			"rotor":
				axes = Basis(Vector3.BACK, -t * 2.7)
			"boats":
				offset.y += 0.32 + 0.06 * sin(t * 1.3)
		if k >= 0 and info.nodes[k].kind == "switch" and data[p + 4] != 0:
			axes.y *= 0.25
		part.transform = Transform3D(axes, anchor + offset)


func present(data: PackedFloat64Array) -> void:
	var player := Vector3(data[14], data[15], data[16])
	var aim := centre if fixed else Vector3(player.x, maxf(-1, player.y * 0.72 + 0.85), player.z)
	var eye := Vector3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch))
	camera.position = aim + eye * maxf(28, camera.size * 1.65)
	camera.look_at(aim, Vector3.UP)
	if water:
		water.position = Vector3(aim.x, -1.9, aim.z)
		water.material_override.set_shader_parameter("tick_time", data[0] / data[4])
	pose(data)
