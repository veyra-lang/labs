"""Independent event tape and reference model. The reference keeps tuples,
so the expected values do not depend on compaction in any measured lane."""
from dataclasses import dataclass
from random import Random

LIMIT = 131075
WIDTH = 8
WORD = 4
MAX_BYTES = LIMIT * WIDTH * WORD
BOOT, CREATE, EMIT, TICK, CLEAR, RESET, COLLECT, DROP, FAIL_GROWTH = range(9)


@dataclass(frozen=True)
class Event:
    name: str
    op: int
    a: int = 0
    b: int = 0
    c: int = 0

    def wire(self, fixed):
        # The policy is selected once. Every subsequent command is identical.
        return f"{self.op} {int(fixed) if self.op == CREATE else self.a} {self.b} {self.c}\n".encode('ascii')


def main_tape():
    tape = [Event('runtime', BOOT), Event('empty', CREATE)]
    clock = 0
    next_id = 17

    def add(name, count, life):
        nonlocal next_id
        tape.append(Event(name, EMIT, count, next_id, life))
        next_id += count

    def tick(name):
        nonlocal clock
        clock += 1
        tape.append(Event(name, TICK, (clock * 7) % 17 - 8, 8 + clock % 3, clock))

    add('spawn_1024', 1024, 240)
    for i in range(1, 9):
        tick(f'steady_{i:02}')
    tape.append(Event('reject_partial', EMIT, LIMIT-1024+1, next_id, 4))
    tape.append(Event('reject_negative', EMIT, -1, next_id, 4))
    add('burst_64', 64, 2)
    add('burst_961', 961, 4)
    tick('mixed_1')
    tick('compact_middle')
    tick('mixed_3')
    tick('back_to_1024')
    add('burst_32768', 32768, 3)
    tick('wave_1')
    tick('wave_2')
    tick('wave_expired')
    add('reuse_8192', 8192, 1)
    tick('reuse_expired')
    add('full', LIMIT-1024, 3)
    tape.append(Event('reject_full', EMIT, 1, next_id, 4))
    tick('full_frame_1')
    tick('full_frame_2')
    tick('peak_expired')
    tape.append(Event('clear_retained', CLEAR))
    add('reuse_after_clear', 2049, 20)
    for i in range(1, 7):
        tick(f'recycled_{i:02}')
    tape.extend([Event('reset', RESET), Event('after_gc', COLLECT)])
    add('regrow_2049', 2049, 7)
    tick('regrown_frame')
    tape.extend([Event('last_reset', RESET), Event('drop', DROP)])
    return tape


def random_tape(seed=61529):
    rng = Random(seed)
    tape = [Event('runtime', BOOT), Event('empty', CREATE)]
    for i in range(140):
        name = f'probe_{i:03}'
        op = rng.choices([EMIT, TICK, CLEAR, RESET], weights=[40, 50, 5, 5])[0]
        if op == EMIT:
            tape.append(Event(name, op, rng.choice([-1, 0, 1, 19, 105, 511, LIMIT+1]),
                              500+i*800, rng.randint(0, 11)))
        elif op == TICK:
            tape.append(Event(name, op, rng.randint(-7, 7), rng.randint(1, 14), i+1))
        else:
            tape.append(Event(name, op))
    tape.append(Event('drop', DROP))
    return tape


def fresh(identity, life):
    return (identity, (197 * identity + 31) % 65536, (113 * identity + 8191) % 65536,
            (43 * identity) % 1024 - 512, (61 * identity) % 1024 - 512, life,
            (17 * identity + 97) % 4096, (131 * identity + 171) % 65536)


def moved(record, wind, gravity, clock):
    tag, x, y, vx, vy, life, energy, colour = record
    vx += wind + (tag + clock) % 4 - 1
    vy -= gravity
    x = (x + vx) % 65536
    y += vy
    if y < 0:
        y, vy = -y, (abs(vy)*3)//4
    elif y > 65535:
        y, vy = 131070-y, -((abs(vy)*3)//4)
    energy = (energy + x % 64 + y % 32) % 4096
    return (tag, x, y, vx, vy, life-1, energy, (colour+energy+clock) % 65536)


def checksum(rows):
    h = 16568
    for row in rows:
        for value in row:
            h = ((h * 33) ^ value) % (1 << 31)
    return h


def reference(tape):
    output = []
    rows = []
    capacity = 0
    for event in tape:
        op = event.op
        ok = 1
        if op == EMIT:
            next_count = len(rows)+event.a
            if event.a < 0 or next_count > LIMIT or event.c < 1:
                ok = 0
            else:
                if next_count > capacity:
                    capacity = min(LIMIT, max(1, 2*capacity, next_count))
                rows.extend(fresh(i, event.c) for i in range(event.b, event.b+event.a))
        elif op == TICK:
            rows = [moved(r, event.a, event.b, event.c) for r in rows if r[5] > 1]
        elif op in (CLEAR, RESET, DROP):
            rows = []
            if op != CLEAR:
                capacity = 0
        elif op == FAIL_GROWTH:
            ok = 0
        elif op not in (BOOT, CREATE, COLLECT):
            raise ValueError(event)
        output.append(dict(name=event.name, command=[event.op,event.a,event.b,event.c],
                           accepted=ok, live=len(rows), checksum=checksum(rows),
                           liveBytes=len(rows)*WIDTH*WORD, growBytes=capacity*WIDTH*WORD,
                           fixedBytes=0 if op in (BOOT,DROP) else MAX_BYTES))
    return output
