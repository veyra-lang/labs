extends SceneTree


# Optional one-time import. Store real ArrayMesh resources and editable
# mesh nodes under the pivots used by the game. Existing scenes are safe.
func _init() -> void:
	if FileAccess.file_exists("res://geometry.tscn"):
		push_error("geometry.tscn already exists. Move it before assembling another copy.")
		quit(1)
		return
	var game := VeyraBinding.new()
	var stage = load("res://stage.gd").new()
	stage.info = JSON.parse_string(FileAccess.get_file_as_string("res://game.vdata"))
	stage.side = stage.info.mode == "2d"
	var artwork: Node3D = stage.build_artwork()
	if artwork.get_child_count() != stage.info.geometry.parts.size():
		push_error("Incomplete set of mesh nodes")
		quit(1)
		return
	for part in artwork.get_children():
		stage.pivots.append(part)
	stage.pose(game.frame())
	var file := PackedScene.new()
	var error := file.pack(artwork)
	if error == OK:
		error = ResourceSaver.save(file, "res://geometry.tscn")
	print("Baked ", artwork.get_child_count(), " parts. Status ", error)
	artwork.free()
	stage.free()
	quit(0 if error == OK else 1)
