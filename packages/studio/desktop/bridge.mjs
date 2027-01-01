// Compile a validated board to the C11 ABI. Numeric expressions are
// constructed only from checked indexes, types and finite constants. All
// labels, sprite data and descriptions travel as base64 JSON, never C text.
import { compileC } from '@veyra-lang/veyra/native'
import { audioBank } from '@veyra-lang/engine/audio'
import { assetBytes, assetLimits } from '@veyra-lang/engine/assets'
import { gameSources, readGame, expandCommands, gameLimits } from '@veyra-lang/engine/play'
export const utf8 = new TextEncoder()
export function base64(bytes) {
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64()
  // Keep the chunk length divisible by three so only the last chunk ends in padding.
  const chunks = []
  for (let i = 0; i < bytes.length; i += 12288)
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 12288))))
  return chunks.join('')
}

export const constant = n => {
  if (!Number.isFinite(n)) throw Error('Expected a finite drawing constant.')
  return Object.is(n, -0) ? '(-0.0)' : '(' + (/[e.]/.test(String(n)) ? String(n) : n + '.0') + ')'
}
const quote = name =>
  '"' + Array.from(utf8.encode(name), n => '\\x' + n.toString(16).padStart(2, '0')).join('') + '"'

// Keep the original result codes and order in one generated implementation
// for boards and stages. Field IDs come from checked declarations. Never emit
// a user-facing label, script fragment or unrelated observation in a report.
export function verification(state, values) {
  const checks = []
  function compare(code, id, actual, expected) {
    const ref = constant(Number(expected))
    checks.push(
      '    if (' + actual + ' != ' + ref + ') {',
      '        if (detail) *detail = (vg_difference){' +
        quote(id) +
        ', ' +
        ref +
        ', ' +
        actual +
        '};',
      '        return ' + code + ';',
      '    }',
    )
  }
  if (state) {
    checks.push('    if (!frame) return 1;')
    compare(1, 'tick', 'frame->tick', state.tick)
    compare(1, 'won', '(frame->result == VG_WON)', state.won)
    compare(1, 'lost', '(frame->result == VG_LOST)', state.lost ?? false)
    // Unknown host result codes must still fail even when both flags are off.
    if (!state.won && !state.lost) compare(1, 'result', 'frame->result', 0)
    compare(2, 'valueCount', 'frame->valueCount', values.length)
    values.forEach(({ id }, i) => compare(3 + i, id, 'frame->values[' + i + ']', state[id]))
    checks.push('    return 0;')
  } else checks.push('    (void)frame;', '    return -1;')
  return `int vg_verify_detail(const vg_frame *frame, vg_difference *detail) {
    if (detail) *detail = (vg_difference){0};
${checks.join('\n')}
}
int vg_verify(const vg_frame *frame) {
    return vg_verify_detail(frame, NULL);
}`
}

const rgb = hex => '0x' + hex.slice(1) + 'u'
export function symbols(p, m) {
  const globals = new Map(m.globals.map(g => [g.name, g.ty]))
  const parameters = new Map(
    p.parameters.map(v => [v.id, v.type === 'real' ? Math.fround(v.value) : v.value]),
  )
  const buffers = new Map(m.arrays.filter(a => a.kind === 'buffer').map(a => [a.name, a]))
  const init = [],
    indexes = new Map()
  function pointer(name, buffer) {
    if (indexes.has(name)) return indexes.get(name)
    const key = 'g->refs[' + indexes.size + ']'
    indexes.set(name, key)
    init.push(
      '    ' +
        key +
        ' = ' +
        (buffer
          ? 'vy_buffer(g->s, ' + quote(name) + ', NULL)'
          : 'vy_global(g->s, ' + quote(name) + ')') +
        ';',
      '    if (!' + key + ') return 30;',
    )
    return key
  }
  function access(name, index, expected) {
    const value = globals.get(name)
    const span = buffers.get(name)
    if (!value && !span) throw Error('Unknown field ' + name + '.')
    if (!value && (index == null || expected !== span.size))
      throw Error('Unexpected width for ' + name + '.')
    const kind = value ?? (span.bytes === span.size ? 'byte' : span.ty)
    const type = {
      int: 'int32_t',
      real: 'float',
      double: 'double',
      bool: 'int32_t',
      byte: 'uint8_t',
    }[kind]
    if (!type) throw Error('No native representation for ' + name + '.')
    return '((const ' + type + ' *)' + pointer(name, !value) + ')[' + (value ? '0' : index) + ']'
  }
  function binding(value, width) {
    if (typeof value === 'number') return constant(value)
    const { read, scale = 1, offset = 0 } = typeof value === 'string' ? { read: value } : value
    if (parameters.has(read)) return constant(parameters.get(read) * scale + offset)
    const ref = access(read, 'i', width)
    return '((double)' + ref + ' * ' + constant(scale) + ' + ' + constant(offset) + ')'
  }
  function fieldWidth(field) {
    if (!field) return
    for (const [name, a] of buffers)
      if (name === field || name.startsWith(field + '.')) return a.size
    throw Error('Unknown field ' + field + '.')
  }
  return { access, binding, fieldWidth, globals, init, indexes }
}

