import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import '../tools/lib/studio-source.mjs'
const { verification } = await import('../packages/studio/desktop/bridge.mjs')

// Use the public C header and a deliberately tiny frame. This tests status
// compatibility independently of simulation and rendering.
const probe = `
#include "board.h"
#include <assert.h>
#include <string.h>

static void check(const vg_frame *frame, int code, const char *name, double before, double now) {
    vg_difference detail = {"previous", 12, 21};
    assert(vg_verify(frame) == code);
    assert(vg_verify_detail(frame, NULL) == code);
    assert(vg_verify_detail(frame, &detail) == code);
    if (name)
        assert(detail.field && !strcmp(detail.field, name));
    else
        assert(!detail.field);
    assert(detail.expected == before && detail.actual == now);
}
int main(void) {
    double values[] = {7.25, 6789};
    vg_frame f = {.tick = 7, .result = VG_RUNNING, .valueCount = 2, .values = values};
#ifdef NO_RECORD
    check(&f, -1, NULL, 0, 0);
    check(NULL, -1, NULL, 0, 0);
#else
    check(NULL, 1, NULL, 0, 0);
    check(&f, 0, NULL, 0, 0);
    values[1] = 123;
    check(&f, 4, "remaining", 6789, 123);
    values[0] = 6.125;
    check(&f, 3, "energy", 7.25, 6.125);
    f.valueCount = 1;
    check(&f, 2, "valueCount", 2, 1);
    f.result = VG_WON;
    check(&f, 1, "won", 0, 1);
    f.result = VG_LOST;
    check(&f, 1, "lost", 0, 1);
    f.tick = 6;
    check(&f, 1, "tick", 7, 6);
#endif
    return 0;
}
`

test('Both verification functions preserve status codes and report only the first difference', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'veyra-difference-'))
  t.after(() => rmSync(cwd, { force: true, recursive: true }))
  copyFileSync('packages/studio/desktop/board.h', join(cwd, 'board.h'))
  const state = { tick: 7, won: false, lost: false, energy: 7.25, remaining: 6789 }
  const values = [{ id: 'energy' }, { id: 'remaining' }]
  const flags = ['-std=c11', '-O2', '-Wall', '-Wextra', '-Werror']
  for (const replay of [null, state]) {
    const source = '#include "board.h"\n' + verification(replay, values)
    writeFileSync(join(cwd, 'probe.c'), source + (replay ? '' : '\n#define NO_RECORD\n') + probe)
    const out = join(cwd, process.platform === 'win32' ? 'probe.exe' : 'probe')
    execFileSync('cc', [...flags, 'probe.c', '-o', out], { cwd })
    const result = spawnSync(out, [], { cwd, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    assert.equal(result.stdout, '')
    assert.equal(result.stderr, '')
  }
})
