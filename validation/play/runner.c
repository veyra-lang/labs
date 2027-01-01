#define _DARWIN_C_SOURCE
#define _POSIX_C_SOURCE 200809L
#include <dlfcn.h>
#include <stdint.h>
#include <inttypes.h>
#include <time.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>

enum { LANG=4, SCENES=3, WORDS=1961, LIMIT=2700, WARM=10, ROUNDS=40 };
typedef struct {
    void (*restart)(void);
    void (*step)(int32_t);
    const void *(*observe)(void);
} Module;
typedef struct {
    uint32_t length, calls;
    int32_t commands[LIMIT];
    uint32_t frames[LIMIT+1][WORDS];
    uint64_t samples[LANG][ROUNDS];
} Trace;
static Module modules[LANG];
static Trace game[SCENES];
static const char *names[LANG]={"veyra","checked","cpp","rust"};
static const char *labels[SCENES]={"player","idle","changes"};

static void fail(const char *message) {
    fprintf(stderr,"%s\n",message);
    exit(2);
}

static uint64_t now(void) {
    struct timespec stamp;
    if(clock_gettime(CLOCK_MONOTONIC_RAW,&stamp))fail("Clock failed");
    return (uint64_t)stamp.tv_sec*1000000000 + stamp.tv_nsec;
}

static void compare(int who,int scene,uint32_t tick) {
    const void *actual=modules[who].observe();
    uint32_t *expected=game[scene].frames[tick];
    if(!actual)fail("Missing state");
    if(memcmp(actual,expected,WORDS*4)!=0){
        uint32_t bits[WORDS];
        memcpy(bits,actual,sizeof bits);
        for(int i=0;i<WORDS;i++)if(bits[i]!=expected[i]){
            fprintf(stderr,"%s/%s tick %u word %d got %08x expected %08x\n",
                    names[who],labels[scene],tick,i,bits[i],expected[i]);
            fail("Replay differs");
        }
    }
}

static void verify(void) {
    for(int who=0;who<LANG;who++)for(int n=0;n<SCENES;n++){
        modules[who].restart();
        compare(who,n,0);
        for(uint32_t j=0;j<game[n].length;j++){
            modules[who].step(game[n].commands[j]);
            compare(who,n,j+1);
        }
    }
}

static uint64_t batch(int who,int scene,uint32_t calls) {
    Module impl=modules[who];
    Trace *trace=&game[scene];
    uint64_t total=0;
    for(uint32_t i=0;i<calls;i++){
        impl.restart();
        uint64_t begin=now();
        for(uint32_t j=0;j<trace->length;j++)impl.step(trace->commands[j]);
        total+=now()-begin;
    }
    compare(who,scene,trace->length);
    if(!total)fail("Invalid clock resolution");
    return total;
}

static void measure(int scene,int round,uint32_t n,uint64_t *ns) {
    int direction=(round/LANG)%2==0?1:-1;
    for(int j=0;j<LANG;j++){
        int k=(round+scene+direction*j+LANG)%LANG;
        ns[k]=batch(k,scene,n);
    }
}

static void line(uint64_t *ns,int n) {
    putchar('[');
    for(int i=0;i<n;i++)printf("%s%" PRIu64,i?",":"",ns[i]);
    putchar(']');
}

static void calibrate(int scene) {
    for(uint32_t n=1;n<=65536;n*=2){
        uint64_t test[3][LANG];
        if(n>1)putchar(',');
        putchar('[');
        for(int r=0;r<3;r++){
            measure(scene,r,n,test[r]);
            if(r)putchar(',');
            line(test[r],LANG);
        }
        putchar(']');
        int done=1;
        for(int i=0;i<LANG;i++){
            int slower=0;
            for(int r=0;r<3;r++)slower+=(test[r][i]>=2000000);
            if(slower<2)done=0;
        }
        if(done){
            game[scene].calls=n;
            return;
        }
    }
    fail("Calibration limit exceeded");
}

int main(int argc,char **argv) {
    if(argc!=LANG+2)fail("Supply mode plus four separate library paths");
    for(int i=0;i<LANG;i++){
        void *lib=dlopen(argv[2+i],RTLD_NOW|RTLD_LOCAL);
        if(!lib)fail(dlerror());
        modules[i]=(Module){dlsym(lib,"restart"),dlsym(lib,"step"),dlsym(lib,"observe")};
        if(!modules[i].restart || !modules[i].step || !modules[i].observe)fail("Missing rule API");
    }
    for(int i=0;i<SCENES;i++){
        Trace *t=&game[i];
        if(fread(&t->length,4,1,stdin)!=1 || t->length==0 || t->length>LIMIT)
            fail("Bad command count");
        if(fread(t->commands,4,t->length,stdin)!=t->length ||
           fread(t->frames,4*WORDS,t->length+1,stdin)!=t->length+1)
            fail("Truncated game");
    }
    if(getchar()!=EOF)fail("Unexpected bytes after frames");
    verify();
    if(strcmp(argv[1],"check")==0){puts("match");return 0;}
    if(strcmp(argv[1],"time")!=0)fail("Unknown mode");
    printf("{\"probes\":[");
    for(int s=0;s<SCENES;s++){
        if(s)putchar(',');
        putchar('[');
        calibrate(s);
        putchar(']');
    }
    for(int r=0;r<WARM+ROUNDS;r++){
        for(int j=0;j<SCENES;j++){
            int scene=(r+j)%SCENES;
            uint64_t samples[LANG];
            measure(scene,r,game[scene].calls,samples);
            if(r>=WARM)for(int k=0;k<LANG;k++)game[scene].samples[k][r-WARM]=samples[k];
        }
    }
    verify();
    printf("],\"tasks\":[");
    for(int s=0;s<SCENES;s++){
        if(s)putchar(',');
        printf("{\"name\":\"%s\",\"calls\":%u,\"samples\":{",labels[s],game[s].calls);
        for(int k=0;k<LANG;k++){
            if(k)putchar(',');
            printf("\"%s\":",names[k]);
            line(game[s].samples[k],ROUNDS);
        }
        printf("}}");
    }
    puts("]}");
}