function layers(p, s) {
  let limit = 0,
    sprites = 0
  const lines = []
  for (const [layer, g] of p.graphics.entries()) {
    const width = s.fieldWidth(g.field)
    const count = Math.min(
      g.field === 'playObject' ? p.objects.length : (width ?? 1),
      g.limit ?? Infinity,
    )
    const get = (key, defaultValue) =>
      g[key] === undefined ? defaultValue : s.binding(g[key], width)
    const clamped = (key, by, defaultValue) =>
      'vg_limit(' + get(key, defaultValue) + ', ' + by + '.0)'
    limit += count
    if (limit > gameLimits.items) throw Error('Too many shapes in the project.')
    if (g.asset && (sprites += count) > 1024) throw Error('Use up to 1,024 sprite instances.')
    const rounded = !['rect', 'line', 'text'].includes(g.kind)
    const size = rounded ? '(2 * q->radius)' : '20'
    lines.push('    for (int i = 0; i < ' + count + '; i++) {')
    if (g.active !== undefined)
      lines.push(
        '        const double on = ' + get('active') + ';',
        '        if (!isfinite(on)) return NULL;',
        '        if (on == 0) continue;',
      )
    if (g.when)
      lines.push(
        '        const double key = ' + s.binding(g.when.read, width) + ';',
        '        if (!isfinite(key)) return NULL;',
        '        if (key != ' + constant(g.when.equals) + ') continue;',
      )
    lines.push(
      '        vg_shape *q = g->shapes + f->shapeCount++;',
      '        q->layer = ' + layer + ';',
      '        q->row = ' + (g.field ? 'i' : '-1') + ';',
      '        q->color = ' + rgb(g.color) + ';',
      '        q->x = ' + get('x', '0') + '; q->y = ' + get('y', '0') + ';',
      '        q->x2 = ' + get('x2', '0') + '; q->y2 = ' + get('y2', '0') + ';',
      '        q->radius = ' + clamped('radius', 100000, rounded ? '10' : '0') + ';',
      '        q->width = ' + clamped('width', 100000, g.kind === 'line' ? '2' : size) + ';',
      '        q->height = ' + clamped('height', 100000, size) + ';',
      '        q->alpha = ' + clamped('alpha', 1, '1') + ';',
      '        q->angle = ' + get('angle', '0') + ';',
      '        q->value = ' + get('value', '0') + ';',
      '        q->glow = ' + clamped('glow', 96, '0') + ';',
      '        q->shadow = ' + clamped('shadow', 32, '0') + ';',
      '        q->strokeWidth = ' +
        clamped('strokeWidth', 100000, g.kind === 'ring' ? '3' : g.stroke ? '1' : '0') +
        ';',
      '        if (!vg_finite(q)) return NULL;',
    )
    if (g.palette?.length || g.tint !== undefined) {
      lines.push(
        '        const double tint = trunc(' + get('tint', '0') + ');',
        '        if (!isfinite(tint)) return NULL;',
      )
      if (g.palette?.length)
        lines.push(
          '        static const uint32_t palette[] = {' + g.palette.map(rgb).join(', ') + '};',
          '        if (tint >= 0.0 && tint < ' +
            g.palette.length +
            ') q->color = palette[(int)tint];',
        )
    }
    lines.push('    }')
  }
  return { code: lines.join('\n'), limit: Math.max(limit, 1) }
}

