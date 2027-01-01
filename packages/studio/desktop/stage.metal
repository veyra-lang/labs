// Inputs are prepared once by the scene exporter. Per-frame data is one
// small camera block and one affine transform per independently moving part.
#include <metal_stdlib>
using namespace metal;

struct Vertex {
    packed_float3 position;
    packed_float3 normal;
    packed_float2 texcoord;
    uchar4 tint;
    uint part;
};

struct Part {
    float4 axisX;
    float4 axisY;
    float4 axisZ;
    float4 origin;
    float4 surface;  // visible, unlit, metalness, roughness
    float4 light;    // emissive RGB, alpha test
};

struct Frame {
    float4x4 view;
    float4x4 shadow;
    float4 direction;
    float4 aim;      // seconds in w
    float4 right;    // half width in w
    float4 up;       // half height in w
    float4 player;
    float4 option;   // background, sun strength, bank count, side view
    float4 sky;
    float4 horizon;
    float4 sun;
    float4 shade;
    float4 surface;
    float4 accent;
    float4 banks[18];
};

struct Projected {
    float4 position [[position]];
    float3 world;
    float3 normal;
    float2 uv;
    half4 color;
    float4 material [[flat]];
    float3 emission [[flat]];
};

constant float3 sunlight = float3(-0.487122, 0.797109, 0.354272);
constant float pi = 3.14159265359;
float3 linearize(float3 v) {
    return select(v / 12.92, pow((v + .055) / 1.055, float3(2.4)), v > .04045);
}
inline Projected project(Vertex v, Part part, float4x4 m) {
    float3x3 axes = float3x3(part.axisX.xyz, part.axisY.xyz, part.axisZ.xyz);
    float3 point = axes * float3(v.position) + part.origin.xyz;
    Projected out;
    out.position = part.surface.x > .5 ? m * float4(point, 1) : float4(3,3,3,1);
    out.world = point;
    // The cofactor matrix is a positive multiple of the inverse
    // transpose for the orientation-preserving hierarchy.
    if (part.axisX.w > .5f) {
        float3x3 normals = float3x3(cross(axes[1],axes[2]),cross(axes[2],axes[0]),cross(axes[0],axes[1]));
        float3 n = normals * float3(v.normal);
        out.normal = n * rsqrt(max(dot(n,n),1e-20f));
    } else {
        out.normal = axes * float3(v.normal);
    }
    out.uv = float2(v.texcoord);
    out.color = half4(half3(linearize(float3(v.tint.rgb) / 255)), half(v.tint.a) / 255.h);
    out.material = float4(part.surface.yzw, part.light.w);
    out.emission = part.light.xyz;
    return out;
}

vertex Projected stageVertex(uint id [[vertex_id]],
                             const device Vertex *vertices [[buffer(0)]],
                             const device Part *parts [[buffer(1)]],
                             constant Frame &f [[buffer(2)]]) {
    const Vertex v = vertices[id];
    return project(v,parts[v.part],f.view);
}

vertex Projected sunVertex(uint id [[vertex_id]],
                           const device Vertex *vertices [[buffer(0)]],
                           const device Part *parts [[buffer(1)]],
                           constant Frame &f [[buffer(2)]]) {
    const Vertex v = vertices[id];
    return project(v,parts[v.part],f.shadow);
}

fragment void sunFragment(Projected p [[stage_in]], texture2d<half> color [[texture(0)]],
                          sampler s [[sampler(0)]]) {
    if (p.color.a * color.sample(s,p.uv).a < max(half(p.material.w), .45h)) discard_fragment();
}

float visibility(float3 world, float bias, constant Frame &f, depth2d<float> depth) {
    float3 mapCoord = (f.shadow * float4(world,1)).xyz;
    float2 uv = mapCoord.xy * float2(.5, -.5) + .5;
    if (any(uv < .002) || any(uv > .998) || mapCoord.z <= 0 || mapCoord.z >= 1) return 1;
    constexpr sampler pcfSample(coord::normalized, address::clamp_to_edge, filter::linear,
                             compare_func::less_equal);
    float strength = 0;
    float pixel = .73 / depth.get_width();
    for (int i = 0; i < 4; i++) {
        float2 offset = float2((i & 1) ? 1 : -1, (i & 2) ? 1 : -1);
        strength += depth.sample_compare(pcfSample, uv + pixel * offset, mapCoord.z - bias);
    }
    return strength * .25;
}

float3 fog(float3 color,float3 pos,constant Frame &f) {
    float dist=dot(f.aim.xyz-pos,f.direction.xyz);
    return mix(color, f.sky.rgb, smoothstep(2.f,28.f,dist)*.92);
}

