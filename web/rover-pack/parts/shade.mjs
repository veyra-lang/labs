// What the material of the rover learns for the kit: things that turn, carbon,
// braided hoses, hot metal and the light of the fire. Text of a shader.

// rig    turns of the turbines, the fans and the engine; how far the engine shakes
// glow   heat of the nozzles, the coils and the exhaust; seconds
// flare  colour and strength of the light of the fire
// nest   the middle of the nozzles: height, depth, half width
export const NORMAL = `
  #include <beginnormal_vertex>
  int turnAxis = -1;
  mat2 turnBy = mat2(1.0);
  if(finish.w<-0.5) {
    int k = int(-finish.w-0.5);
    turnAxis = k>8 ? 3 : k%3;
    if(k<9) {
      float a = k<3 ? rig.x : k<6 ? rig.y : rig.z;
      if(turnAxis==2 && uv.x<-0.001) a = -a;
      turnBy = mat2(cos(a),sin(a),-sin(a),cos(a));
      if(turnAxis==0) objectNormal.yz = turnBy*objectNormal.yz;
      else if(turnAxis==1) objectNormal.xz = turnBy*objectNormal.xz;
      else objectNormal.xy = turnBy*objectNormal.xy;
    }
  }
`

export const TURNED = `  vFinish = finish;
  if(finish.w<-0.5) {
    if(turnAxis==0) transformed.yz = uv+turnBy*(transformed.yz-uv);
    else if(turnAxis==1) transformed.xz = uv+turnBy*(transformed.xz-uv);
    else if(turnAxis==2) transformed.xy = uv+turnBy*(transformed.xy-uv);
    else transformed += vec3(rig.w*0.4,rig.w,0.0);
    vFinish.w = 8.0;
  }
`

export const MADE = `  float squared(float a) { return a*a; }
  // Carbon cloth: threads of 3 mm over and under each other. Far away only its colour is left.
  void made3d(int kind,vec3 at,inout vec3 colour,inout float rough) {
    vec3 n = abs(normalize(cross(dFdx(at),dFdy(at))));
    vec2 q = n.y>max(n.x,n.z) ? at.xz : n.x>n.z ? at.zy : at.xy;
    if(kind==1) {
      q /= 0.0055;
      float near = clamp(1.4-1.6*length(fwidth(q)),0.0,1.0);
      vec2 cell = floor(q);
      float over = step(0.5,fract((cell.x+cell.y)*0.25));
      vec2 f = fract(q)-0.5;
      float thread = 1.0-1.7*squared(over>0.5 ? f.x : f.y);
      colour *= mix(1.0,(0.55+1.0*over)*thread,near);
      rough += near*0.10*(over-0.5);
    } else {
      q /= 0.0024;
      float near = clamp(1.3-1.5*length(fwidth(q)),0.0,1.0);
      float weave = 0.5+0.5*sin((q.x+q.y)*3.14159)*sin((q.x-q.y)*3.14159);
      colour *= mix(0.85,0.45+0.9*weave,near);
    }
  }
  vec3 hotMetal(float code) {
    float kind = floor(-code);
    float t = fract(-code)*(kind<6.5 ? glow.x : kind<7.5 ? glow.y : glow.z);
    return vec3(2.6*t,0.62*t*t,0.09*t*t*t)*t;
  }
  vec3 fireLight(vec3 at) {
    vec3 n = normalize(cross(dFdx(at),dFdy(at)));
    vec3 to = vec3(clamp(at.x,-nest.z,nest.z),nest.x,nest.y)-at;
    float d = dot(to,to);
    float face = max(0.0,0.1+0.9*dot(n,to)/sqrt(d+1e-5));
    // The flame begins behind the mouth: the turbine itself hides it from its own outside.
    return flare.rgb*flare.a*face*0.4/(0.4+d*30.0)*d/(d+0.016)*smoothstep(-0.05,0.25,at.z);
  }
`
