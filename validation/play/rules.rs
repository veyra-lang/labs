// Single-instance, single-threaded ABI for a synchronous benchmark host.
// Layout is checked against the Engine manifest at every frame.
const DT: f32 = 1.0 / 60.0;

#[repr(C)]
struct Game {
    tick: i32,
    objects: i32,
    count: i32,
    night: u32,
    x: f32,
    y: f32,
    vx: f32,
    vy: f32,
    heading: f32,
    span: f32,
    blink: f32,
    pollen: i32,
    lives: i32,
    left: i32,
    outcome: i32,
    rest: i32,
    safe: i32,
    tag: [i32; 128],
    ox: [f32; 128],
    oy: [f32; 128],
    w: [f32; 128],
    h: [f32; 128],
    radius: [f32; 128],
    angle: [f32; 128],
    value: [f32; 128],
    when: [i32; 128],
    kind: [i32; 128],
    ex: [f32; 128],
    ey: [f32; 128],
    ev: [f32; 128],
    edx: [f32; 128],
    edy: [f32; 128],
    mx: [f32; 3],
    my: [f32; 3],
    turn: [f32; 3],
    bx: [f32; 3],
    by: [f32; 3],
    dx: [f32; 3],
    dy: [f32; 3],
    size: [f32; 3],
}
const _: () = assert!(std::mem::size_of::<Game>() == 1961 * 4);
const fn empty() -> Game {
    // All fields are integer or binary32 words.
    unsafe { std::mem::zeroed() }
}
static mut GAME: Game = empty();

fn square(x: f32) -> f32 {
    x * x
}
fn mix(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}
fn wave(t: i32, period: i32) -> f32 {
    ((t % period) as f32 / period as f32 * 4.0 - 2.0).abs() - 1.0
}

