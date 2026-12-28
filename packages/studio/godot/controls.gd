extends RefCounted


static func face(fill: Color, edge: Color) -> StyleBoxFlat:
	var box := StyleBoxFlat.new()
	box.set_corner_radius_all(7)
	box.set_border_width_all(1)
	box.border_color = edge
	box.bg_color = fill
	box.content_margin_left = 14
	box.content_margin_right = 14
	return box


static func button(control: Button, primary := false) -> void:
	var normal := Color("#b7efd1") if primary else Color("#163442")
	var hover := Color("#d3ffe8") if primary else Color("#225166")
	var active := Color("#76cea8") if primary else Color("#376c7c")
	var border := normal if primary else Color("#345364")
	var ink := Color("#0b211f") if primary else Color("#e8f4f8")
	control.add_theme_stylebox_override("normal", face(normal, border))
	control.add_theme_stylebox_override("hover", face(hover, hover))
	control.add_theme_stylebox_override("pressed", face(active, active))
	control.add_theme_stylebox_override("disabled", face(Color("#132b36"), Color("#233f4b")))
	control.add_theme_color_override("font_disabled_color", Color("#94adba"))
	for state in ["font_color", "font_pressed_color", "font_hover_color", "font_focus_color"]:
		control.add_theme_color_override(state, ink)


static func licenses(host: Control) -> void:
	var dialog := AcceptDialog.new()
	dialog.title = "Licences"
	var viewer := TextEdit.new()
	viewer.editable = false
	viewer.wrap_mode = TextEdit.LINE_WRAPPING_BOUNDARY
	viewer.custom_minimum_size = Vector2(490, 300)
	var lines := PackedStringArray(
		[
			"Veyra",
			FileAccess.get_file_as_string("res://code-license.vdata"),
			"Godot Engine",
			Engine.get_license_text(),
			"Included components"
		]
	)
	for component in Engine.get_copyright_info():
		lines.append(component.name)
		for part in component.parts:
			lines.append("    " + part.license)
			for entry in part.copyright:
				lines.append("    " + entry)
	var texts := Engine.get_license_info()
	for item in texts:
		lines.append(item)
		lines.append(texts[item])
	viewer.text = "\n\n".join(lines)
	dialog.add_child(viewer)
	host.add_child(dialog)
	dialog.visibility_changed.connect(
		func():
			if not dialog.visible:
				dialog.queue_free()
	)
	dialog.popup_centered_ratio(0.82)
