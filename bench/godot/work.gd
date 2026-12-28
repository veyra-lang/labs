extends RefCounted

var x: PackedInt32Array
var y: PackedInt32Array
var values: PackedInt32Array


func _init() -> void:
	values.resize(4096)


func cost(gain: int, armour: int) -> int:
	return maxi(0, gain - armour)


func hits() -> int:
	var total := 0
	for i in 4096:
		total += maxi(0, x[i] - y[i])
	return total


func near() -> int:
	var count := 0
	for i in 4096:
		var dx := x[i] - 128
		var dy := y[i] - 128
		count += int(dx * dx + dy * dy < 4900)
	return count


func peak() -> int:
	var recent := 0
	var best := 0
	for i in 4096:
		recent += x[i]
		if i >= 64:
			recent -= x[i - 64]
		best = maxi(best, recent)
	return best


func heading() -> int:
	var best := -2147483648
	var choice := -1
	for j in 64:
		var score := 0
		for i in 64:
			score += (x[i] - 128) * (y[64 * j + i] - 128)
		if score > best:
			best = score
			choice = j
	return choice


func route() -> int:
	for row in 64:
		for col in 64:
			var at := row * 64 + col
			var previous := 0
			if row > 0 and col > 0:
				previous = mini(values[at - 1], values[at - 64])
			elif row > 0:
				previous = values[at - 64]
			elif col > 0:
				previous = values[at - 1]
			values[at] = previous + x[at] + 1
	return values[4095]


func move() -> int:
	var total := 0
	for i in 4096:
		var point := (x[i] + y[i] * 3) & 255
		values[i] = point
		total += point
	return total
