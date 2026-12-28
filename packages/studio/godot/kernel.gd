extends Control

# Native values are separate from the chart. The series is copied only
# after an explicit call or a change of the selected channel.
const PanelStyle = preload("res://controls.gd")
var vm := VeyraBinding.new()
var functions: Array = []
var channels: Array = []
var data := PackedFloat64Array()
var selected := -1
var lo := 0.0
var hi := 1.0
var inputs := LineEdit.new()
var signature := Label.new()
var status_line := Label.new()
var calls := OptionButton.new()
var buffers := OptionButton.new()
var readout := Label.new()
var run := Button.new()
var reset := Button.new()
var chart := Rect2()
var font := ThemeDB.fallback_font


func _ready() -> void:
	var api: Dictionary = JSON.parse_string(FileAccess.get_file_as_string("res://interface.vdata"))
	for entry in api.methods:
		if entry.name.begins_with("vy_"):
			functions.append(entry)
			calls.add_item(entry.source + "()")
			if entry.name == "vy_main":
				calls.select(functions.size() - 1)
		elif entry.name.begins_with("read_"):
			channels.append(entry)
			buffers.add_item(entry.source)
			if api.has("first_view") and api.first_view == entry.source:
				buffers.select(channels.size() - 1)
	var layout := VBoxContainer.new()
	add_child(layout)
	layout.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 48)
	layout.add_theme_constant_override("separation", 13)
	var heading := Label.new()
	heading.text = "VeyraBinding"
	heading.add_theme_font_size_override("font_size", 48)
	layout.add_child(heading)
	layout.add_child(signature)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 12)
	layout.add_child(row)
	for field in [calls, inputs, run, reset]:
		row.add_child(field)
		field.custom_minimum_size = Vector2(130, 48)
		field.add_theme_font_size_override("font_size", 20)
	inputs.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	inputs.placeholder_text = "Arguments separated by spaces"
	PanelStyle.button(run, true)
	PanelStyle.button(reset)
	run.text = "Run"
	reset.text = "Reset"
	run.pressed.connect(compute)
	reset.pressed.connect(clear)
	inputs.text_submitted.connect(func(_value: String): compute())
	calls.item_selected.connect(choose)
	layout.add_child(status_line)
	status_line.add_theme_font_size_override("font_size", 26)
	var nav := HBoxContainer.new()
	layout.add_child(nav)
	nav.add_theme_constant_override("separation", 20)
	nav.add_child(buffers)
	nav.add_child(readout)
	nav.add_spacer(false)
	var about := Button.new()
	about.text = "Licences"
	about.pressed.connect(func(): PanelStyle.licenses(self))
	nav.add_child(about)
	buffers.custom_minimum_size = Vector2(240, 44)
	buffers.item_selected.connect(refresh)
	buffers.visible = not channels.is_empty()
	run.disabled = functions.is_empty()
	if not functions.is_empty():
		choose(calls.selected)
	else:
		status_line.text = "Declare a public function with pub fn and rebuild the extension."
	refresh(buffers.selected)
	if "--verify" in OS.get_cmdline_user_args():
		print(
			"VERIFIED ",
			functions.size(),
			" functions, ",
			channels.size(),
			" channels, release=",
			OS.has_feature("release")
		)
		get_tree().quit(0)


func choose(index: int) -> void:
	if index < 0:
		return
	var names := PackedStringArray()
	var defaults := PackedStringArray()
	var fn: Dictionary = functions[index]
	for p in fn.params:
		names.append(p.name + ": " + p.type)
		var v = p.get("default", 0)
		if p.type == "bool":
			defaults.append("true" if v else "false")
		else:
			defaults.append(str(int(v)) if p.type == "int" else str(v))
	signature.text = "vm." + fn.name + "(" + ", ".join(names) + ")  returns  " + fn.result
	inputs.text = " ".join(defaults)
	inputs.editable = names.size() > 0
	status_line.text = "Choose Run to call the native function."


func clear() -> void:
	vm.restart()
	status_line.text = "Restored the initial values."
	refresh(buffers.selected)