function metadata(p, record, collect) {
  const {
    name,
    goal,
    instructions,
    background,
    surface,
    values,
    actions,
    width,
    height,
    hz,
    graphics,
    events,
  } = p
  const assets = p.assets.map(a => ({
    id: a.id,
    png: base64(assetBytes(a)),
  }))
  const meta = {
    ...(p.sounds ? { audio: audioBank(p, base64) } : {}),
    name,
    goal,
    instructions,
    width,
    height,
    hz,
    background,
    surface,
    values,
    actions,
    graphics,
    events,
    assets,
  }
  if (record) {
    if (
      !Number.isSafeInteger(record.tick) ||
      typeof record.won !== 'boolean' ||
      typeof record.lost !== 'boolean'
    )
      throw Error('A recording needs final observations.')
    meta.expected = { tick: record.tick, won: record.won, lost: record.lost }
    for (const v of values) {
      if (!Number.isFinite(record[v.id])) throw Error('Missing observation ' + v.id + '.')
      meta.expected[v.id] = record[v.id]
    }
  }
  if (collect) collect(meta)
  return base64(utf8.encode(JSON.stringify(meta)))
    .match(/.{1,120}/g)
    .map(s => '        "' + s + '"')
    .join('\n')
}
export function generateBoard(input, options = {}) {
  if (typeof input === 'string' && utf8.encode(input).length > 7 * 1048576)
    throw RangeError('Choose a game or recording under 7 MiB.')
  const offer = typeof input === 'string' ? JSON.parse(input) : input
  const tape = offer?.format === 'veyra.game-replay.1' ? offer : null
  const p = readGame(tape ? tape.project : offer)
  if (utf8.encode(JSON.stringify(p)).length > assetLimits.sceneBytes)
    throw RangeError('Choose a game under 6 MiB.')
  const commands = tape ? Array.from(expandCommands(tape.commands)) : []
  if (tape && (!commands.length || commands.length !== tape.state?.tick))
    throw Error('Invalid recording length.')
  const { code, header, manifest } = compileC(gameSources(p), {
    library: true,
    maxBytes: gameLimits.bytes,
    budget: gameLimits.budget,
    optimize: options.size ? 'size' : true,
  })
  if (manifest.growth) throw Error('Choose a fixed layout for a native game.')
  const s = symbols(p, manifest)
  const data = layers(p, s)
  const tick = s.access('playTick'),
    n = s.access('playCount'),
    objects = s.access('playObjects')
  const outcome = p.outcome
  if (outcome && !['int', 'bool'].includes(s.globals.get(outcome.read)))
    throw Error('Game results need an int or bool.')
  const result = outcome ? s.access(outcome.read) : '0'
  const metrics = p.values
    .map((v, i) => '    g->values[' + i + '] = ' + s.access(v.read) + ';')
    .join('\n')
  const at = key => s.access('playMessage.' + key, 'row', 128)
  const records = ['tick', 'kind', 'x', 'y', 'value', 'dx', 'dy'].map(at)
  const durations = p.events.map(e => constant(e.duration))
  const inputWords = commands.length
    ? commands
        .map(
          (n, i) =>
            (i % 10 === 0 ? '\n        ' : '') + (n === -2147483648 ? 'INT32_MIN' : String(n)),
        )
        .join(', ')
        .replaceAll(', \n', ',\n')
    : '0'
  const meta = metadata(p, tape?.state, options.collect)
  if (
    tape &&
    ((tape.state.won && tape.state.lost) || Object.keys(tape.state).length !== p.values.length + 3)
  )
    throw Error('A recording must contain exactly the final observations in this project.')
  const core = `#include "board.h"
#include "game.h"
#include <limits.h>
#include <math.h>
#include <stdlib.h>

struct vg_game {
    vy_state *s;
    int fault;
    int32_t tick, result;
    const void *refs[${s.indexes.size}];
    double values[${Math.max(p.values.length, 1)}];
    vg_shape shapes[${data.limit}];
    vg_event events[128];
    vg_frame frame;
};

static double vg_limit(double v, double max) {
    return !isfinite(v) ? NAN : v <= 0 ? 0 : v > max ? max : v;
}

static int vg_finite(const vg_shape *e) {
    return fabs(e->x) <= 1e8 && fabs(e->y) <= 1e8 && fabs(e->x2) <= 1e8 &&
           fabs(e->y2) <= 1e8 && isfinite(e->angle) && isfinite(e->width) &&
           isfinite(e->height) && isfinite(e->alpha) && isfinite(e->radius) &&
           isfinite(e->value) && isfinite(e->glow) && isfinite(e->shadow) &&
           isfinite(e->strokeWidth);
}

static int vg_check(vg_game *g) {
    if (${tick} != g->tick || ${objects} != ${p.objects.length} || ${n} < 0) return 31;
${metrics}
    for (int i = 0; i < ${p.values.length}; ++i) if (!isfinite(g->values[i])) return 32;
    const int count = ${n};
    for (int serial = count - 1; serial >= 0 && serial >= count - 128; --serial) {
        const int row = serial & 127;
        if (${records[0]} != g->tick) break;
        if (${records[1]} < 0 || ${records[1]} >= ${durations.length}) return 34;
        if (${records
          .slice(2)
          .map(key => '!isfinite((double)' + key + ')')
          .join(' || ')}) return 35;
    }
    g->result = ${outcome ? '(' + result + ' == ' + outcome.win + ' ? VG_WON : ' + result + ' == ' + outcome.lose + ' ? VG_LOST : VG_RUNNING)' : 'VG_RUNNING'};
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
    g->fault = vy_call_playReset(g->s);
    if (!g->fault) g->fault = vg_check(g);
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
    if (!g || !g->s) return 4;
    if (g->fault || g->result != VG_RUNNING) return g->fault;
    if (g->tick == INT32_MAX) return g->fault = 33;
    int status = vy_call_playStep(g->s, command);
    if (!status) {
        ++g->tick;
        status = vg_check(g);
    }
    g->fault = status;
    return status;
}

const vg_frame *vg_read(vg_game *g) {
    if (!g || g->fault) return NULL;
    vg_frame *f = &g->frame;
    f->tick = g->tick;
    f->result = g->result;
    f->width = ${p.width};
    f->height = ${p.height};
    f->hz = ${p.hz};
    f->shapes = g->shapes;
    f->shapeCount = 0;
    f->events = g->events;
    f->eventCount = 0;
    f->values = g->values;
    f->valueCount = ${p.values.length};
${data.code}
    static const double durations[] = {${durations.join(', ') || '0'}};
    int count = ${n};
    for (int serial = count > 128 ? count - 128 : 0; serial < count; ++serial) {
        int row = serial & 127;
        int born = ${records[0]};
        int kind = ${records[1]};
        if (kind < 0 || kind >= ${durations.length}) return NULL;
        double age = ((double)g->tick - (double)born) / f->hz;
        if (age < 0 || age >= durations[kind]) continue;
        vg_event *e = &g->events[f->eventCount++];
        *e = (vg_event) {
            .kind = kind, .tick = born, .serial = serial,
            .seed = (uint32_t)(serial+1)*16807u + (uint32_t)born*31u,
            .x = ${records[2]}, .y = ${records[3]}, .value = ${records[4]},
            .dx = ${records[5]}, .dy = ${records[6]}, .age = age
        };
        if (!isfinite(e->x) || !isfinite(e->y) || !isfinite(e->dx) ||
            !isfinite(e->dy) || !isfinite(e->value)) return NULL;
    }
    return f;
}

int32_t vg_command(uint32_t actions, int pointer, int down, double u, double v) {
    uint32_t word = actions & 1023u;
    if (pointer && isfinite(u) && isfinite(v)) {
        uint32_t x = (uint32_t)(vg_limit(u, 1) * 1023 + 0.5);
        uint32_t y = (uint32_t)(vg_limit(v, 1) * 1023 + 0.5);
        word |= 1024u | (down ? 2048u : 0u) | x << 12 | y << 22;
    }
    return (int32_t)word;
}

uint32_t vg_recorded_count(void) { return ${commands.length}; }
int32_t vg_recorded_command(uint32_t tick) {
    static const int32_t words[] = {${inputWords}};
    return tick < vg_recorded_count() ? words[tick] : 0;
}
${verification(tape?.state, p.values)}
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
  }
}