impl Game {
    fn draw(&mut self) -> f32 {
        self.night = self.night.wrapping_mul(747796405).wrapping_sub(1403630843);
        let s = self.night;
        let v = ((s >> ((s >> 28) + 4)) ^ s).wrapping_mul(277803737);
        (((v >> 22) ^ v) >> 8) as f32 * (1.0 / 16777216.0)
    }
    fn emit(&mut self, kind: i32, x: f32, y: f32) {
        let i = (self.count & 127) as usize;
        self.when[i] = self.tick;
        self.kind[i] = kind;
        self.ex[i] = x;
        self.ey[i] = y;
        self.ev[i] = 1.0;
        self.edx[i] = 0.0;
        self.edy[i] = 0.0;
        self.count += 1;
    }
    fn clear(&self, x: f32, y: f32) -> bool {
        for j in 0..self.objects as usize {
            if square(x - self.ox[j]) + square(y - self.oy[j]) < square(self.radius[j] + 26.0) {
                return false;
            }
        }
        true
    }
    fn far(&self, i: usize) -> bool {
        if square(self.mx[i] - self.x) + square(self.my[i] - self.y) < square(120.0) {
            return false;
        }
        for j in 0..3 {
            if i != j
                && square(self.mx[i] - self.mx[j]) + square(self.my[i] - self.my[j]) < square(90.0)
            {
                return false;
            }
        }
        true
    }
    fn plant(&mut self, i: usize) {
        for _ in 0..40 {
            self.mx[i] = mix(60.0, 900.0, self.draw());
            self.my[i] = mix(70.0, 490.0, self.draw());
            if self.clear(self.mx[i], self.my[i]) && self.far(i) {
                return;
            }
        }
    }
    fn start(&mut self) {
        self.night = 42;
        let world = [
            (220.0, 150.0, 46.0),
            (470.0, 275.0, 62.0),
            (735.0, 140.0, 50.0),
            (250.0, 400.0, 54.0),
            (720.0, 400.0, 44.0),
        ];
        self.objects = world.len() as i32;
        for (i, (x, y, r)) in world.into_iter().enumerate() {
            self.tag[i] = 1;
            self.ox[i] = x;
            self.oy[i] = y;
            self.w[i] = 1.0;
            self.h[i] = 1.0;
            self.radius[i] = r;
        }
        self.x = 480.0;
        self.y = 450.0;
        self.span = 48.0;
        self.blink = 1.0;
        self.lives = 3;
        self.left = 45;
        self.safe = 60;
        for i in 0..3 {
            self.plant(i)
        }
        for i in 0..3 {
            self.bx[i] = 160.0 + 320.0 * i as f32;
            self.by[i] = 90.0;
            self.size[i] = 64.0;
        }
    }
    fn fly(&mut self, c: i32) {
        let down = |k: i32| if c & k != 0 { 1.0_f32 } else { 0.0 };
        let (mut x, mut y) = (down(2) - down(1), down(8) - down(4));
        self.rest = (self.rest - 1).max(0);
        let burst = self.rest == 0 && (x != 0.0 || y != 0.0) && c & 16 != 0;
        if burst {
            self.rest = 60;
            self.safe = self.safe.max(20);
            self.emit(2, self.x, self.y);
        }
        let length = (x * x + y * y).sqrt();
        if length > 1.0 {
            x /= length;
            y /= length;
        }
        x *= 215.0;
        y *= 215.0;
        if burst {
            self.vx = x * 3.0;
            self.vy = y * 3.0;
        }
        let pull = if self.rest > 45 { 0.05 } else { 0.16 };
        self.vx = mix(self.vx, x, pull);
        self.vy = mix(self.vy, y, pull);
        self.x += self.vx * DT;
        self.y += self.vy * DT;
        for i in 0..self.objects as usize {
            let (ax, ay) = (self.x - self.ox[i], self.y - self.oy[i]);
            let limit = self.radius[i] + 12.0;
            let d = ax * ax + ay * ay;
            if d < limit * limit && d > 0.01 {
                let push = limit / d.sqrt();
                self.x = self.ox[i] + ax * push;
                self.y = self.oy[i] + ay * push;
            }
        }
        self.x = self.x.clamp(20.0, 940.0);
        self.y = self.y.clamp(20.0, 520.0);
        self.heading = mix(self.heading, self.vx / 215.0 * 0.5, 0.2);
        self.span = 40.0 + 14.0 * wave(self.tick, 10);
    }
    fn hunt(&mut self, i: usize) {
        let (mut x, mut y) = (self.x - self.bx[i], self.y - self.by[i]);
        let d = (x * x + y * y).sqrt().max(1.0);
        x /= d;
        y /= d;
        for j in 0..3 {
            let (ax, ay) = (self.bx[i] - self.bx[j], self.by[i] - self.by[j]);
            let a = ax * ax + ay * ay;
            if i != j && a < square(80.0) && a > 0.01 {
                x += ax / a * 30.0;
                y += ay / a * 30.0;
            }
        }
        let speed = 112.0 * (1.0 + 0.25 * i as f32);
        self.dx[i] = mix(self.dx[i], x * speed, 0.03);
        self.dy[i] = mix(self.dy[i], y * speed, 0.03);
        self.bx[i] += self.dx[i] * DT;
        self.by[i] += self.dy[i] * DT;
        self.size[i] = 56.0 + 12.0 * wave(self.tick + i as i32 * 5, 16);
        if self.safe == 0
            && square(self.bx[i] - self.x) + square(self.by[i] - self.y) < square(24.0)
        {
            self.lives -= 1;
            self.safe = 120;
            self.emit(1, self.x, self.y);
            if self.lives == 0 {
                self.outcome = 2;
            }
        }
    }
    fn step(&mut self, c: i32) {
        if self.outcome == 1 || self.outcome == 2 {
            return;
        }
        self.tick += 1;
        self.safe = (self.safe - 1).max(0);
        self.fly(c);
        for i in 0..3 {
            self.hunt(i)
        }
        for i in 0..3 {
            self.turn[i] += 0.6 * DT;
            if square(self.mx[i] - self.x) + square(self.my[i] - self.y) < square(30.0) {
                self.pollen += 1;
                self.emit(0, self.mx[i], self.my[i]);
                self.plant(i);
            }
        }
        self.blink = if self.safe > 0 && self.tick % 10 < 5 {
            0.45
        } else {
            1.0
        };
        self.left = 45 - self.tick / 60;
        if self.outcome == 0 && self.pollen >= 12 {
            self.outcome = 1;
        }
        if self.outcome == 0 && self.left <= 0 {
            self.outcome = 2;
        }
    }
}

#[no_mangle]
pub extern "C" fn observe() -> *const u8 {
    std::ptr::addr_of!(GAME).cast()
}
#[no_mangle]
pub extern "C" fn restart() {
    // The host serializes all calls and finishes each observation before the next mutation.
    let g = unsafe { &mut *std::ptr::addr_of_mut!(GAME) };
    *g = empty();
    g.start();
}
#[no_mangle]
pub extern "C" fn step(command: i32) {
    let g = unsafe { &mut *std::ptr::addr_of_mut!(GAME) };
    g.step(command);
}
