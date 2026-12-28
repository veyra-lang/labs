extends Node2D

var info: Dictionary
var data := PackedFloat64Array()
var sprites := {}
var corners := {}
var font := ThemeDB.fallback_font


func start(description: Dictionary) -> void:
	info = description
	for a in info.assets:
		var image := Image.new()
		if image.load_png_from_buffer(Marshalls.base64_to_raw(a.png)) == OK:
			sprites[a.id] = ImageTexture.create_from_image(image)


func place(area: Rect2, factor: float) -> void:
	position = area.position
	scale = Vector2.ONE * factor


func present(snapshot: PackedFloat64Array) -> void:
	data = snapshot
	queue_redraw()


func paint(color: Color, amount: float) -> Color:
	color.a *= clampf(amount, 0, 1)
	return color


func phrase(text: String, value: float) -> String:
	var parts := text.split("|")
	var label := (
		parts[1]
		if TranslationServer.get_locale().begins_with("ru") and parts.size() > 1
		else parts[0]
	)
	return label.replace("{value}", str(int(round(value))))


func outline(style: Dictionary, size: Vector2, radius: float) -> PackedVector2Array:
	var points := PackedVector2Array()
	if style.kind == "polygon":
		var sides := int(style.get("sides", 6))
		for j in sides:
			points.append(Vector2.from_angle(j * TAU / sides) * size * 0.5)
	elif style.kind == "rect":
		var r := minf(radius, minf(size.x, size.y) * 0.5)
		for corner in 4:
			var angle := PI * (corner - 1) * 0.5
			var signs := Vector2.from_angle(angle + PI * 0.25).sign()
			var origin := signs * (size * 0.5 - Vector2.ONE * r)
			if r < 0.1:
				points.append(signs * size * 0.5)
			else:
				for q in 7:
					points.append(origin + Vector2.from_angle(angle + PI * q / 12) * r)
	else:
		var coords: Array = style.get("points", [1, 0, -0.14, -1, -1, 0, -0.14, 1])
		for j in range(0, coords.size() - 1, 2):
			points.append(Vector2(coords[j], coords[j + 1]) * size * 0.5)
	return points


func backdrop() -> void:
	var box := Rect2(0, 0, info.width, info.height)
	draw_rect(box, Color(info.background))
	if info.surface == "plain":
		return
	if info.surface == "water":
		for i in 23:
			var points := PackedVector2Array()
			var t := data[0] / data[4]
			for j in 122:
				var x: float = info.width * j / 121.0
				var y: float = (
					info.height * (i + 0.5) / 23
					+ sin(x * 0.032 + t + i * 3.1) * 3.2
					+ sin(x * 0.09 - t) * 0.65
				)
				points.append(Vector2(x, y))
			draw_polyline(points, Color(0.9, 1, 1, 0.12), 1.25, true)
	elif info.surface == "paper":
		for j in range(15, int(info.height), 12):
			draw_line(Vector2(0, j), Vector2(info.width, j), Color(0.18, 0.12, 0.07, 0.03), 1)
	else:
		for i in range(20, int(info.width), 28):
			for j in range(20, int(info.height), 28):
				draw_circle(Vector2(i, j), 0.75, Color(0.86, 1, 0.97, 0.16))


