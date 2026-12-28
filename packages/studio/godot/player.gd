extends Control

# Simulation time is independent of rendering. Rewind reconstructs the
# state from the initial conditions and the retained input words.
const PanelStyle = preload("res://controls.gd")
var game := VeyraBinding.new()
var info: Dictionary
var frame := PackedFloat64Array()
var log_words := PackedFloat64Array()
var recorded := false
var playing := false
var stage := false
var hz := 60.0
var remaining := 0.0
var cursor := Vector2.ZERO
var contact := false
var latch := false
var buttons := 0
var edges := 0
var area := Rect2()
var visual
var banner := Label.new()
var message := Label.new()
var stats := Label.new()
var run := Button.new()
var restart := Button.new()
var watch := Button.new()
var step_one := Button.new()
var track := HSlider.new()
var counter := Label.new()
var input_bar := HBoxContainer.new()
var chapter := VBoxContainer.new()
var main_view := Control.new()
var action_keys: Array = []
var fixed := {
	"ArrowRight": KEY_RIGHT,
	"ArrowLeft": KEY_LEFT,
	"ArrowUp": KEY_UP,
	"ArrowDown": KEY_DOWN,
	"Space": KEY_SPACE,
	"Enter": KEY_ENTER,
	"ShiftLeft": KEY_SHIFT,
	"ShiftRight": KEY_SHIFT,
	"Escape": KEY_ESCAPE,
	"Backspace": KEY_BACKSPACE,
	"ControlLeft": KEY_CTRL,
	"ControlRight": KEY_CTRL,
	"AltLeft": KEY_ALT,
	"AltRight": KEY_ALT
}


func local(label: String) -> String:
	var values := label.split("|")
	if TranslationServer.get_locale().begins_with("ru") and values.size() > 1:
		return values[1]
	return values[0]


func action_key(s: String) -> int:
	if fixed.has(s):
		return fixed[s]
	if s.begins_with("Key") or s.begins_with("Digit"):
		return s.unicode_at(s.length() - 1)
	return OS.find_keycode_from_string(s)


func _ready() -> void:
	info = JSON.parse_string(FileAccess.get_file_as_string("res://game.vdata"))
	stage = info.get("renderer", "") == "stage"
	hz = info.hz
	var colors := Color("#071a25")
	RenderingServer.set_default_clear_color(colors)
	add_child(chapter)
	chapter.set_anchors_and_offsets_preset(
		Control.PRESET_FULL_RECT, Control.PRESET_MODE_MINSIZE, 22
	)
	chapter.add_theme_constant_override("separation", 10)
	var head := HBoxContainer.new()
	chapter.add_child(head)
	head.add_child(banner)
	banner.text = local(info.name)
	banner.add_theme_font_size_override("font_size", 30)
	head.add_spacer(false)
	head.add_child(stats)
	var about := Button.new()
	about.text = local("Licences|Лицензии")
	about.flat = true
	about.focus_mode = Control.FOCUS_NONE
	about.pressed.connect(
		func():
			freeze()
			PanelStyle.licenses(self)
	)
	head.add_child(about)
	stats.add_theme_font_size_override("font_size", 20)
	stats.add_theme_color_override("font_color", Color("#b0edce"))
	stats.clip_text = true
	stats.custom_minimum_size.x = 660
	stats.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	chapter.add_child(message)
	message.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	message.add_theme_font_size_override("font_size", 18)
	chapter.add_child(main_view)
	main_view.size_flags_vertical = Control.SIZE_EXPAND_FILL
	main_view.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	main_view.clip_contents = true
	main_view.mouse_filter = Control.MOUSE_FILTER_IGNORE
	main_view.resized.connect(layout)
	visual = load("res://stage.gd" if stage else "res://board.gd").new()
	main_view.add_child(visual)
	visual.start(info)
	chapter.add_child(input_bar)
	input_bar.alignment = BoxContainer.ALIGNMENT_CENTER
	var labels := [
		local("Left|Влево"),
		local("Right|Вправо"),
		local("Forward|Вперёд"),
		local("Back|Назад"),
		local("Jump|Прыжок")
	]
	for i in info.actions.size():
		var keys := PackedInt32Array()
		for key in info.actions[i].keys:
			var code := action_key(key)
			if code:
				keys.append(code)
		action_keys.append(keys)
		if stage and info.mode == "2d" and i in [2, 3]:
			continue
		if not stage and info.actions[i].touch == "none":
			continue
		var control := Button.new()
		control.text = labels[i] if stage else local(info.actions[i].label)
		PanelStyle.button(control)
		control.focus_mode = Control.FOCUS_NONE
		control.custom_minimum_size = Vector2(102, 44)
		control.button_down.connect(hold.bind(1 << i))
		control.button_up.connect(release_key.bind(1 << i))
		input_bar.add_child(control)
	input_bar.visible = input_bar.get_child_count() > 0
	var bottom := HBoxContainer.new()
	chapter.add_child(bottom)
	for b in [run, restart, watch, step_one]:
		b.custom_minimum_size = Vector2(120, 46)
		b.focus_mode = Control.FOCUS_NONE
		b.add_theme_font_size_override("font_size", 18)
		PanelStyle.button(b, b == run)
		bottom.add_child(b)
	restart.text = local("New run|Заново")
	watch.text = local("Replay|Повтор")
	watch.visible = game.recorded_ticks() > 0
	step_one.text = local("One tick|Один такт")
	run.pressed.connect(toggle)
	restart.pressed.connect(begin.bind(false))
	watch.pressed.connect(begin.bind(true))
	step_one.pressed.connect(single)
	bottom.add_theme_constant_override("separation", 10)
	bottom.add_child(track)
	bottom.add_child(counter)
	counter.custom_minimum_size.x = 160
	counter.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	track.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	track.custom_minimum_size.x = 180
	track.step = 1
	track.focus_mode = Control.FOCUS_NONE
	track.drag_started.connect(freeze)
	track.value_changed.connect(seek)
	begin(false)
	playing = false
	present()
	if "--verify" in OS.get_cmdline_user_args():
		call_deferred("verify_build")