func compute() -> void:
	if calls.selected < 0:
		return
	var fn: Dictionary = functions[calls.selected]
	var parts := inputs.text.strip_edges().split(" ", false)
	if parts.size() != fn.params.size():
		status_line.text = "Expected %d arguments." % fn.params.size()
		return
	var values: Array = []
	for i in parts.size():
		var p: Dictionary = fn.params[i]
		var raw := parts[i]
		if p.type == "bool" and raw in ["true", "false"]:
			values.append(raw == "true")
		elif (
			p.type == "int"
			and raw.is_valid_int()
			and raw.length() <= 11
			and int(raw) >= -2147483648
			and int(raw) <= 2147483647
		):
			values.append(int(raw))
		elif p.type in ["real", "double"] and raw.is_valid_float() and is_finite(float(raw)):
			values.append(float(raw))
		else:
			status_line.text = "Use a %s value for %s." % [p.type, p.name]
			return
	var answer = vm.callv(fn.name, values)
	var status: int = vm.status()
	if status != 0:
		status_line.text = (
			"Error %d at line %d, column %d. Reset to start again."
			% [status, vm.error_line(), vm.error_column()]
		)
	else:
		status_line.text = (
			fn.source + " returned " + (str(answer) if fn.result != "void" else "without a value")
		)
	refresh(buffers.selected)


func refresh(index: int) -> void:
	if index < 0:
		return
	data = vm.call(channels[index].name)
	selected = 0 if data.size() else -1
	lo = INF
	hi = -INF
	for value in data:
		if is_finite(value):
			lo = minf(lo, value)
			hi = maxf(hi, value)
	if not is_finite(lo):
		lo = 0.0
		hi = 1.0
	if lo == hi:
		hi += 1
		lo -= 1
	update_cursor()


func update_cursor() -> void:
	if selected >= 0:
		readout.text = (
			"%s[%d] = %s    ·    %d values"
			% [buffers.text, selected, str(data[selected]), data.size()]
		)
	queue_redraw()


func _input(event: InputEvent) -> void:
	if data.is_empty():
		return
	if (
		event is InputEventMouseMotion
		or event is InputEventScreenTouch
		or event is InputEventScreenDrag
	):
		if chart.has_point(event.position):
			selected = clampi(
				roundi((event.position.x - chart.position.x) * (data.size() - 1) / chart.size.x),
				0,
				data.size() - 1
			)
			update_cursor()


func position_at(i: int) -> Vector2:
	var span := maxf(maxf(absf(lo), absf(hi)), 1.0)
	var top := hi / span
	var bottom := lo / span
	var y := (top - data[i] / span) / maxf(top - bottom, 1e-300)
	return (
		chart.position
		+ Vector2(chart.size.x * i / maxi(1, data.size() - 1), chart.size.y * clampf(y, 0, 1))
	)


func _draw() -> void:
	if data.is_empty() or size.y < 460:
		return
	chart = Rect2(150, 360, size.x - 220, size.y - 436)
	var guide := Color("#3d485c")
	for j in 5:
		var y := chart.position.y + chart.size.y * j / 4
		draw_line(Vector2(chart.position.x, y), Vector2(chart.end.x, y), guide, 1)
		var value := hi * (1.0 - j * 0.25) + lo * j * 0.25
		draw_string(font, Vector2(36, y + 5), str(value), HORIZONTAL_ALIGNMENT_RIGHT, 100, 15)
	var last := Vector2.ZERO
	var valid := false
	var stride := maxi(1, ceili(data.size() / maxf(1, chart.size.x * 3)))
	for i in range(0, data.size(), stride):
		if is_finite(data[i]):
			var point := position_at(i)
			if valid:
				draw_line(last, point, Color("#88debb"), 2.4, true)
			draw_circle(point, 1.15, Color("#88debb"), true, -1, true)
			last = point
			valid = true
		else:
			valid = false
	if selected >= 0 and is_finite(data[selected]):
		draw_circle(position_at(selected), 7, Color("#ff8943"))
	draw_string(font, Vector2(chart.position.x, chart.end.y + 32), "0")
	draw_string(
		font, chart.end + Vector2(-85, 32), str(data.size() - 1), HORIZONTAL_ALIGNMENT_RIGHT, 85, 16
	)