fragment half4 stageFragment(Projected p [[stage_in]], bool front [[front_facing]],
                              constant Frame &f [[buffer(2)]],
                              texture2d<half> color [[texture(0)]],
                              depth2d<float> depth [[texture(1)]],
                              sampler s [[sampler(0)]]) {
    half4 sample = color.sample(s,p.uv)*p.color;
    if (sample.a < half(p.material.w) || sample.a <= 0) discard_fragment();
    float3 albedo=float3(sample.rgb);
    float3 n = p.normal * rsqrt(max(dot(p.normal,p.normal),.000001))*(front?1.f:-1.f);
    float ndl = saturate(dot(n,sunlight));
    float lit=ndl>0?visibility(p.world, .00055+.0017*(1-ndl),f,depth):0;
    float3 sky=mix(f.shade.rgb, f.horizon.rgb, saturate(n.y*.5+.5));
    float3 ambient=.36+.39*sky;
    float sun=ndl*lit*f.option.y;
    float3 diffuse=ambient+sun*f.sun.rgb*.66;
    float metal=p.material.y;
    float rough=p.material.z;
    float3 halfDir=normalize(f.direction.xyz+sunlight);
    float highlight=powr(max(.0001,dot(n,halfDir)),mix(130.f,7.f,rough));
    float3 spec=mix(float3(.045),albedo,metal)*(1.2-.85*rough)*highlight*lit;
    float3 shade=albedo*diffuse+spec*f.sun.rgb;
    if (p.material.x>.5) shade=albedo;
    shade+=p.emission;
    float height=f.player.y-p.world.y;
    if (height>=-.001 && height<4 && n.y>.45) {
        float2 d=f.player.xz-p.world.xz;
        shade*=1-.37*(1-smoothstep(.04,.18,dot(d,d)))*(1-height*.17);
    }
    if(f.option.x<.5)shade=fog(shade,p.world,f);
    return half4(half3(shade), sample.a);
}

struct Quad {float4 position [[position]];float2 xy;};
vertex Quad oceanVertex(uint id [[vertex_id]]) {
    float2 pt=float2(id==1?3:-1,id==2?3:-1);
    return {float4(pt,1,1),pt};
}
float hash2(float2 p) {
    return fract(sin(dot(fmod(p,47.f),float2(71.7,91.3)))*4375.3);
}
struct Backdrop { half4 color [[color(0)]]; float depth [[depth(any)]]; };

fragment Backdrop oceanFragment(Quad q [[stage_in]],constant Frame &f [[buffer(2)]],
                                depth2d<float> depth [[texture(1)]]) {
    float2 uv=q.xy*.5+.5;
    float3 world=f.aim.xyz+f.right.xyz*(q.xy.x*f.right.w)+f.up.xyz*(q.xy.y*f.up.w);
    int kind=int(f.option.x+.5);
    float3 col=mix(f.horizon.rgb, f.sky.rgb, smoothstep(.08,.98,uv.y));
    float z=1;
    float clock=f.aim.w;
    if(kind==4) return {half4(0),1};
    if(kind==3)col=f.sky.rgb;
    if(kind==2) {
        float2 grid=abs(fract(world.xy*2+.5)-.5);
        float2 line=1-smoothstep(.008,.025,grid);
        col=mix(col,f.shade.rgb,.13*max(line.x,line.y));
    }else if(kind==1||f.option.w>.5) {
        float sun=length((uv-float2(.77,.74))*float2(1.7778,1));
        col=mix(col,f.sun.rgb,.88*(1-smoothstep(.079,.081,sun))+.12*exp(-5*sun));
        for(int i=0;i<3;i++){
            float x=world.x*(.52+i*.25)-f.aim.x*(.48+i*.16)+13.8*i;
            float offset=hash2(float2(floor(x),float(i+1)));
            float roof=.33-i*.092+offset*.26;
            if(uv.y>roof-.01*step(.4,abs(fract(x)-.5)))continue;
            col=mix(f.horizon.rgb,f.shade.rgb,.44+.23*i);
            float2 window=float2(x*4,uv.y*40);
            float2 d=abs(fract(window)-.5);
            if(max(d.x,d.y)<.22&&hash2(floor(window))>.75)col=mix(col,f.sun.rgb,.42);
        }
    }else if(kind==0) {
        world+=f.direction.xyz*((-1.98-world.y)/max(.01,f.direction.y));
        z=saturate((f.view*float4(world,1)).z);
        float2 p=world.xz;
        float rip=sin(p.x*.74+sin(p.y*.35))*.5+sin(p.y*1.1)*.5;
        float shore=60;
        for(int i=0;i<int(f.option.z);i++) {
            float4 b=f.banks[i];
            float2 d=abs(p-b.xy)-b.zw;
            shore=min(shore,length(max(d,float2(0)))+.03*(sin(p.x*11.)+cos(p.y*10.)));
        }
        float phase=clock*.56+sin(p.x*3.+clock)*.28+sin(p.y*6.-clock)*.16;
        float foam=1-smoothstep(.04,.13,abs(shore-.17+.05*sin(phase*3.+p.x+p.y)));
        float shoreLight=1-smoothstep(.05,1.52,shore);
        float shade=.04+smoothstep(-1.,1.,rip)*.14+.39*shoreLight;
        shade+=.24*(1-smoothstep(.02,.04,abs(shore-.55-.12*sin(phase*2.))))*smoothstep(.52,.9,.5+.5*cos(p.x*1.6+p.y*1.7));
        float2 at=p*float2(1.05,3.8)+float2(clock*.14,.06*sin(p.x*3.+clock));
        float2 delta=fract(at)-.5;
        float ink=hash2(floor(at));
        float pulse=.5+.5*sin(clock*1.7+ink*71.);
        shade+=step(.825,ink)*(1-smoothstep(.41,.5,length(delta*float2(1.3,5))))*pulse*.65;
        col=mix(f.surface.rgb,f.accent.rgb,saturate(shade+.23*smoothstep(8.,24.,length(p))));
        col*=.73+.27*visibility(world,.001,f,depth);
        col=mix(col,float3(.91,.99,.94),.81*foam);
        col=fog(col,world,f);
    }
    return {half4(half3(col),1.h),z};
}
