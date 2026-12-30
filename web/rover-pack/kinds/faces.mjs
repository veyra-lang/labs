// The faces of rovers, drawn in the material of the rover: no texture, no draw
// call. vPrint runs from -1 to 1 over the face, u to the right of the rover, so
// everything here is seen from inside the head. The number of a face stands in
// the light of its finish: 1 Pip, 2 an eye of Barrow, 3 an eye of Gulp,
// 4 an eye of Burro, 5 Cupid.
export const FACES = `  float inkOf(float d,float w) { return 1.0-smoothstep(-w,w,d); }
  float roundBox(vec2 p,vec2 b,float r) {
    vec2 q=abs(p)-b+r;
    return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r;
  }
  float heart(vec2 p) {
    p.x=abs(p.x);
    p.y+=0.5;
    if(p.x+p.y>1.0) return length(p-vec2(0.25,0.75))-0.3535;
    return sqrt(min(dot(p-vec2(0.0,1.0),p-vec2(0.0,1.0)),dot(p-0.5*max(p.x+p.y,0.0),p-0.5*max(p.x+p.y,0.0))))*sign(p.x-p.y);
  }
  vec3 drawFace(vec2 uv,vec2 edge,int style,inout vec3 base) {
    float open=max(0.06,kindLook.z), joy=kindLook.w;
    vec2 gaze=kindLook.xy;
    float w=max(edge.x,edge.y)+0.004;
    if(style==1) {
      vec2 p=(uv-gaze*vec2(0.17,0.16)-vec2(0.0,0.05))*vec2(1.55,1.0);
      vec2 q=vec2(abs(p.x)-0.62,p.y);
      float eye=roundBox(q,vec2(0.2,0.25*open),0.07*open);
      float laugh=max(abs(length(q+vec2(0.0,0.17))-0.27)-0.07,-q.y-0.12);
      base=vec3(0.018,0.02,0.026);
      return vec3(0.09,0.36,1.0)*2.1*inkOf(mix(eye,laugh,step(0.5,joy)),w);
    }
    if(style==2) {
      float l=length(uv), a=atan(uv.y,uv.x)+gaze.x*0.9;
      float gap=smoothstep(0.05,0.09,abs(sin(a+0.7)));
      float ring=inkOf(abs(l-0.8)-0.095,w)*gap*inkOf(abs(uv.y)-open,w);
      float iris=inkOf(length(uv-gaze*vec2(0.2,0.16))-0.36,w);
      base=mix(vec3(0.1,0.104,0.112),vec3(0.03,0.032,0.036),iris);
      vec3 tint=mix(vec3(0.86,0.97,1.0),vec3(0.35,1.0,0.66),joy);
      return tint*(2.3*ring+0.5*inkOf(length(uv-gaze*vec2(0.2,0.16)-vec2(0.1,0.12))-0.07,w));
    }
    if(style==3) {
      vec2 p=uv-gaze*vec2(0.26,0.18);
      float ball=max(length(uv)-0.88,abs(uv.y)-open);
      float pupil=length(p)-0.42;
      float spark=length(p-vec2(0.16,0.17))-0.12;
      float shut=mix(-1.0,length(uv+vec2(0.0,0.95))-0.8,step(0.5,joy));
      return vec3(1.0,0.96,0.88)*1.7*inkOf(max(ball,-shut),w)*max(1.0-inkOf(pupil,w),inkOf(spark,w));
    }
    if(style==4) {
      float bar=roundBox(uv-gaze*vec2(0.1,0.0),vec2(0.86,0.8*open),0.6*open);
      return vec3(0.55,0.82,1.0)*1.7*inkOf(bar,w*1.5)*(0.75+0.25*uv.y);
    }
    vec2 p=(uv-gaze*vec2(0.1,0.08))*vec2(1.14,1.0);
    vec2 q=vec2(abs(p.x)-0.46,(p.y-0.26)/mix(open,1.0,0.12));
    float eyes=heart(q/(0.56+0.07*joy))*0.56;
    vec2 m=p-vec2(0.0,-0.28);
    float smile=max(abs(length(m)-0.3)-0.075-0.03*joy,m.y+0.13-0.07*joy);
    base=vec3(0.006,0.005,0.008);
    vec3 pink=mix(vec3(1.0,0.2,0.33),vec3(1.0,0.36,0.5),smoothstep(-0.2,0.7,uv.y));
    return pink*1.9*max(inkOf(eyes,w),inkOf(smile,w));
  }
`
