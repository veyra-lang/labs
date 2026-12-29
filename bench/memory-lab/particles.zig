// Typed storage backed by libc realloc. No Zig standard-library I/O is
// linked into this sample. The same small C driver handles native framing.
extern fn realloc(p: ?*anyopaque, n: usize) ?*anyopaque;
extern fn free(p: ?*anyopaque) void;
const limit: usize = 1048600;
var data: ?[*]i32 = null;
var used: usize = 0;
var capacity: usize = 0;
var active: bool = false;
var fixed: bool = false;
var fresh: i32 = 0;
var resizes: i32 = 0;
var drops: i32 = 0;
var requested: i32 = 0;

fn room(n: usize) bool {
    if (n <= capacity) return true;
    const count: usize = @min(limit, @max(n, @max(8, capacity * 2)));
    const alloc = realloc(if (data) |p| @ptrCast(p) else null, count * 4) orelse return false;
    if (capacity == 0) {
        fresh += 1;
    } else {
        resizes += 1;
    }
    requested += @intCast(count * 4);
    const p: [*]i32 = @ptrCast(@alignCast(alloc));
    @memset(p[capacity..count], 0);
    data = p;
    capacity = count;
    return true;
}
fn emit(amount: i32, first: i32, life: i32) i32 {
    if (amount < 0 or life < 1) return 0;
    const n: usize = @intCast(amount);
    if (n > (limit - used) / 8 or !room(used + n * 8)) return 0;
    if (n == 0) return 1;
    const p = data.?;
    for (0..n) |i| {
        const id = first + @as(i32, @intCast(i));
        p[used] = id;
        p[used + 1] = (id * 197 + 31) & 65535;
        p[used + 2] = (id * 113 + 8191) & 65535;
        p[used + 3] = ((id * 43) & 1023) - 512;
        p[used + 4] = ((id * 61) & 1023) - 512;
        p[used + 5] = life;
        p[used + 6] = (id * 17 + 97) & 4095;
        p[used + 7] = (id * 131 + 171) & 65535;
        used += 8;
    }
    return 1;
}
fn advance(wind: i32, gravity: i32, tick: i32) void {
    if (used == 0) return;
    const p = data.?;
    var j: usize = 0;
    var k: usize = 0;
    while (k < used) : (k += 8) {
        const ttl = p[k + 5] - 1;
        if (ttl <= 0) continue;
        const id = p[k];
        const vx = p[k + 3] + wind + ((id + tick) & 3) - 1;
        var vy = p[k + 4] - gravity;
        const x = (p[k + 1] + vx) & 65535;
        var y = p[k + 2] + vy;
        if (y < 0) {
            y = -y;
            vy = @divTrunc(-vy * 3, 4);
        }
        if (y > 65535) {
            y = 131070 - y;
            vy = -@divTrunc(vy * 3, 4);
        }
        const energy = (p[k + 6] + (x & 63) + (y & 31)) & 4095;
        const colour = (p[k + 7] + energy + tick) & 65535;
        p[j] = id;
        p[j + 1] = x;
        p[j + 2] = y;
        p[j + 3] = vx;
        p[j + 4] = vy;
        p[j + 5] = ttl;
        p[j + 6] = energy;
        p[j + 7] = colour;
        j += 8;
    }
    used = j;
}

export fn pool_op(op: i32, a: i32, b: i32, c: i32) i32 {
    fresh = 0;
    resizes = 0;
    drops = 0;
    requested = 0;
    switch (op) {
        0, 6 => {},
        1 => {
            active = true;
            fixed = a == 1;
            if (fixed and !room(limit)) return -1;
        },
        2 => return emit(a, b, c),
        3 => advance(a, b, c),
        4 => used = 0,
        5, 7 => {
            used = 0;
            if (fixed and op == 5) {
                @memset(data.?[0..capacity], 0);
            } else if (data) |p| {
                free(@ptrCast(p));
                drops += 1;
                capacity = 0;
                data = null;
            }
            if (op == 7) active = false;
        },
        else => return -1,
    }
    return 1;
}
export fn pool_live() i32 {
    return @intCast(used / 8);
}
export fn pool_capacity() i32 {
    return @intCast(capacity);
}
export fn pool_fingerprint() i32 {
    var h: u32 = 16568;
    if (data) |p| {
        for (p[0..used]) |item| h = ((h *% 33) ^ @as(u32, @bitCast(item))) & 2147483647;
    }
    return @intCast(h);
}
export fn pool_alloc() i32 {
    return fresh;
}
export fn pool_resize() i32 {
    return resizes;
}
export fn pool_free() i32 {
    return drops;
}
export fn pool_requested() i32 {
    return requested;
}
export fn pool_metadata() i32 {
    return if (active) @sizeOf(?[*]i32) + 2 * @sizeOf(usize) else 0;
}
export fn pool_block() ?*anyopaque {
    return if (data) |p| @ptrCast(p) else null;
}
