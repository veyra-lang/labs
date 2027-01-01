// Native stage target. Keep the simulation interface independent of the
// renderer. Only the metal host loads scene.zlib or knows about textures.
import { audioBank } from '@veyra-lang/engine/audio'
import { zlibSync } from 'fflate'
import { compileC } from '@veyra-lang/veyra/native'
import {
  readScene,
  sceneMemory,
  sceneSources,
  ordered,
  expandInputs,
  stepRate,
} from '@veyra-lang/engine/scene'
import { base64, utf8, verification, symbols } from './bridge.mjs'

const observationNames = [
  'score',
  'lights',
  'required',
  'jumps',
  'falls',
  'playerX',
  'playerY',
  'playerZ',
  'vx',
  'vy',
  'vz',
  'grounded',
  'ride',
  'home',
  'shield',
  'closed',
]
const labels = {
  score: 'Score',
  lights: 'Lights',
  required: 'Goal',
  falls: 'Falls',
}

function packGeometry(art) {
  const { vertices, parts, textures, palette } = art
  if (!vertices.length || vertices.length % 120 || parts.length > 65536)
    throw Error('Invalid triangle list.')
  let bytes = vertices.length
  const images = textures.map(({ width, height, pixels, wrapS, wrapT }) => {
    if (width * height * 4 !== pixels.byteLength) throw Error('Invalid texture dimensions.')
    const offset = bytes
    bytes += pixels.byteLength
    return { width, height, offset, wrapS, wrapT }
  })
  if (bytes > 96 * 1024 * 1024)
    throw RangeError('Keep expanded mesh and texture data under 96 MiB.')
  const raw = new Uint8Array(bytes)
  raw.set(vertices)
  images.forEach((image, i) => raw.set(textures[i].pixels, image.offset))
  const data = zlibSync(raw, { level: 4 })
  return {
    data,
    details: {
      parts,
      images,
      palette,
      bytes,
      vertexCount: vertices.length / 40,
      compressed: data.length,
    },
  }
}

function metadata(level, nodes, values, details, bases, collect) {
  const { name, shot, mode, camera } = level
  const actions = [
    { keys: ['KeyA', 'ArrowLeft'] },
    { keys: ['KeyD', 'ArrowRight'] },
    { keys: ['KeyW', 'ArrowUp'] },
    { keys: ['KeyS', 'ArrowDown'] },
    { keys: ['Space', 'Enter'] },
  ]
  const instructions =
    mode === '2d'
      ? 'A and D move. Hold Space to jump higher.'
      : 'Move with WASD or arrows. Hold Space to jump higher.'
  const body = {
    renderer: 'stage',
    ...(level.sounds ? { audio: audioBank(level, base64) } : {}),
    name,
    shot,
    mode,
    camera,
    actions,
    values,
    geometry: details,
    instructions,
    goal: 'Collect the lights and enter the gate.',
    width: 1280,
    height: 720,
    hz: stepRate,
    nodes: nodes.map((n, i) => ({
      ...(bases?.[i] ? { basis: bases[i] } : {}),
      id: n.id,
      kind: n.kind,
      width: n.width,
      height: n.height,
      depth: n.depth,
      asset: !!n.asset,
    })),
  }
  if (collect) collect(body)
  return base64(utf8.encode(JSON.stringify(body)))
    .match(/.{1,120}/g)
    .map(s => '        "' + s + '"')
    .join('\n')
}

function verifier(tape, values) {
  if (!tape) return verification(null, values)
  const state = tape.state
  if (typeof state?.won !== 'boolean' || Object.keys(state).length !== values.length + 2)
    throw Error('A stage replay must include the complete final state.')
  for (const { id, type } of values) {
    const v = state[id]
    if (
      typeof v !== (type === 'bool' ? 'boolean' : 'number') ||
      (type === 'int' && !Number.isSafeInteger(v))
    )
      throw Error('Expected the recorded value of ' + id + '.')
  }
  return verification(state, values)
}

