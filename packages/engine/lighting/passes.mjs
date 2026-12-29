// All lighting passes operate in linear light. The composite converts once
// to display RGB. The final pass can reuse both sides without running the scene.
export const vertex = `
  varying vec2 uv0;
  void main(){ uv0=uv; gl_Position=vec4(position.xy,0.,1.); }
`
const common = `
  varying vec2 uv0;
  uniform sampler2D vyDepth;
  uniform vec2 texel;
  uniform mat4 inverseProjection;
  vec3 at(vec2 screen,float z){
    vec4 p=inverseProjection*vec4(screen*2.-1.,z*2.-1.,1.);
    return p.xyz/p.w;
  }
  vec3 viewPoint(vec2 screen){
    return at(screen,texture2D(vyDepth,screen).x);
  }
  float noise(vec2 p){
    return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));
  }
`
export const field =
  common +
  `
  uniform highp sampler2DShadow shadowMapTexture;
  uniform mat4 shadowFromView;
  uniform float occlusion, shafts;
  uniform int neighbours,steps;

  vec3 edge(vec3 p,vec2 offset){
    vec3 a=viewPoint(uv0+offset)-p,b=p-viewPoint(uv0-offset);
    return abs(a.z)<abs(b.z)?a:b;
  }
  float nearShade(vec3 p,float jitter){
    vec3 dx=edge(p,vec2(texel.x,0.));
    vec3 dy=edge(p,vec2(0.,texel.y));
    vec3 N=cross(dx,dy);
    N=N/max(length(N),.0000001);
    float radius=.33;
    vec2 spread=vec2(radius*.5)/vec2(inverseProjection[0][0],inverseProjection[1][1])/max(-p.z,.08);
    float amount=0.;
    for(int i=0;i<18;i++){
      if(i>=neighbours)break;
      float n=float(i);
      float a=n*2.39996323+jitter*6.2831853;
      float f=(n+.55)/float(neighbours);
      vec2 uv=uv0+vec2(cos(a),sin(a))*spread*(f*f*.91+.09);
      vec3 delta=viewPoint(uv)-p;
      float d=max(.0004,length(delta));
      float cone=max(0.,dot(N,delta)/d-.075);
      amount+=cone*(1.-smoothstep(.0,radius,d));
    }
    return clamp(amount*4.8/float(neighbours),0.,.9);
  }
  float litAir(vec3 p,float jitter){
    float distance=min(length(p),15.);
    vec3 finish=normalize(p)*distance;
    vec3 start=(shadowFromView*vec4(0.,0.,0.,1.)).xyz;
    vec3 delta=(shadowFromView*vec4(finish,0.)).xyz;
    float sum=0.;
    for(int i=0;i<32;i++){
      if(i>=steps)break;
      float f=(float(i)+jitter)/float(steps);
      vec3 s=start+delta*f;
      if(all(greaterThan(s,vec3(0.))) && all(lessThan(s,vec3(1.)))){
        float lit=texture(shadowMapTexture,s);
        float scatter=exp(-.10*f*distance);
        sum+=lit*scatter;
      }
    }
    return sum*distance/(float(steps)*7.);
  }
  void main(){
    vec3 p=viewPoint(uv0);
    float jitter=noise(gl_FragCoord.xy),ao=0.,rays=0.;
    if(occlusion>0. && -p.z<26.)ao=nearShade(p,jitter);
    if(shafts>0.)rays=litAir(p,jitter);
    gl_FragColor=vec4(ao,rays,min(1.,-p.z/24.),1.);
  }
`
export const bloom = `
  varying vec2 uv0;
  uniform sampler2D photo;
  uniform vec2 texel;
  uniform float threshold;
  vec3 bright(vec2 at){
    vec3 p=texture2D(photo,at).rgb;
    float k=max(p.r,max(p.g,p.b));
    return p*smoothstep(threshold*.55,max(.001,threshold*1.6),k);
  }
  void main(){
    vec3 color=bright(uv0)*.24;
    color+=(bright(uv0+texel*1.42)+bright(uv0-texel*1.42))*.235;
    color+=(bright(uv0+texel*3.23)+bright(uv0-texel*3.23))*.115;
    color+=(bright(uv0+texel*5.31)+bright(uv0-texel*5.31))*.03;
    gl_FragColor=vec4(color,1.);
  }
`
export const movementVertex = `
  uniform mat4 previous;
  varying vec4 currentClip, oldClip;
  void main(){
    vec4 p=vec4(position,1.);
    currentClip=projectionMatrix*modelViewMatrix*p;
    oldClip=previous*p;
    gl_Position=currentClip;
  }
`
export const movementFragment = `
  uniform sampler2D vyDepth;
  varying vec4 currentClip,oldClip;
  void main(){
    vec2 uv=currentClip.xy/currentClip.w*.5+.5;
    float nearest=texture2D(vyDepth,uv).r;
    if(gl_FragCoord.z>nearest+.000002) discard;
    vec2 flow=uv-(oldClip.xy/oldClip.w*.5+.5);
    gl_FragColor=vec4(clamp(.5+flow*3.,0.,1.),0.,1.);
  }
`
export const composite =
  common +
  `
  uniform sampler2D photo,fields,velocity,bloomImage;
  uniform vec2 fieldStep;
  uniform vec3 haze;
  uniform float exposure,style,focus,focusDistance,grade,vignette,grain,time,blur,occlusion,shafts,bloomAmount;
  uniform int samples;
  uniform mat4 priorView;
  vec2 smoothField(float z){
    vec2 sum=vec2(0.);
    float weight=0.;
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
      vec2 offset=vec2(float(x),float(y));
      vec3 value=texture2D(fields,uv0+offset*fieldStep).rgb;
      float w=(1./(1.+dot(offset,offset)))*exp(-abs(value.z-z)*160.)+.0001;
      sum+=w*value.xy;weight+=w;
    }
    return sum/weight;
  }
  vec3 lens(vec3 p){
    float z=-p.z;
    vec2 movement=vec2(0.);
    float disk=0.;
    if(blur>0.){
      vec4 speed=texture2D(velocity,uv0);
      vec4 old=priorView*vec4(p,1.);
      movement=(speed.a>.5?(speed.rg-.5)/3.:(uv0-(old.xy/old.w*.5+.5)))*blur;
    }
    if(focus>0.)disk=focus*min(1.,max(0.,abs(z-focusDistance)-.81)/max(z,.001)*2.);
    float level=clamp(log2(1.+disk*.010/texel.y),0.,3.4);
    vec3 result=textureLod(photo,uv0,level).rgb;
    if(dot(movement,movement)<texel.y*texel.y && disk<.015)return result;
    float count=1.;
    for(int i=0;i<18;i++){
      if(i>=samples)break;
      float f=(float(i)+.5)/float(samples);
      float theta=float(i)*2.3999632+noise(gl_FragCoord.xy)*.05;
      vec2 offset=vec2(cos(theta),sin(theta))*sqrt(f)*disk*.031*vec2(texel.x/texel.y,1.);
      vec2 point=uv0+offset+(f-.5)*movement;
      float other=-viewPoint(point).z;
      float w=mix(other<z-1.2?.025:1.,1.,smoothstep(.10,.36,disk));
      result+=min(textureLod(photo,point,level).rgb,vec3(3.5))*w;count+=w;
    }
    return result/count;
  }
  vec3 display(vec3 x){
    x=max(vec3(0.),x);
    return mix(x*12.92,1.055*pow(x,vec3(1./2.4))-.055,step(vec3(.0031308),x));
  }
  // Rational filmic shoulder, followed by a split-tone finishing curve.
  vec3 tone(vec3 x){
    return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
  }
  void main(){
    vec3 p=viewPoint(uv0);
    vec3 c=lens(p);
    if(occlusion>0. || shafts>0.){
      vec2 field=smoothField(clamp(-p.z/24.,0.,1.));
      c*=1.-field.x*occlusion;
      float light=field.y*shafts;
      c=c*exp(-light*.27)+haze*light*(.225+.28*light);
    }
    if(bloomAmount>0.)c+=texture2D(bloomImage,uv0).rgb*bloomAmount*.56;
    c=tone(c*exposure);
    if(grade>0.){
      float lum=dot(c,vec3(.2126,.7152,.0722));
      vec3 shadow=mix(vec3(.73,.82,1.19),vec3(.64,.99,1.14),style*.5+.5);
      vec3 light=mix(vec3(.98,.96,1.14),vec3(1.11,1.02,.92),style*.5+.5);
      vec3 curve=mix(shadow,light,smoothstep(.03,.76,lum));
      vec3 graded=mix(vec3(lum),c*curve,1.085);
      graded=graded*(1.07-.06*graded)-.006;
      c=mix(c,graded,grade);
    }
    float d=distance(uv0,vec2(.5));
    c*=1.-vignette*.75*smoothstep(.16,.76,d);
    c=display(c);
    c+=(noise(gl_FragCoord.xy+fract(time)*145.)-.5)*grain*.217;
    gl_FragColor=vec4(clamp(c,0.,1.),1.);
  }
`
export const show = `
  varying vec2 uv0;
  uniform sampler2D first,second;
  uniform float divider, gain;
  uniform vec2 texel;
  vec3 image(vec2 offset){
    return uv0.x<divider ? texture2D(first,uv0+offset).rgb : texture2D(second,uv0+offset).rgb;
  }
  void main(){
    if(gain>0.){
      vec3 delta=abs(texture2D(first,uv0).rgb-texture2D(second,uv0).rgb);
      gl_FragColor=vec4(clamp(delta*gain,0.,1.),1.);
      return;
    }
    vec3 center=image(vec2(0.));
    vec3 a=image(vec2(0.,-.56)*texel),b=image(vec2(0.,.56)*texel);
    vec3 c=image(vec2(-.56,0.)*texel),d=image(vec2(.56,0.)*texel);
    vec3 l=vec3(.299,.587,.114);
    float span=abs(dot(a-b,l))+abs(dot(c-d,l));
    vec3 smoothColour=(a+b+c+d)*.25;
    gl_FragColor=vec4(mix(center,smoothColour,.53*smoothstep(.15,.55,span)),1.);
  }
`
