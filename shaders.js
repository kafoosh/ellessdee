export const VERT = `#version 300 es
in vec2 a; out vec2 uv;
void main(){ uv=a*.5+.5; gl_Position=vec4(a,0.,1.); }`;

// Bends the source image, then blends it over a drifting copy of the last frame.
// p is centred, with the short half of the screen = 1. Shapes are deliberately
// large: with the phone against your face, fine detail is just blur.
export const WORLD = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src, prev, push;
uniform vec2 half_, slosh;
uniform float srcAspect, mirror, t, dt, amt;
uniform vec3 rip[4];
uniform float breathe,melt,swirl,fold,tunnel,cells,paint,edges,hue,split,trail,pull;
const float TAU=6.2831853;

float luma(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
vec2 tri(vec2 x){ return 1.-abs(mod(x,2.)-1.); }          // mirrored repeat
vec3 rainbow(float x){ return .5+.5*cos(TAU*(x+vec3(0.,.36,.62))); }
vec3 hueTurn(vec3 c,float a){
  vec3 k=vec3(.57735); float cs=cos(a);
  return c*cs+cross(k,c)*sin(a)+k*dot(k,c)*(1.-cs);
}
vec2 flow(vec2 p,float s){
  vec2 q=p;
  for(float i=1.;i<4.;i++) q+=.5/i*sin(q.yx*i*vec2(1.3,1.1)+s*i*vec2(.31,.27)+vec2(0.,1.7));
  return q-p;
}
vec3 look(vec2 p){                                         // cover-fit the source
  float s=max(half_.x/srcAspect,half_.y);
  vec2 c=p/(s*vec2(srcAspect*mirror,1.));
  return texture(src,tri(.5+.5*c)).rgb;
}
vec2 hexCentre(vec2 p){
  vec2 r=vec2(1.,1.7320508),h=r*.5;
  vec2 a=mod(p,r)-h,b=mod(p-h,r)-h;
  return p-(dot(a,a)<dot(b,b)?a:b);
}
vec2 warp(vec2 p){
  float r=length(p), rim=mix(.35,1.,smoothstep(.1,1.3,r)); // edges of vision go first
  vec2 f=flow(p*1.2,t);

  // rotational lag: the picture sloshes after you turn
  p+=slosh*(.5+.5*sin(p.yx*1.7+f*2.))*amt;

  float inhale=sin(t*.75)+.4*sin(t*.41+f.x*2.);
  p*=1.-breathe*.16*rim*inhale;
  p+=normalize(p+1e-4)*breathe*.05*sin(r*5.-t*1.1)*rim;

  p+=melt*.3*rim*f;
  p.y+=melt*.22*rim*(sin(p.x*2.6+f.y*3.+t*.17)+.5*sin(p.x*5.3-t*.23));

  p*=rot(swirl*1.5*sin(t*.23)*exp(-r*.9));

  if(cells>.001){
    float k=1.5; vec2 c=hexCentre(p*k)/k, d=p-c;
    float bulge=1.7+1.8*dot(d,d)*k*k;                      // each facet is a small fisheye
    p=mix(p,c*.8+d*bulge,cells);
  }
  if(fold>.001){
    float n=TAU/6., a=atan(p.y,p.x)+t*.06, rr=length(p);
    a=abs(mod(a,n)-n*.5);
    p=mix(p,rr*vec2(cos(a-t*.04),sin(a-t*.04))+vec2(.15*sin(t*.13),0.),fold);
  }
  if(tunnel>.001){
    float rr=max(length(p),1e-3);
    float z=log(rr)*1.7-t*.22;                              // endless, mirrored so it has no seams
    float ring=.2+1.1*(1.-abs(mod(z,2.)-1.));
    p=mix(p,p/rr*ring,tunnel);
  }
  return p;
}
void main(){
  vec2 p=(uv*2.-1.)*half_, q=warp(p);
  q-=texture(push,uv).rg;                                  // finger smears
  for(int i=0;i<4;i++){
    float age=rip[i].z; if(age<0.) continue;
    vec2 d=p-rip[i].xy; float l=length(d), e=l-age*.9;
    q+=d/(l+.05)*.16*sin(e*9.)*exp(-e*e*9.)*exp(-age*.8);
  }
  float s=split*.045*(.4+length(p));
  vec3 c=vec3(look(q*(1.-s)+s*.3).r, look(q).g, look(q*(1.+s)-s*.3).b);
  float l=luma(c);
  vec2 f=flow(p*1.6+q*.4,t*.8);

  vec3 bands=rainbow(l*1.4+f.x*.35+t*.045);
  c=mix(c,bands*(.2+1.05*l),paint*.75);
  if(edges>.001){
    float e=.025;
    vec2 g=vec2(luma(look(q+vec2(e,0.)))-luma(look(q-vec2(e,0.))),
                luma(look(q+vec2(0.,e)))-luma(look(q-vec2(0.,e))));
    c+=edges*smoothstep(.06,.5,length(g))*rainbow(f.y*.5-t*.06)*.8;
  }
  // colour with a mind of its own, even on blank walls
  c=hueTurn(c,hue*(1.8*sin(t*.11)+2.2*f.y));
  c+=hue*.22*(rainbow(f.x*.6+t*.03)-.5)*(.3+l);
  c=mix(vec3(luma(c)),c,1.+.5*amt);
  c=clamp(c,0.,1.);

  // the previous frame, crept outwards and slightly re-coloured
  float step_=min(dt*60.,3.);
  vec2 b=p*(1.-pull*.010*step_)*rot(pull*.003*step_*sin(t*.2));
  b+=(pull*.004+melt*.0015)*step_*flow(p*1.5,t);
  vec3 old=hueTurn(texture(prev,tri(b/half_*.5+.5)).rgb,trail*.02*step_);
  float keep=pow(mix(.35,.955,trail),step_);               // floor also damps camera flicker
  o=vec4(clamp(mix(c,old,keep),0.,1.),1.);
}`;

export const SHOW = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D img; uniform vec2 shift; uniform float amt;
void main(){
  vec2 u=uv+shift;
  vec2 d=uv*2.-1.;
  vec3 c=texture(img,clamp(u,0.,1.)).rgb;
  c=c/(1.+.18*c)*1.1;                                      // take the glare off at close range
  c*=1.-.45*smoothstep(.75,1.5,length(d));
  vec2 e=step(vec2(0.),u)*step(u,vec2(1.));
  float n=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  o=vec4(c*e.x*e.y+(n-.5)/255.,1.);
}`;
