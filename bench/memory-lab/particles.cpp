#include "native.h"
#include <algorithm>
#include <cstdint>
#include <memory>
#include <vector>

// The allocator observes actual vector storage requests, excluding stdio.
static int32_t calls, drops, requested;
template <class T> struct Meter {
    using value_type = T;
    Meter() noexcept = default;
    template<class U> Meter(const Meter<U>&) noexcept {}
    T *allocate(std::size_t n) {
        T *p=std::allocator<T>{}.allocate(n);
        calls++; requested+=static_cast<int32_t>(n*sizeof(T));
        return p;
    }
    void deallocate(T *p,std::size_t n) noexcept {
        drops++;
        std::allocator<T>{}.deallocate(p,n);
    }
    template<class U> bool operator==(const Meter<U>&) const { return true; }
    template<class U> bool operator!=(const Meter<U>&) const { return false; }
};
using Words=std::vector<int32_t,Meter<int32_t>>;
static Words pool;
static int32_t used=0;
static bool active=false;
static void reserve_words(int32_t n) {
    if (n<=static_cast<int32_t>(pool.size())) return;
    const auto next=std::min<int32_t>(LIMIT_WORDS,std::max({8,n,int32_t(pool.size()*2)}));
    pool.reserve(next);
    pool.resize(next);
}

static bool emit(int32_t n,int32_t first,int32_t lifetime) {
    if(n<0||n>(LIMIT_WORDS-used)/8||lifetime<1) return false;
    reserve_words(used+8*n);
    for(int32_t i=0;i<n;++i) {
        const auto id=first+i;
        pool[used++]=id;
        pool[used++]=(id*197+31)&65535;
        pool[used++]=(id*113+8191)&65535;
        pool[used++]=((id*43)&1023)-512;
        pool[used++]=((id*61)&1023)-512;
        pool[used++]=lifetime;
        pool[used++]=(id*17+97)&4095;
        pool[used++]=(id*131+171)&65535;
    }
    return true;
}
static void advance(int32_t wind,int32_t gravity,int32_t tick) {
    int32_t write=0;
    for(int32_t k=0;k<used;k+=8) {
        const auto ttl=pool[k+5]-1;
        if(ttl<=0)continue;
        const auto id=pool[k];
        const auto vx=pool[k+3]+wind+((id+tick)&3)-1;
        auto vy=pool[k+4]-gravity;
        const auto x=(pool[k+1]+vx)&65535;
        auto y=pool[k+2]+vy;
        if(y<0) { y=-y; vy=(-vy*3)/4; }
        if(y>65535) { y=131070-y; vy=-(vy*3/4); }
        const auto energy=(pool[k+6]+(x&63)+(y&31))&4095;
        const auto colour=(pool[k+7]+energy+tick)&65535;
        pool[write++]=id;pool[write++]=x;pool[write++]=y;pool[write++]=vx;
        pool[write++]=vy;pool[write++]=ttl;pool[write++]=energy;pool[write++]=colour;
    }
    used=write;
}
int32_t pool_op(int32_t op,int32_t a,int32_t b,int32_t c) {
    calls=drops=requested=0;
    switch(op) {
        case BOOT: case COLLECT: break;
        case CREATE: active=true; if(FIXED)reserve_words(LIMIT_WORDS);break;
        case EMIT:return emit(a,b,c);
        case TICK:advance(a,b,c);break;
        case CLEAR:used=0;break;
        case RESET: case DROP:
            if(FIXED&&op==RESET)std::fill(pool.begin(),pool.end(),0);
            else Words().swap(pool);
            if(op==DROP)active=false;
            used=0;break;
        default:return -1;
    }
    return 1;
}
int32_t pool_live(){return used/8;}
int32_t pool_capacity(){return static_cast<int32_t>(pool.capacity());}
int32_t pool_fingerprint(){
    uint32_t h=EMPTY_HASH;
    for(int32_t i=0;i<used;i++)h=((h*33u)^uint32_t(pool[i]))&0x7fffffffu;
    return int32_t(h);
}
int32_t pool_alloc(){return calls;}
int32_t pool_resize(){return 0;}
int32_t pool_free(){return drops;}
int32_t pool_requested(){return requested;}
int32_t pool_metadata(){return active?int32_t(sizeof(pool)+sizeof(used)):0;}
void *pool_block(){return pool.empty()?nullptr:pool.data();}