func shape(at: int) -> void:
	var style: Dictionary = info.graphics[int(data[at])]
	var color := Color.hex((int(data[at + 2]) << 8) | 255)
	color.a = data[at + 11]
	if color.a <= 0:
		return
	var centre := Vector2(data[at + 3], data[at + 4])
	var size := Vector2(data[at + 7], data[at + 8])
	var r := data[at + 9]
	var stroke := data[at + 13]
	var glow := data[at + 14]
	var shadow := data[at + 15]
	var border := paint(Color(style.get("stroke", "#000000")), color.a)
	var zero := Vector2.ZERO
	if style.kind == "line":
		var end := Vector2(data[at + 5], data[at + 6])
		if size.x <= 0:
			return
		if glow > 0:
			draw_line(centre, end, paint(color, 0.1), size.x + glow * 1.6, true)
			draw_line(centre, end, paint(color, 0.2), size.x + glow * 0.7, true)
		draw_line(centre, end, color, size.x, true)
		draw_circle(centre, size.x * 0.5, color)
		draw_circle(end, size.x * 0.5, color)
		return
	draw_set_transform(centre, data[at + 10])
	if glow > 0:
		var reach := maxf(r, minf(size.x, size.y) * 0.5)
		for j in 3:
			draw_circle(zero, reach + glow * (1.2 - 0.31 * j), paint(color, 0.07 + j * 0.03))
	if style.kind == "ring":
		if stroke > 0 and r > 0:
			draw_arc(zero, r, 0, TAU, 60, color, stroke, true)
	elif style.kind == "disc":
		if shadow > 0:
			draw_circle(Vector2(0, shadow * 0.48), r, Color(0.02, 0.04, 0.05, 0.32 * color.a))
		draw_circle(zero, r, color, true, -1, true)
		if style.finish in ["glass", "metal", "enamel"] and r > 4:
			draw_arc(zero, r * 0.9, 0.2, 2.65, 32, paint(color.darkened(0.55), 0.5), r * 0.18, true)
			draw_arc(
				zero, r * 0.79, 3.55, 5.06, 22, Color(1, 1, 0.96, 0.48 * color.a), r * 0.12, true
			)
		if stroke > 0 and style.has("stroke"):
			draw_arc(zero, r, 0, TAU, 60, border, stroke, true)
	elif style.kind == "text":
		var line := phrase(style.get("text", ""), data[at + 12])
		var height := clampi(roundi(size.y), 1, 180)
		draw_string(
			font,
			Vector2(-size.x * 0.5, height * 0.34),
			line,
			HORIZONTAL_ALIGNMENT_CENTER,
			size.x,
			height,
			color
		)
	elif style.kind == "sprite":
		if sprites.has(style.asset):
			draw_texture_rect(
				sprites[style.asset], Rect2(-size * 0.5, size), false, Color(1, 1, 1, color.a)
			)
	elif size.x > 0 and size.y > 0:
		var key := Vector3(size.x, size.y, r)
		var points: PackedVector2Array
		if style.kind == "rect" and corners.has(key):
			points = corners[key]
		else:
			points = outline(style, size, r)
			if style.kind == "rect" and corners.size() < 256:
				corners[key] = points
		if points.size() >= 3:
			if shadow > 0:
				draw_set_transform(centre + Vector2(0, shadow * 0.55), data[at + 10])
				draw_colored_polygon(points, Color(0, 0, 0, 0.3 * color.a))
				draw_set_transform(centre, data[at + 10])
			if style.kind != "path" or not Geometry2D.triangulate_polygon(points).is_empty():
				draw_colored_polygon(points, color)
			if stroke > 0 and style.has("stroke"):
				points.append(points[0])
				draw_polyline(points, border, stroke, true)
	draw_set_transform(zero, 0)


func effect(at: int) -> void:
	var style: Dictionary = info.events[int(data[at])]
	var p := clampf(data[at + 9] / style.duration, 0, 1)
	var origin := Vector2(data[at + 4], data[at + 5])
	var ink := paint(Color(style.color), 1 - p)
	if style.effect == "label":
		draw_string(
			font,
			origin - Vector2(68, 16 + 44 * p),
			phrase(style.get("text", ""), data[at + 8]),
			HORIZONTAL_ALIGNMENT_CENTER,
			136,
			18,
			ink
		)
	elif style.effect == "ring":
		draw_arc(origin, 7 + 42 * p, 0, TAU, 44, ink, (1 - p) * 4 + 0.5, true)
	elif style.effect == "pulse":
		draw_circle(origin, 12 + 22 * p, paint(ink, 0.38))
	else:
		var n := clampi(int(style.count), 1, 40)
		var drift := -Vector2(data[at + 6], data[at + 7]).limit_length(80)
		for i in n:
			var direction := Vector2.from_angle(i * TAU / n + fmod(data[at + 3] * 0.001, TAU))
			var dx := direction * (6 + fmod(13 * i, 32.0) * p)
			if style.effect == "trail":
				dx = drift * p * 0.4 + direction * 4
			var pos := origin + dx
			if style.effect == "spark":
				draw_line(pos, pos + direction * (1 - p) * 7, ink, 1.8, true)
			else:
				draw_circle(pos, 1 + 2.6 * (1 - p), ink)


func _draw() -> void:
	if data.size() < 9:
		return
	backdrop()
	var offset := 9 + int(data[5])
	for i in int(data[7]):
		shape(offset)
		offset += 16
	for i in int(data[8]):
		effect(offset)
		offset += 10