export function generateStage(input, options, bakeScene) {
  const tape = input.format === 'veyra.replay.1' ? input : null
  const level = readScene(tape ? tape.scene : input)
  const nodes = ordered(level)
  const commands = tape ? Array.from(expandInputs(tape.commands)) : []
  if (tape && (!commands.length || commands.length !== tape.state?.tick))
    throw Error('A stage replay needs one command per tick.')
  const source = sceneSources(level)
  const { code, header, manifest } = compileC(source, {
    library: true,
    budget: 300000,
    maxBytes: sceneMemory(level),
    optimize: options.size ? 'size' : true,
  })
  if (manifest.growth) throw Error('Use fixed storage for a replayable stage.')
  const s = symbols({ parameters: [] }, manifest)
  const values = observationNames.map(id => ({
    id,
    label: labels[id] ?? id,
    hidden: !labels[id],
    type: s.globals.get(id),
    digits: 0,
    unit: '',
  }))
  const status = verifier(tape, values)
  const art = bakeScene(level)
  const { data, details } = packGeometry(art)
  const meta = metadata(level, nodes, values, details, art.bases, options.collect)
  const tick = s.access('tick'),
    count = s.access('nodeCount'),
    won = s.access('won')
  const mail = s.access('messageCount')
  const position = k => s.access('item.' + k, 'i', s.fieldWidth('item'))
  const coords = ['x', 'y', 'z', 'enabled', 'active'].map(position).join(', ')
  const messages = ['kind', 'at', 'node'].map(k => s.access('messages.' + k, 'i', 32))
  const assign = values
    .map(
      ({ id, type }, i) =>
        '    g->values[' + i + '] = ' + (type === 'bool' ? '!!' : '') + s.access(id) + ';',
    )
    .join('\n')
  const safe = ['playerX', 'playerY', 'playerZ', 'vx', 'vy', 'vz', 'speed', 'gravity', 'jumpSpeed']
    .map(k => '    if (!(fabs((double)' + s.access(k) + ') <= 1e8)) return 32;')
    .join('\n')
  const inputWords = []
  for (let i = 0; i < commands.length; i += 25)
    inputWords.push('        ' + commands.slice(i, i + 25).join(', '))
  const core = `#include "board.h"
#include "game.h"
#include <limits.h>
#include <math.h>
#include <stdlib.h>

struct vg_game {
    vy_state *s;
    int32_t tick, result, fault;
    const void *refs[${s.indexes.size}];
    double values[${values.length}];
    vg_node nodes[${nodes.length}];
    vg_event events[32];
    vg_frame frame;
};

static int inspect(vg_game *g) {
    if (${tick} != g->tick || ${count} != ${nodes.length} || ${mail} < 0) return 31;
${safe}
${assign}
    g->result = ${won} ? VG_WON : VG_RUNNING;
    return 0;
}

void vg_free(vg_game *g) {
    if (!g) return;
    vy_free(g->s);
    free(g);
}

int vg_reset(vg_game *g) {
    if (!g || !g->s) return 4;
    vy_reset(g->s);
    g->tick = 0;
    g->fault = vy_call_start(g->s);
    if (!g->fault) g->fault = inspect(g);
    return g->fault;
}

vg_game *vg_create(void) {
    vg_game *g = calloc(1, sizeof(*g));
    if (!g) return NULL;
    g->s = vy_new();
    if (!g->s) { vg_free(g); return NULL; }
${s.init.join('\n').replaceAll('return 30;', '{ vg_free(g); return NULL; }')}
    if (vg_reset(g)) { vg_free(g); return NULL; }
    return g;
}

int vg_status(const vg_game *g) {
    return !g || g->fault ? -1 : g->result;
}

int vg_step(vg_game *g, int32_t command) {
    if (!g || !g->s || (uint32_t)command > 31) return 4;
    if (g->fault || g->result != VG_RUNNING) return g->fault;
    if (g->tick == INT32_MAX) return g->fault = 33;
    int status = vy_call_advance(g->s,command);
    if (!status) {
        ++g->tick;
        status = inspect(g);
    }
    return g->fault = status;
}

const vg_frame *vg_read(vg_game *g) {
    if (!g || g->fault) return NULL;
    vg_frame *f = &g->frame;
    f->tick = g->tick;
    f->result = g->result;
    f->width = 1280;
    f->height = 720;
    f->hz = ${stepRate};
    f->nodeCount = ${nodes.length};
    f->nodes = g->nodes;
    f->values = g->values;
    f->valueCount = ${values.length};
    f->eventCount = 0;
    f->events = g->events;
    for (int i = 0; i < f->nodeCount; ++i) {
        vg_node node = {${coords}};
        if (!(fabs(node.x) <= 1e8 && fabs(node.y) <= 1e8 && fabs(node.z) <= 1e8)) return NULL;
        g->nodes[i] = node;
    }
    int messages = ${mail};
    for (int j = messages > 32 ? messages - 32 : 0; j < messages; ++j) {
        int i = j & 31;
        int kind = ${messages[0]}, born = ${messages[1]}, object = ${messages[2]};
        double age = ((double)g->tick - (double)born) / f->hz;
        g->events[f->eventCount++] = (vg_event) {
            .kind = kind, .tick = born, .serial = j, .value = object, .age = age
        };
    }
    return f;
}

int32_t vg_command(uint32_t actions, int pointer, int down, double u, double v) {
    (void)u;
    (void)v;
    return (int32_t)((actions & 31) | (pointer && down ? 16 : 0));
}

uint32_t vg_recorded_count(void) { return ${commands.length}; }
int32_t vg_recorded_command(uint32_t tick) {
    static const uint8_t words[] = {
${inputWords.join(',\n') || '        0'}
    };
    return tick < vg_recorded_count() ? words[tick] : 0;
}

${status}

size_t vg_board_bytes(void) { return sizeof(vg_game); }
const char *vg_metadata(void) {
    return
${meta};
}
`
  return {
    'game.c': code + '\nsize_t vg_simulation_bytes(void) { return sizeof(vy_state); }\n',
    'game.h': header,
    'board.c': core,
    'scene.zlib': data,
  }
}