func verify_build() -> void:
	var count: int = game.recorded_ticks()
	if count > 0:
		begin(true)
		seek(count)
	if frame.size() < 9 or int(frame[0]) != count or (count > 0 and game.verify_recording() != 0):
		get_tree().quit(1)
		return
	print("VERIFIED ", count, " ", int(frame[1]), " release=", OS.has_feature("release"))
	get_tree().quit(0)


func layout() -> void:
	if not is_instance_valid(visual):
		return
	var original := Vector2(info.width, info.height)
	var fit := minf(main_view.size.x / original.x, main_view.size.y / original.y)
	var extent := original * fit
	area = Rect2((main_view.size - extent) / 2, extent)
	visual.place(area, fit)


func begin(replay: bool) -> void:
	if game.restart() != 0:
		return
	remaining = 0
	log_words.clear()
	recorded = replay
	playing = true
	buttons = 0
	edges = 0
	contact = false
	latch = false
	present()


func freeze() -> void:
	playing = false
	remaining = 0
	present()


func toggle() -> void:
	if (
		game.outcome() != 0
		or int(frame[0]) >= 216000
		or (recorded and int(frame[0]) == game.recorded_ticks())
	):
		begin(false)
	else:
		playing = not playing
		remaining = 0
		present()


func take_over() -> void:
	if game.outcome() != 0:
		return
	if recorded:
		recorded = false
	playing = true


func single() -> void:
	freeze()
	advance()
	present()


func hold(bit: int) -> void:
	take_over()
	buttons |= bit
	edges |= bit


func release_key(bit: int) -> void:
	buttons &= ~bit


func _input(event: InputEvent) -> void:
	if frame.is_empty():
		return
	if event is InputEventKey and event.pressed and not event.echo:
		for i in action_keys.size():
			if event.physical_keycode in action_keys[i] or event.keycode in action_keys[i]:
				edges |= 1 << i
				take_over()
				return
		if event.keycode == KEY_P:
			toggle()
		if event.keycode == KEY_R:
			begin(false)
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		cursor = event.position - main_view.global_position
		if event.pressed and area.has_point(cursor):
			contact = true
			latch = true
			take_over()
		elif not event.pressed:
			contact = false
	if event is InputEventMouseMotion:
		cursor = event.position - main_view.global_position


