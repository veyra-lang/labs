// Public, versioned C interface shared by the independent hosts. Only this
// build step needs a JS runtime. A finished game contains C and local art.
import { artwork } from './desktop.mjs'
import { ownFile, license, put, pretty, sha } from './common.mjs'

const stageActions = [
  ['left', 'Left'],
  ['right', 'Right'],
  ['up', 'Up'],
  ['down', 'Down'],
  ['jump', 'Jump'],
]
function profileFor(input, code, art) {
  const m = code.meta
  const actions = m.actions.map((action, index) => {
    const [id, label] = input.stage ? stageActions[index] : [action.id, action.label.split('|')[0]]
    const touch = input.stage
      ? m.mode === '2d' && (index === 2 || index === 3)
        ? 'none'
        : index === 4
          ? 'button'
          : id
      : action.touch
    return { index, id, label, touch, keys: action.keys }
  })
  return {
    format: 'veyra.game-abi.1',
    projectSHA256: input.hash,
    name: input.name,
    goal: m.goal.split('|')[0],
    width: m.width,
    height: m.height,
    hz: m.hz,
    mode: input.stage ? 'stage-' + m.mode : 'board',
    recordedTicks: input.recordedTicks,
    actions,
    portrait: input.project.portrait === 'rotate' ? 'rotate' : 'fit',
    artwork: { file: 'art.bin', bytes: art.byteLength, sha256: sha(art) },
    observations: m.values.map((item, index) => ({
      index,
      id: item.id,
      label: item.label,
      unit: item.unit,
      digits: item.digits,
      hidden: !!item.hidden,
    })),
  }
}

export function portFiles(input, code) {
  const { source, blob } = artwork(input, code)
  const art = blob.length ? blob : Buffer.from([0])
  const profile = profileFor(input, code, art)
  const hashBytes = Array.from(Buffer.from(input.hash, 'hex'))
  if (hashBytes.length !== 32 || profile.actions.length > 10)
    throw Error('Unsupported game fingerprint or action set.')
  let check = 2166136261
  for (const byte of art) check = Math.imul(check ^ byte, 16777619) >>> 0
  const config = [
    '#define VGP_ACTION_COUNT ' + profile.actions.length,
    '#define VGP_HASH_BYTES {' + hashBytes.join(',') + '}',
    '#define VGP_PROJECT_HEX "' + input.hash + '"',
    '#define VGP_ART_BYTES ' + art.byteLength + 'u',
    '#define VGP_ART_CHECK ' + check + 'u',
    '',
  ].join('\n')
  const files = { ...code.sources, 'art.h': source, 'port_config.h': config }
  for (const name of [
    'veyra_port.c',
    'veyra_port.h',
    'display.h',
    'board-render.h',
    'scene-render.h',
  ])
    files[name] = ownFile(name)
  return { files, profile, resources: { 'art.bin': art, 'profile.json': pretty(profile) } }
}

export function emitFiles(dir, files) {
  for (const [name, data] of Object.entries(files)) put(dir, name, data)
}

const makefile = `CC ?= cc
BASE = -std=c11 -O2 -ffp-contract=off -fno-math-errno
CORE = game.c board.c veyra_port.c
HEADERS = board.h game.h veyra_port.h port_config.h art.h display.h board-render.h scene-render.h
.PHONY: all test
all: demo

demo: $(CORE) $(HEADERS) demo.c
\t$(CC) $(BASE) $(CORE) demo.c -lm -o $@

verify: $(CORE) $(HEADERS) verify.c
\t$(CC) $(BASE) $(CORE) verify.c -lm -o $@

test: demo verify
\t./demo
\t./verify
`

