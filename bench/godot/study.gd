extends Node

const Reference = preload("res://work.gd")
const TESTS := ["boundary", "hits", "near", "peak", "heading", "route", "move", "transfer"]
const SEEDS := [23, 243, 4701, 77033]
const ROUNDS := 21
const DURATION_US := 7000
var work := Reference.new()
var fast := VeyraBatch.new()
var checked := VeyraChecked.new()
var raw_x := PackedFloat64Array()
var raw_y := PackedFloat64Array()
var returned := PackedFloat64Array()
var failure := ""
var sink := 0


func prepare(seed: int) -> void:
	var s := seed
	raw_x.resize(4096)
	raw_y.resize(4096)
	for i in 4096:
		s = (s * 48271) % 2147483647
		raw_x[i] = s & 255
		s = (s * 48271) % 2147483647
		raw_y[i] = s & 255
	work.x = PackedInt32Array(Array(raw_x))
	work.y = PackedInt32Array(Array(raw_y))
	if (
		not fast.write_x(raw_x)
		or not fast.write_y(raw_y)
		or not checked.write_x(raw_x)
		or not checked.write_y(raw_y)
	):
		failure = "Input rejected"


func boundary_script() -> int:
	var total := 0
	for i in 4096:
		total += work.cost(work.x[i], work.y[i])
	return total


func boundary_fast() -> int:
	var total := 0
	for i in 4096:
		total += fast.vy_cost(work.x[i], work.y[i])
	return total


func boundary_checked() -> int:
	var total := 0
	for i in 4096:
		total += checked.vy_cost(work.x[i], work.y[i])
	return total


func transfer_script() -> int:
	# Start and finish in the host's arrays. GDScript needs no extra
	# copies to access them. Veyra pays for both native transfers.
	var answer := 0
	returned = PackedFloat64Array()
	returned.resize(4096)
	for i in 4096:
		var x := int(raw_x[i])
		var y := int(raw_y[i])
		var point := (x + 3 * y) & 255
		returned[i] = point
		answer += point
	return answer


func transfer_fast() -> int:
	if not fast.write_x(raw_x) or not fast.write_y(raw_y):
		return -1
	var answer := fast.vy_move()
	returned = fast.read_values()
	return answer


func transfer_checked() -> int:
	if not checked.write_x(raw_x) or not checked.write_y(raw_y):
		return -1
	var answer := checked.vy_move()
	returned = checked.read_values()
	return answer


func runner(id: int, mode: int) -> Callable:
	match id:
		0:
			return [boundary_script, boundary_fast, boundary_checked][mode]
		1:
			return [work.hits, fast.vy_hits, checked.vy_hits][mode]
		2:
			return [work.near, fast.vy_near, checked.vy_near][mode]
		3:
			return [work.peak, fast.vy_peak, checked.vy_peak][mode]
		4:
			return [work.heading, fast.vy_heading, checked.vy_heading][mode]
		5:
			return [work.route, fast.vy_route, checked.vy_route][mode]
		6:
			return [work.move, fast.vy_move, checked.vy_move][mode]
		_:
			return [transfer_script, transfer_fast, transfer_checked][mode]


func measure(op: Callable, count: int, correct: int) -> int:
	var value := 0
	var start := Time.get_ticks_usec()
	for i in count:
		value = op.call()
	var duration := Time.get_ticks_usec() - start
	sink ^= value
	if value != correct or fast.status() != 0 or checked.status() != 0:
		failure = "Wrong result inside timing"
	return duration


func calibrate(op: Callable, expected: int) -> int:
	var n := 1
	var duration := measure(op, n, expected)
	while n < 131072 and duration < DURATION_US * 0.4:
		n *= 2
		duration = measure(op, n, expected)
	n = clampi(roundi(float(n * DURATION_US) / maxi(1, duration)), 1, 250000)
	measure(op, n, expected)
	return n


func check_all() -> Array:
	var answers: Array = []
	for seed_value in SEEDS:
		prepare(seed_value)
		var row: Array = []
		for i in TESTS.size():
			var answer: int = runner(i, 0).call()
			var output := returned if i == 7 else PackedFloat64Array(Array(work.values))
			row.append(answer)
			for k in [1, 2]:
				var value: int = runner(i, k).call()
				var state := fast.read_values() if k == 1 else checked.read_values()
				if (
					value != answer
					or state != output
					or (i == 7 and returned != output)
					or fast.status() != 0
					or checked.status() != 0
				):
					failure = "Mismatch in %s, input %d" % [TESTS[i], seed_value]
					return []
		answers.append(row)
	return answers


func _ready() -> void:
	var answers := check_all()
	if not failure.is_empty() or answers.size() != SEEDS.size():
		push_error(failure)
		get_tree().quit(1)
		return
	var last: Array = answers[-1]
	var rows: Array = []
	var calls: Array = []
	for i in TESTS.size():
		var group: Array = []
		var methods: Array = []
		for k in 3:
			var op := runner(i, k)
			methods.append(op)
			group.append({"batch": calibrate(op, last[i]), "us": []})
		rows.append({"id": TESTS[i], "samples": group})
		calls.append(methods)
	for r in ROUNDS:
		for j in TESTS.size():
			var i: int = (j * 5 + r * 3) % TESTS.size()
			for step in 3:
				var k: int = (step + i + r) % 3
				var sample: Dictionary = rows[i].samples[k]
				sample.us.append(measure(calls[i][k], sample.batch, last[i]))
	if not failure.is_empty() or answers.size() != SEEDS.size():
		push_error(failure)
		get_tree().quit(1)
		return
	var report: Dictionary = {
		"engine": Engine.get_version_info().string,
		"release": OS.has_feature("release"),
		"rounds": ROUNDS,
		"seeds": SEEDS,
		"duration": DURATION_US,
		"answers": answers,
		"rows": rows,
		"sink": sink
	}
	print("GODOT_BENCH ", JSON.stringify(report, "", true, true))
	get_tree().quit()
