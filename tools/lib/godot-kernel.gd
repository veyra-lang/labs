extends SceneTree


func _init() -> void:
	var vm := Traffic.new()
	var other = ClassDB.instantiate("Traffic")
	assert(vm.vy_main(120, 731) == 38)
	assert(vm.status() == 0)
	var counts: PackedFloat64Array = vm.read_recent()
	assert(counts.size() == 256 and counts[0] == 6 and counts[15] == 58)
	assert(other.call("vy_main", 150, 731) == 23)
	assert(other.call("status") == 0)
	assert(other.call("read_recent") == counts)
	other.restart()
	assert(other.read_recent()[0] == 0 and counts[0] == 6)
	assert(other.call("write_recent", counts))
	assert(other.read_recent() == counts)
	var wrong := counts.duplicate()
	wrong[254] = 0.5
	assert(not other.write_recent(wrong) and other.status() == 4)
	assert(other.read_recent() == counts)
	wrong[254] = NAN
	assert(not other.write_recent(wrong))
	assert(other.read_recent() == counts)
	assert(not other.write_recent(counts.slice(1)))
	assert(vm.vy_main(2147483648, 731) == 0 and vm.status() == 4)
	for i in 1024:
		var temp := Traffic.new()
		assert(temp.vy_main(120, 731) == 38)
		var v: PackedFloat64Array = temp.read_excess()
		assert(v.size() == 256 and temp.write_incoming(v))
		assert(v == temp.read_incoming())
		temp.restart()
	print("Kernel extension verified")
	quit()
