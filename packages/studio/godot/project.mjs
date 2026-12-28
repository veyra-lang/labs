import { readFileSync as read } from 'node:fs'

const template = (file, name) =>
  read(new URL(file, import.meta.url), 'utf8').replaceAll('VeyraBinding', name)
const config = `config_version=5

[application]

config/name="Veyra"
run/main_scene="res://main.tscn"
config/features=PackedStringArray("4.8", "GL Compatibility")
config/auto_accept_quit=true

[display]

window/size/viewport_width=1280
window/size/viewport_height=800
window/size/window_width_override=1088
window/size/window_height_override=680
window/stretch/mode="canvas_items"
window/stretch/aspect="expand"

[rendering]

renderer/rendering_method="gl_compatibility"
textures/vram_compression/import_etc2_astc=true
renderer/rendering_method.mobile="gl_compatibility"
environment/defaults/default_clear_color=Color(0.063,0.08,0.11,1)
`
function main(name) {
  return `[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://main.gd" id="1_host"]

[node name="${name}Player" type="Control"]
layout_mode = 3
anchors_preset = 15
anchor_right = 1.0
anchor_bottom = 1.0
grow_horizontal = 2
grow_vertical = 2
script = ExtResource("1_host")
`
}

export function projectFiles(name, meta, stage = false) {
  const files = {
    'project.godot': config,
    'controls.gd': template('controls.gd', name),
    'main.tscn': main(name),
    'main.gd': template(meta ? 'player.gd' : 'kernel.gd', name),
    'README.md': template('README.md', name),
  }
  if (meta) {
    files['verify.gd'] = template('verify.gd', name)
    files['game.vdata'] = JSON.stringify(meta) + '\n'
    if (stage) {
      files['stage.gd'] = template('stage.gd', name)
      files['sea.gdshader'] = template('sea.vshader', name)
      files['assemble.gd'] = template('assemble.gd', name)
    } else {
      files['board.gd'] = template('board.gd', name)
    }
  }
  return files
}
