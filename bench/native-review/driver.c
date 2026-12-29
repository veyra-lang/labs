// Engineering comparison. The original task bodies are compiled together,
// but only the selected entry points are timed. No files outside the chosen
// output folder are written by this program.
#define _POSIX_C_SOURCE 200809L
#include <dlfcn.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include "settings.h"

typedef void *(*getter)(int);
typedef int32_t (*fi)(void);
typedef double (*fd)(void);
enum { MAX_ROUNDS=65 };
typedef struct {
    const char *name;
    getter ptr;
    fi ints[N];
    fd doubles[N];
    double samples[N][MAX_ROUNDS];
    int batch[N], attempts[N];
    double probes[N][8][4];
} Impl;
static Impl impl[K];
static volatile double sink;
static double expected[N];
static unsigned char reference[8][COLUMN_WIDTH*8];
static double firstAnswers[N];
static double now(void) {
    struct timespec t;
    if (clock_gettime(CLOCK_MONOTONIC, &t)) abort();
    return 1000000000.0 * t.tv_sec + t.tv_nsec;
}
static void install(int x, const char *name, const char *path) {
    void *lib = dlopen(path, RTLD_NOW | RTLD_LOCAL);
    if (!lib) {fprintf(stderr, "%s\n", dlerror()); exit(1);}
    const int rust = strcmp(name, "rust")==0;
    Impl *p = &impl[x];
    p->name=name;
    p->ptr=(getter)dlsym(lib, rust?"ptr":"vy_column");
    if (!p->ptr) exit(2);
    for (int i=0;i<N;i++) {
        char buf[128];
        snprintf(buf,sizeof buf,"%s%s",rust?"":"vx_",symbols[i]);
        void *fn=dlsym(lib,buf);
        if (!fn) {fprintf(stderr,"Missing %s:%s\n",name,buf);exit(3);}
        if (real[i])p->doubles[i]=(fd)fn;
        else p->ints[i]=(fi)fn;
    }
}
static void verify(double v,int task,int engine) {
    const double r=expected[task];
    const double epsilon=real[task]?1e-8*fmax(1,fabs(r)):0;
    if(!isfinite(v)||fabs(v-r)>epsilon){
        fprintf(stderr,"%s %s: %.17g expected %.17g\n",impl[engine].name,symbols[task],v,r);
        exit(4);
    }
}
static double measure(int engine,int id,int n){
    Impl *p=&impl[engine];
    double v=0,start=now();
    if(real[id]){
        fd fn=p->doubles[id];
        for(int i=0;i<n;++i)v=fn();
    }else{
        fi fn=p->ints[id];
        for(int i=0;i<n;++i)v=fn();
    }
    const double dt=now()-start;
    sink=v;
    verify(v,id,engine);
    return dt;
}
static void load(int j,const uint8_t bytes[2*COLUMN_WIDTH]){
    for(int k=0;k<COLUMNS;k++){
        void *address=impl[j].ptr(k);
        if(!address)exit(14);
        memset(address,0,COLUMN_WIDTH*sizes[k]);
    }
    if(COLUMNS==8){
        int32_t *a=impl[j].ptr(0),*b=impl[j].ptr(1);
        double *x=impl[j].ptr(4),*y=impl[j].ptr(5);
        for(int i=0;i<COLUMN_WIDTH;i++){
            a[i]=bytes[i];b[i]=bytes[i+COLUMN_WIDTH];
            x[i]=a[i]/256.;y[i]=b[i]/256.;
        }
    }else{
        double *x=impl[j].ptr(0),*y=impl[j].ptr(1);
        for(int i=0;i<COLUMN_WIDTH;i++){
            x[i]=(bytes[i]-111)/91.;y[i]=(bytes[i+COLUMN_WIDTH]-99)/121.;
        }
    }
}
static void snapshot(int j,int id){
    double answer=sink;
    if(!j)firstAnswers[id]=answer;
    else if(memcmp(&answer,firstAnswers+id,sizeof answer)){
        fprintf(stderr,"Result bits differ in %s, %s\n",symbols[id],impl[j].name);
        exit(8);
    }
    for(int k=0;k<COLUMNS;k++){
        void *address=impl[j].ptr(k);
        size_t length=COLUMN_WIDTH*sizes[k];
        if(!j)memcpy(reference[k],address,length);
        else if(memcmp(reference[k],address,length)){
            fprintf(stderr,"Column %d differs in %s, %s\n",k,symbols[id],impl[j].name);
            exit(9);
        }
    }
}
int main(int argc,char **argv){
    if(argc!=3+2*K)return 1;
    const int rounds=atoi(argv[1]);
    const double ns=atof(argv[2])*1000000.;
    if(rounds>MAX_ROUNDS||rounds<0||ns<=0)return 1;
    for(int j=0;j<K;j++)install(j,argv[3+j*2],argv[4+j*2]);
    for(int f=0;f<4;f++){
        uint8_t bytes[2*COLUMN_WIDTH];
        if(fread(bytes,1,sizeof bytes,stdin)!=sizeof bytes||
           fread(expected,sizeof(double),N,stdin)!=N)return 2;
        for(int i=0;i<N;i++)for(int j=0;j<K;j++){
            load(j,bytes);
            measure(j,i,1);
            snapshot(j,i);
        }
        // Repeat as a continuous stream. This is the warmup before timing.
        for(int j=0;j<K;j++)load(j,bytes);
        for(int i=0;i<N;i++)for(int j=0;j<K;j++){
            measure(j,i,1);
            snapshot(j,i);
        }
    }
    if(!rounds)return 0;
    for(int i=0;i<N;i++)for(int j=0;j<K;j++){
        int n=1;
        for(int attempt=0;attempt<8;attempt++){
            double *log=impl[j].probes[i][attempt];log[0]=n;
            for(int k=1;k<=3;k++)log[k]=round(measure(j,i,n));
            double a=log[1],b=log[2],c=log[3];
            double dt=fmax(fmin(a,b),fmin(fmax(a,b),c));
            impl[j].attempts[i]=attempt+1;
            if(attempt==7 || ((dt*100>=85*ns||n==500000)&&(dt*100<=135*ns||n==1)))break;
            dt=fmax(1,dt);
            n=(int)fmin(fmin(500000,n*64),fmax(1,floor((n*ns+floor(dt/2))/dt)));
        }
        impl[j].batch[i]=n;
    }
    int starts[N][K]={{0}},previous[N][K]={{0}};
    for(int r=0;r<rounds;r++)for(int task=0;task<N;task++)for(int k=0;k<K;k++){
        int i=(task*47+17*r)%N;
        int j=(i+r+(r%2?k:K-k))%K;
        if(r%2==0)previous[i][k]=j;
        else if(previous[i][K-k-1]!=j)return 6;
        if(!k)starts[i][j]++;
        impl[j].samples[i][r]=round(measure(j,i,impl[j].batch[i]));
    }
    for(int i=0;i<N;i++)for(int j=0;j<K;j++){
        if(starts[i][j]<rounds/K||starts[i][j]>(rounds+K-1)/K)return 5;
        printf("%d\t%s\t%d\t%d",i,impl[j].name,impl[j].batch[i],impl[j].attempts[i]);
        for(int a=0;a<impl[j].attempts[i];a++)for(int k=0;k<4;k++)printf("\t%.0f",impl[j].probes[i][a][k]);
        for(int r=0;r<rounds;r++)printf("\t%.0f",impl[j].samples[i][r]);
        puts("");
    }
    return ferror(stdout);
}
