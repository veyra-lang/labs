extends SceneTree


# The same commands travel one at a time and then in groups. Match
# everything returned to the renderer, including the final events.
func _init() -> void:
	var game := VeyraBinding.new()
	var batch := VeyraBinding.new()
	var orig: PackedFloat64Array = game.frame()
	if orig.size() < 9 or orig[0] != 0:
		fail("No initial frame")
		return
	var ticks: int = game.recorded_ticks()
	var commands := PackedFloat64Array()
	for i in ticks:
		var word: int = game.recorded_command(i)
		if game.step(word) != 0:
			fail("Simulation stopped at tick %d" % i)
			return
		commands.append(word)
		if commands.size() == 128 or i == ticks - 1:
			if batch.advance(commands) != 0 or batch.frame() != game.frame():
				fail("A grouped update changed frame %d" % i)
				return
			commands.clear()
	var frame: PackedFloat64Array = game.frame()
	if frame.size() < 9 or int(frame[0]) != ticks:
		fail("Missing tick")
		return
	if (
		frame.size()
		!= 9 + int(frame[5]) + 5 * int(frame[6]) + 16 * int(frame[7]) + 10 * int(frame[8])
	):
		fail("Frame length does not match the header")
		return
	if ticks > 0 and game.verify_recording() != 0:
		fail("End state differs from the original recording")
		return
	if game.restart() != 0 or game.frame() != orig or batch.frame() != frame:
		fail("An instance did not restart independently")
		return
	if game.advance(PackedFloat64Array([0.0, 2.5])) != 4 or game.frame() != orig:
		fail("A rejected input changed the simulation")
		return
	print(
		(
			JSON
			. stringify(
				{
					"ticks": ticks,
					"result": int(frame[1]),
					"nodes": int(frame[6]),
					"shapes": int(frame[7]),
					"events": int(frame[8]),
					"bytes": game.state_bytes(),
					"values": Array(frame.slice(9, 9 + int(frame[5]))),
				},
				"",
				true,
				true
			)
		)
	)
	quit(0)


func fail(message: String) -> void:
	push_error(message)
	quit(1)