func word() -> int:
	var flags := buttons | edges
	for i in action_keys.size():
		for key in action_keys[i]:
			if Input.is_physical_key_pressed(key):
				flags |= 1 << i
				break
	var inside := area.has_point(cursor)
	var pos := (cursor - area.position) / area.size.max(Vector2.ONE)
	var value: int = game.command(flags, inside, latch or contact, pos.x, pos.y)
	edges = 0
	latch = false
	return value


func advance() -> void:
	var tick := int(frame[0])
	if game.outcome() != 0 or tick >= 216000:
		playing = false
		return
	var action: int
	if recorded:
		if tick >= game.recorded_ticks():
			playing = false
			return
		action = game.recorded_command(tick)
	else:
		action = word()
		if log_words.size() > tick:
			log_words.resize(tick)
	if log_words.size() == tick:
		log_words.append(action)
	if game.step(action) != 0:
		playing = false
		return
	frame[0] = tick + 1
	if game.outcome() != 0 or (recorded and tick + 1 == game.recorded_ticks()):
		playing = false


func seek(value: float) -> void:
	playing = false
	var tick := clampi(int(value), 0, game.recorded_ticks() if recorded else log_words.size())
	if recorded:
		while log_words.size() < tick:
			log_words.append(game.recorded_command(log_words.size()))
	if game.restart() != 0:
		return
	var i := 0
	while i < tick:
		if game.advance(log_words.slice(i, mini(i + 8192, tick))) != 0:
			break
		i += 8192
	remaining = 0
	present()


func present() -> void:
	frame = game.frame()
	if frame.is_empty():
		message.text = local(
			"The simulation stopped. Start a new run.|Симуляция остановлена. Начните заново."
		)
		playing = false
		return
	visual.present(frame)
	var parts := PackedStringArray()
	for i in info.values.size():
		var field: Dictionary = info.values[i]
		if field.get("hidden", false):
			continue
		parts.append(
			(
				local(field.label)
				+ "  "
				+ String.num(frame[9 + i], int(field.digits))
				+ local(field.unit)
			)
		)
	stats.text = "      ".join(parts)
	var tick := int(frame[0])
	var max_tick: int = game.recorded_ticks() if recorded else log_words.size()
	if track.value > max_tick:
		track.set_value_no_signal(0)
	track.max_value = maxi(1, max_tick)
	track.editable = max_tick > 0
	track.set_value_no_signal(tick)
	counter.text = local("Tick %d|Такт %d") % tick
	step_one.disabled = frame[1] != 0 or (recorded and tick == max_tick)
	run.text = local("Pause|Пауза") if playing else local("Play|Играть")
	if recorded and tick == max_tick:
		message.text = (
			local("Replay matched|Повтор совпал")
			if game.verify_recording() == 0
			else local("Replay differs|Расхождение повтора")
		)
		run.text = local("Play again|Играть заново")
	elif frame[1] == 1:
		message.text = local(
			"Complete. Rewind to play again.|Готово. Перемотайте, чтобы сыграть снова."
		)
	elif frame[1] == 2:
		message.text = local(
			"Try another path. Rewind to an earlier tick.|Попробуйте другой путь. Вернитесь на предыдущий такт."
		)
	elif tick >= 216000:
		message.text = local(
			"Recording full. Rewind or start again.|Запись заполнена. Перемотайте или начните заново."
		)
	elif recorded:
		message.text = local(
			"Replay. Use a game control to take over.|Повтор. Нажмите игровую кнопку, чтобы продолжить самостоятельно."
		)
	else:
		message.text = local(info.goal) + "  " + local(info.instructions)


func _process(delta: float) -> void:
	if not playing or frame.is_empty():
		return
	remaining += minf(delta, 0.12) * hz
	var steps := mini(16, int(remaining))
	if steps < 1:
		return
	remaining -= steps
	for i in steps:
		advance()
		if not playing:
			break
	present()


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT and not frame.is_empty():
		contact = false
		buttons = 0
		edges = 0
		latch = false
		freeze()
