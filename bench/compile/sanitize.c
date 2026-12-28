/* Feed the generated native compiler valid and damaged sources repeatedly.
   The final successful call checks recovery in the same compiler instance. */
#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

extern uint8_t *vx_source(void);
extern int32_t vx_compile(int32_t length, int32_t target, int32_t maximum);
extern int32_t vx_errorOffset(void);

static uint32_t seed = 1938721;

static uint32_t sample(uint32_t n) {
    seed = seed * 1664525u + 1013904223u;
    return (uint32_t)(((uint64_t)seed * n) >> 32);
}

int main(void) {
    static const char *tests[] = {
        "rng r=42 pub fn main(i:int)->int{return r.int(1,i)}",
        "buffer t:byte[32] pub fn main(x:int)->int=writeText(t,x,\"alpha\")",
        "pub fn main(x:int)->int{var i=0 for j in 0..x {i+=j}return i}",
        "pub fn main(x:real)->double=double(cos(x))+1.25f64",
        "pub fn main()->int{var a=1 var b=2 a,b=b,a return a+b}",
        "pub fn main(n:int)->bool=n!=0&&3/n>0",
        "const N=3 field e[N]{x:int,y:int} pub fn main()->int{each r in e{r.x=r.index}return e[2].x}",
        "test \"ok\" { assert true } pub fn main()->int=7",
        "mask a[67] mask b[67] pub fn main()->int{a[2]=true b=!a for i in b{b[i]=false}return count(b)}",
        "tensor a[3,4] tensor b[4,3] tensor c[3,3] pub fn run(){matmul(a,b,c) softmax(c)}",
        "net A[4]{3 tanh 2 softmax} pub fn step(){A.seed(7) A.target[1]=1.0 A.train(.1)}",
        "packet P[7]{i:int,q:real,b:byte} pub fn main()->bool{return P.unpack(P.pack(4,.25,3))}",
        "list a:double[] limit 1000 text b[] limit 120 pub fn f(){a.push(.25) b.set(\"note\")}",
        "ring a:bool[9] pub fn f(){a.push(true) for i,v in a {if v{a[i]=false}}}",
        "curve Motion pingpong {0s:0,1s:1 smooth,2s:2} pub fn f(t:real)->real=Motion.velocity(t)",
        "world Land[5,5,8] chunk 4 {air,rock} pub fn main()->int{Land[1,2,3]=1 return Land.solid}",
        "volume V[5,7,5] chunk 4 {air,a} pub fn main()->int{V.ball(1.0,2.0,2.0,1.0) return V.solid}",
        "big x[60]=345987321987654321n text s[60] pub fn run(n:int)->bool{x*=n return x.writeTo(s)}",
        "view \"Grid\" = heatmap(a, W, 2) const W = 4 buffer a:real[8] pub fn main()->int=a.len",
        "field P[4]{x:real,y:real} view \"\\ud83c\\udfc1\" = path(P.x, P.y) pub fn main()->int=P.len",
        "view \"\\u0041\"=bars(A.weights) net A[2]{3 tanh 1 sigmoid} pub fn main()->int=42",
        "pub fn tiny(x:double=5e-324f64)->double=x*1.234567890123456789e300f64",
    };
    uint8_t *input = vx_source();
    unsigned valid = 0;
    for (unsigned i = 0; i < 50000; ++i) {
        const char *text = tests[sample(sizeof(tests) / sizeof(tests[0]))];
        const unsigned n = (unsigned)strlen(text);
        memcpy(input, text, n);
        unsigned changes = sample(7);
        while (changes--) {
            unsigned index = sample(n);
            input[index] = (uint8_t)sample(256);
        }
        const int32_t result = vx_compile((int32_t)n, (int32_t)(i % 4), 1048576);
        assert(result != 0 && result <= 8388608);
        if (result > 0) ++valid;
        else {
            assert((result >= -8016 && result <= -8001) || (result >= -2408 && result <= -2401));
            assert(vx_errorOffset() >= 0 && (unsigned)vx_errorOffset() <= n);
        }
    }
    const char *text = "pub fn main()->int=42";
    memcpy(input, text, strlen(text));
    assert(vx_compile((int32_t)strlen(text), 0, 0) > 0);
    assert(valid > 0 && valid < 50000);
    printf("50000 compiler inputs, %u successful builds, %u diagnostics\n", valid, 50000 - valid);
    return 0;
}