const cmake = `cmake_minimum_required(VERSION 3.20)
project(VeyraGameABI LANGUAGES C)
option(VEYRA_SHARED "Build a shared game library" ON)
set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
if(VEYRA_SHARED)
  add_library(veyra_game SHARED veyra_port.c board.c game.c)
  target_compile_definitions(veyra_game PUBLIC VGP_SHARED PRIVATE VGP_BUILD)
  set_target_properties(veyra_game PROPERTIES C_VISIBILITY_PRESET hidden)
else()
  add_library(veyra_game STATIC veyra_port.c board.c game.c)
endif()
target_include_directories(veyra_game PUBLIC .)
if(MSVC)
  target_compile_options(veyra_game PRIVATE /fp:strict)
else()
  target_compile_options(veyra_game PRIVATE -fno-math-errno -ffp-contract=off)
  target_link_libraries(veyra_game PUBLIC m)
endif()
add_executable(veyra_demo demo.c)
add_executable(veyra_verify verify.c)
target_link_libraries(veyra_demo PRIVATE veyra_game)
target_link_libraries(veyra_verify PRIVATE veyra_game)
configure_file(art.bin art.bin COPYONLY)
configure_file(profile.json profile.json COPYONLY)
enable_testing()
add_test(NAME open_and_play COMMAND veyra_demo)
add_test(NAME independent_instances COMMAND veyra_verify)
`

const guide = `# Use the Game ABI

Run \`make test\` with a C11 compiler from this directory. The demo reads the bundled artwork and renders the initial state. The verifier checks limits, command input, replay, saving and restoration. For a shared library, use a separate CMake build directory.

\`\`\`sh
cmake -S . -B build
cmake --build build --config Release
ctest --test-dir build -C Release --output-on-failure
\`\`\`

Include \`veyra_port.h\` from C or C++. The handle owns its scene and copies \`art.bin\` during creation. Check \`vgp_abi()\` against \`VGP_ABI\`, then initialize the options with \`vgp_defaults\`. The draw size fits the selected box without stretching. The display host places that rectangle within its view, excluding letterboxing from pointer coordinates.

1. Ask \`vgp_measure\` for the expected bytes and dimensions. \`layout.total\` is the storage requested for the live handle, including art, scene, queue, input history, pixels and depth buffers. \`restore_peak\` includes the second simulation used to validate a save before replacement. Stack, temporary host copies and allocator overhead are outside this figure.
2. Use \`vgp_open\` and inspect the return status before using the handle. Each handle is independent. Run calls for a given handle on one thread at a time.
3. Map platform controls using \`profile.json\`. Send one stable contact ID per finger to \`vgp_contact\`. A contact selects either a button index or the game surface with \`VGP_POINTER\`. Multiple buttons and one surface pointer can be held at the same time. A quick tap survives until the next fixed tick. Send \`VGP_CANCEL\` on cancellation. Keyboard and gamepad masks go to \`vgp_buttons\`.
4. Pass elapsed nanoseconds to \`vgp_advance\` on display refresh. Time above 100 ms per callback is dropped. Use \`vgp_step\` with one recorded command per tick for exact replay. Call \`vgp_pause(game, 1)\` on suspension and resume explicitly. Pausing clears pending input and fractional time.
5. Read \`vgp_pixels\` to borrow tightly packed opaque ARGB words. Use \`vgp_copy\` for RGBA or BGRA bytes, explicit row stride and a checked destination. \`vgp_read\` exposes the same tick, result, values, events, shapes and scene nodes. Copy anything needed beyond the next mutating call. Static text is UTF-8.
6. Save a bounded command stream with \`vgp_save_size\` and \`vgp_save\`. At most 36,000 ticks are retained. The API reports when the log is full and the simulation can keep running. A different project, a damaged file or insufficient memory leaves the current game untouched. A restored game starts paused. File checks detect accidental damage. Verify the trusted distribution manifest before loading game code or assets.
7. Call \`vgp_close\` once for each successful open.

The portable native renderer shares the Windows and Linux colour, lighting, mesh, sprite and event code. The returned pixels cover the game itself. Draw status and accessible platform controls in the host. A native render does not replicate the browser's CSS or shaders.
`

export function writeABI(dir, bundle) {
  emitFiles(dir, bundle.files)
  emitFiles(dir, bundle.resources)
  put(dir, 'demo.c', ownFile('abi-demo.c'))
  put(dir, 'verify.c', ownFile('abi-verify.c'))
  put(dir, 'Makefile', makefile)
  put(dir, 'CMakeLists.txt', cmake)
  put(dir, 'README.md', guide)
  put(dir, 'LICENSE', license())
  return { type: 'abi', entry: 'veyra_port.h', version: 1, profile: 'abi/profile.json' }
}
