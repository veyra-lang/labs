extends SceneTree

var screen
var ok := true
var capture := false
var destination := ""


func _initialize() -> void:
	call_deferred("exercise")


func expect(value: bool, message: String) -> void:
	if not value:
		ok = false
		push_error(message)


func save_frame(label: String) -> void:
	if capture:
		await RenderingServer.frame_post_draw
		await RenderingServer.frame_post_draw
		var image := root.get_texture().get_image()
		expect(image.get_width() >= 640, "Missing render")
		expect(image.save_png(destination + label + ".png") == OK, "Could not save frame")


func exercise() -> void:
	var scene: PackedScene = load("res://main.tscn")
	screen = scene.instantiate()
	root.add_child(screen)
	screen.set_process(false)
	var args := OS.get_cmdline_user_args()
	if args.size():
		destination = args[0]
		capture = true
	await process_frame
	await process_frame
	var licence = load("res://controls.gd")
	licence.licenses(screen)
	await process_frame
	var dialog = screen.get_child(-1)
	expect(dialog is AcceptDialog, "Licence panel not available")
	if dialog is AcceptDialog:
		expect("MIT License" in dialog.get_child(0).text, "Licence text absent")
		dialog.hide()
	await process_frame
	if screen.get("frame") == null:
		screen.compute()
		await process_frame
		await save_frame("kernel")
		print("Kernel view ready")
		quit(0 if ok else 1)
		return
	var ticks: int = screen.game.recorded_ticks()
	var halfway: int = ticks >> 1
	expect(ticks > 0, "Expected a recording")
	expect(screen.frame[0] == 0, "The initial frame is not tick 0")
	expect(screen.area.size.x > 100 and screen.area.size.y > 100, "Missing content area")
	await save_frame("initial")
	screen.watch.pressed.emit()
	screen.freeze()
	screen.seek(halfway)
	await process_frame
	expect(screen.frame[0] == halfway, "Seek did not reach the midpoint")
	var mid: PackedFloat64Array = screen.frame.duplicate()
	await save_frame("half")
	screen.single()
	expect(screen.frame[0] == halfway + 1, "One tick advanced incorrectly")
	screen.seek(halfway)
	expect(screen.frame == mid, "Replay changed a frame")
	screen.hold(1)
	screen.single()
	screen.release_key(1)
	expect(not screen.recorded, "Taking over did not stop the replay")
	expect(screen.log_words.size() == halfway + 1, "The branch retained the old future")
	screen.begin(true)
	screen.seek(ticks)
	expect(screen.game.verify_recording() == 0, "Final values differ")
	expect(screen.frame[1] == 1, "Game did not finish")
	await save_frame("finish")
	if screen.stage:
		expect(
			(
				screen.visual.picture.global_position.distance_to(
					screen.main_view.global_position + screen.area.position
				)
				< 1.5
			),
			"3D viewport overlaps its controls"
		)
		expect(
			screen.visual.pivots.size() == screen.info.geometry.parts.size(), "Missing mesh pivot"
		)
		for pivot in screen.visual.pivots:
			expect(pivot != null and pivot.get_child_count() > 0, "Missing mesh")
	screen.restart.pressed.emit()
	expect(screen.frame[0] == 0 and screen.log_words.is_empty(), "Restart retained a command")
	print("Scene control checked ", ticks, " ticks, ", screen.info.name)
	quit(0 if ok else 1)
