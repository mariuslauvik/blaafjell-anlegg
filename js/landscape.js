// Tegner bakken, vannet og himmelen.
import * as THREE from 'three';
import { N, CELL, HALF, COARSE, landHeight, noise, clamp } from './world.js';

const NOISE = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}`;

// Fotoskannede teksturer fylles inn av looks.js. Til de er lastet (PHOTO), brukes støyteksturene.
const PHOTO = ['tSoilA', 'tSoilN', 'tGrassA', 'tGrassN', 'tRockA', 'tGravA', 'tGravN'];
// Der det ligger fint terreng oppå, tegnes ikke det grove. MASK er et kart i fin oppløsning over hvor det gjelder, og fylles av felt.js.
export const MASK = { tMask: { value: null }, uMask: { value: new THREE.Vector2(0, 1) } };
const MASK_GLSL = 'uniform sampler2D tMask;uniform vec2 uMask;';
function groundDepth() {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.onBeforeCompile = s => {
    Object.assign(s.uniforms, MASK);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;' + MASK_GLSL).replace('void main() {', 'void main() {\nif(min(min(texture2D(tMask,(vP.xz+vec2(.13,.13)+uMask.x)*uMask.y).r,texture2D(tMask,(vP.xz+vec2(-.13,.13)+uMask.x)*uMask.y).r),min(texture2D(tMask,(vP.xz+vec2(.13,-.13)+uMask.x)*uMask.y).r,texture2D(tMask,(vP.xz-.13+uMask.x)*uMask.y).r))>.5)discard;');
  };
  return d;
}
function groundMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ roughness: .97, metalness: 0 });
  m.photo = Object.fromEntries(PHOTO.map(k => [k, { value: null }]));
  m.onBeforeCompile = s => {
    s.uniforms.tLum = { value: tex.lum }; s.uniforms.tNrm = { value: tex.nrm }; Object.assign(s.uniforms, m.photo, MASK);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 splat;attribute vec2 deep;varying vec4 vSplat;varying vec2 vDeep;varying vec3 vP;varying vec3 vN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat=splat;vDeep=deep;vP=position;vN=normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D tLum,tNrm,${PHOTO.join(',')};varying vec4 vSplat;varying vec2 vDeep;varying vec3 vP;varying vec3 vN;` + MASK_GLSL + NOISE)
      .replace('#include <color_fragment>', `
        vec2 p=vP.xz;float big=vn(p*.045),mid=vn(p*.4+7.);
        if(min(min(texture2D(tMask,(p+vec2(.13,.13)+uMask.x)*uMask.y).r,texture2D(tMask,(p+vec2(-.13,.13)+uMask.x)*uMask.y).r),min(texture2D(tMask,(p+vec2(.13,-.13)+uMask.x)*uMask.y).r,texture2D(tMask,(p-.13+uMask.x)*uMask.y).r))>.5)discard;
        // Samme tekstur i to størrelser, så mønsteret ikke gjentar seg synlig.
        vec4 l=texture2D(tLum,p*.31)*.62+texture2D(tLum,p*.067+.4)*.38;
        float lr=texture2D(tLum,vec2(vP.x+vP.z,vP.y*1.4)*.2).b;
        vec3 dirt=mix(vec3(.30,.115,.05),vec3(.47,.215,.10),big*.6+mid*.4)*(.3+1.4*l.r);
        #ifdef PHOTO
        // To størrelser av hvert bilde, og en langsom lys/mørk-variasjon, skjuler at flisene gjentar seg.
        vec3 aS=mix(texture2D(tSoilA,p*.37).rgb,texture2D(tSoilA,p*.083+.4).rgb,.4);
        vec3 aG=mix(texture2D(tGrassA,p*.41).rgb,texture2D(tGrassA,p*.071+.2).rgb,.45);
        vec3 aR=texture2D(tRockA,vec2(vP.x+vP.z,vP.y*1.4)*.13).rgb;
        vec3 aV=texture2D(tGravA,p*.45).rgb;
        dirt=aS*vec3(1.25,1.0,.85)*(.7+.6*(big*.6+mid*.4));
        #endif
        dirt*=mix(vec3(1.),vec3(.55,.5,.5),clamp(vDeep.y*.16,0.,.8));
        vec3 packed=mix(vec3(.40,.25,.16),vec3(.50,.33,.21),big)*(.65+.7*l.r);
        #ifdef PHOTO
        packed=mix(aS,vec3(dot(aS,vec3(.34))),.45)*vec3(1.9,1.5,1.15)*(.85+.3*big);
        #endif
        dirt=mix(dirt,packed,vSplat.w*.8);
        vec3 stone=mix(vec3(.21,.20,.19),vec3(.30,.29,.27),big)*(.3+1.3*lr);
        vec3 grav=vec3(.52,.51,.49)*(.25+1.5*l.a);
        #ifdef PHOTO
        stone=mix(aR,vec3(dot(aR,vec3(.34))),.55)*(.75+.5*big);
        grav=aV*(.8+.3*mid);
        #endif
        dirt=mix(dirt,stone,vDeep.x);
        float gravAmt=smoothstep(.15,.6,vSplat.y+(l.r-.5)*.4);
        dirt=mix(dirt,grav,gravAmt);
        vec3 ore=mix(vec3(.01,.05,.32),vec3(.04,.22,.68),l.a)*(.5+l.r);
        dirt=mix(dirt,ore,smoothstep(.42,.62,vSplat.z*.75+l.r*.35+(mid-.5)*.2));
        vec3 grass=mix(vec3(.07,.20,.035),vec3(.19,.34,.07),big)*(.35+1.3*l.g);
        #ifdef PHOTO
        grass=aG*vec3(.62,1.05,.42)*(.7+.7*big);
        #endif
        grass=mix(grass,vec3(.33,.36,.12)*(.5+l.g),smoothstep(.6,.9,vn(p*.11+3.))*.45);
        float steep=smoothstep(.80,.64,normalize(vN).y);
        grass=mix(grass,stone,steep*smoothstep(.35,.6,lr+mid*.3));
        float edge=smoothstep(.40,.56,vSplat.x+(l.r-.5)*.7+(mid-.5)*.3);
        vec3 col=mix(dirt,grass,edge);
        col=mix(col,vec3(.50,.43,.31)*(.5+l.r),smoothstep(1.1,.2,vP.y+(mid-.5)*.5));
        col=mix(col,vec3(.86,.89,.93),smoothstep(66.,84.,vP.y+big*14.)*smoothstep(.5,.72,normalize(vN).y));
        diffuseColor.rgb=col;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
        #ifdef PHOTO
        vec2 bump=mix(mix(texture2D(tSoilN,p*.37).rg*2.-1.,texture2D(tGrassN,p*.41).rg*2.-1.,edge),texture2D(tGravN,p*.45).rg*2.-1.,gravAmt*(1.-edge))*1.5;
        #else
        vec4 nt=texture2D(tNrm,p*.31)*2.-1.;
        vec2 bump=mix(mix(nt.rg*1.2,nt.rg*.35,edge),nt.ba*1.4,gravAmt*(1.-edge));
        #endif
        bump*=(1.-vSplat.w*.5)*smoothstep(110.,15.,length(vViewPosition));
        normal=normalize(normal+(viewMatrix*vec4(bump.x,0.,bump.y,0.)).xyz);}`);
  };
  return m;
}

// Jorda som er skåret eller skjøvet. Samme farge og korn i flata og i klumpene som ligger på den, så de går i ett.
// SINK: der jorda er løs, tegnes flata så mye lavere enn volumet tilsier. Da stikker klumpene opp av den, i stedet for å drukne i en glatt flate.
export const SINK = .08;
export const SOIL = { uSoil: { value: new THREE.Vector3(1.75, 1.72, 1.66) } };
export const SOIL_GLSL = `
uniform vec3 uSoil;
float h31(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float n31(vec3 p){p+=200.;vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float grit(vec3 p){return n31(p*8.)*.55+n31(p*19.+5.)*.35+n31(p*43.)*.35;}
vec3 soilC(vec3 p,float wet,float ore,float gr){float a=n31(p*1.7),b=n31(p*7.)*.6+n31(p*23.)*.4,k=a*.55+b*.6;vec3 c=mix(vec3(.105,.052,.026),vec3(.205,.112,.060),k);
 c=mix(c,mix(vec3(.20,.20,.19),vec3(.42,.41,.39),k),gr);c=mix(c,mix(vec3(.012,.05,.26),vec3(.04,.19,.60),k),ore);return c*uSoil*mix(1.,.52,wet);}`;
// Materialet til det fine terrenget: spillets egen bakke der ingenting er rørt, og jord der det er jobbet. Derfor er det ingen skjøt mot gresset rundt.
// win: arbeidsvinduet, som henter høydene fra kart som fylles hvert bilde. Ellers er det en flis som ligger i ro.
export const FINE = { land: null, tex: null, all: [] };
export function fineMaterial(win) {
  const m = groundMaterial(FINE.tex), first = m.onBeforeCompile; m.photo = FINE.land.photo; m.customProgramCacheKey = () => win ? 'fin-vindu' : 'fin-flis'; m.defines = { ...FINE.land.defines };
  m.onBeforeCompile = s => {
    first(s); Object.assign(s.uniforms, SOIL, win ?? {});
    const rep = (k, a, b) => { if (!s[k].includes(a)) throw new Error('fineMaterial: ' + a); s[k] = s[k].replace(a, () => b); };
    if (win) {
      rep('vertexShader', 'attribute vec4 splat;attribute vec2 deep;', WIN_GLSL + 'varying vec4 vFin;');
      rep('vertexShader', '#include <beginnormal_vertex>', WIN_NORMAL);
      rep('vertexShader', '#include <begin_vertex>\nvSplat=splat;vDeep=deep;vP=position;vN=normal;', 'vec3 transformed=vec3(wp.x,hAt(wp)-skirt,wp.y);vSplat=texture2D(tC,(wp-uB)/18.);vDeep=vec2(0.);vP=transformed;vN=objectNormal;{vec4 b=texture2D(tB,(wp-uB)/18.);float l=live(wp),k=smoothstep(.04,.085,l);vFin=vec4(max(b.g,k*(1.+smoothstep(.004,.1,l))),mix(b.ba,uLive,k),0.);}');
      rep('fragmentShader', 'if(min(min(texture2D(tMask,(p+vec2(.13,.13)+uMask.x)*uMask.y).r,texture2D(tMask,(p+vec2(-.13,.13)+uMask.x)*uMask.y).r),min(texture2D(tMask,(p+vec2(.13,-.13)+uMask.x)*uMask.y).r,texture2D(tMask,(p-.13+uMask.x)*uMask.y).r))>.5)discard;', 'if(texture2D(tMask,(p+uMask.x)*uMask.y).r<.2)discard;');
    } else {
      rep('vertexShader', 'attribute vec2 deep;', 'attribute vec2 deep;attribute vec4 fin;varying vec4 vFin;'); rep('vertexShader', 'vSplat=splat;', 'vSplat=splat;vFin=fin;');
      rep('fragmentShader', 'if(min(min(texture2D(tMask,(p+vec2(.13,.13)+uMask.x)*uMask.y).r,texture2D(tMask,(p+vec2(-.13,.13)+uMask.x)*uMask.y).r),min(texture2D(tMask,(p+vec2(.13,-.13)+uMask.x)*uMask.y).r,texture2D(tMask,(p-.13+uMask.x)*uMask.y).r))>.5)discard;', '');
    }
    rep('fragmentShader', 'uniform sampler2D tLum', 'varying vec4 vFin;\nuniform sampler2D tLum'); rep('fragmentShader', MASK_GLSL, MASK_GLSL + SOIL_GLSL);
    rep('fragmentShader', 'grass=mix(grass,stone,steep*smoothstep(.35,.6,lr+mid*.3));', '');      // en bratt kant i utgravd jord er jord, ikke fjell
    rep('fragmentShader', 'diffuseColor.rgb=col;', `float fT=clamp(vFin.x,0.,1.),fL=clamp(vFin.x-1.,0.,1.),bare=smoothstep(.25,.6,fT+(vn(p*6.)*.6+vn(p*17.)*.4-.5)*.7*(1.-fT*.5));
        if(bare>0.)col=mix(col,mix(soilC(vP,.8,vFin.y,vFin.z),soilC(vP,.25*(1.-fL),vFin.y,vFin.z),smoothstep(0.,.5,fL)),bare);
        diffuseColor.rgb=col;`);
    rep('fragmentShader', 'normal=normalize(normal+(viewMatrix*vec4(bump.x,0.,bump.y,0.)).xyz);}', `normal=normalize(normal+(viewMatrix*vec4(bump.x,0.,bump.y,0.)).xyz*(1.-bare));
        float far=smoothstep(45.,18.,length(vViewPosition));if(bare>0.&&far>0.){vec2 e=vec2(.012,0.);float c0=grit(vP);vec3 g=vec3(grit(vP+e.xyy)-c0,grit(vP+e.yxy)-c0,grit(vP+e.yyx)-c0);
        normal=normalize(normal-(viewMatrix*vec4(g,0.)).xyz/.012*mix(.008,.009,fL)*2.2*bare*far);diffuseColor.rgb*=mix(1.,.80+.27*smoothstep(.35,1.05,c0),bare*far)*mix(1.,.82,fL*bare);}}`);
  };
  FINE.all.push(m); return m;
}
const WIN_GLSL = 'uniform sampler2D tB,tS,tC;uniform vec2 uB,uLive;float live(vec2 w){return texture2D(tS,(w-uB)/18.).r;}float hAt(vec2 w){vec4 b=texture2D(tB,(w-uB)/18.);float l=live(w);return b.r+l+.015-'+SINK.toFixed(3)+'*max(clamp(b.g-1.,0.,1.),smoothstep(.02,.12,l));}';
const WIN_NORMAL = 'vec2 pc=clamp(position.xz,0.,18.),wp=pc+uB;float skirt=distance(pc,position.xz)>.001?1.2:0.;float nE=.0625;vec3 objectNormal=normalize(vec3(hAt(wp-vec2(nE,0.))-hAt(wp+vec2(nE,0.)),2.*nE,hAt(wp-vec2(0.,nE))-hAt(wp+vec2(0.,nE))));';
export function winDepth(win) {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.onBeforeCompile = s => {
    Object.assign(s.uniforms, MASK, win);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;' + WIN_GLSL).replace('#include <begin_vertex>', 'vec2 wq=clamp(position.xz,0.,18.)+uB;vec3 transformed=vec3(wq.x,hAt(wq),wq.y);vP=transformed;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;' + MASK_GLSL).replace('void main() {', 'void main() {\nif(texture2D(tMask,(vP.xz+uMask.x)*uMask.y).r<.2)discard;');
  };
  return d;
}

export class Landscape {
  constructor(scene, terrain, tex) {
    this.t = terrain;
    const geo = this.geo = new THREE.BufferGeometry(), count = N * N;
    const attr = (name, size) => {
      const a = new THREE.BufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a); return a;
    };
    this.attrs = [attr('position', 3), attr('normal', 3), attr('splat', 4), attr('deep', 2)];
    // Bakken deles i biter som deler data, så det som er utenfor bildet slipper å tegnes.
    const mat = this.material = groundMaterial(tex), chunk = 40; FINE.land = mat; FINE.tex = tex;
    for (let cz = 0; cz < N - 1; cz += chunk) for (let cx = 0; cx < N - 1; cx += chunk) {
      const idx = new Uint32Array(chunk * chunk * 6); let k = 0;
      for (let z = cz; z < cz + chunk; z++) for (let x = cx; x < cx + chunk; x++) {
        const a = z * N + x;
        idx.set([a, a + N, a + 1, a + 1, a + N, a + N + 1], k); k += 6;
      }
      const g = new THREE.BufferGeometry(); for (const n in geo.attributes) g.setAttribute(n, geo.attributes[n]);
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3((cx + chunk / 2) * CELL - HALF, 20, (cz + chunk / 2) * CELL - HALF), 45);
      const m = new THREE.Mesh(g, mat); m.receiveShadow = m.castShadow = true; m.customDepthMaterial = groundDepth(); scene.add(m);
    }
    scene.add(this.outside(), this.water());
    terrain.dirty = { x0: 0, x1: N - 1, z0: 0, z1: N - 1 };
    this.update();
  }
  // Oppdaterer bare rektangelet som er endret siden sist.
  update(onCell) {
    const t = this.t, d = t.dirty;
    if (d.x1 < 0) return;
    const x0 = Math.max(0, d.x0 - 1), x1 = Math.min(N - 1, d.x1 + 1), z0 = Math.max(0, d.z0 - 1), z1 = Math.min(N - 1, d.z1 + 1);
    const [P, Q, S, D] = this.attrs.map(a => a.array);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const i = z * N + x, h = t.heightAt(i);
      const l = t.heightAt(x ? i - 1 : i), r = t.heightAt(x < N - 1 ? i + 1 : i);
      const u = t.heightAt(z ? i - N : i), w = t.heightAt(z < N - 1 ? i + N : i);
      const nx = l - r, nz = u - w, ny = 2 * CELL, len = Math.hypot(nx, ny, nz);
      P[i * 3] = x * CELL - HALF; P[i * 3 + 1] = h; P[i * 3 + 2] = z * CELL - HALF;
      Q[i * 3] = nx / len; Q[i * 3 + 1] = ny / len; Q[i * 3 + 2] = nz / len;
      const lo = clamp(t.loose[i] * 8, 0, 1);
      S[i * 4] = t.grass[i]; S[i * 4 + 1] = t.gravel[i] * lo; S[i * 4 + 3] = t.pack[i];
      S[i * 4 + 2] = lo > .3 ? t.ore[i] : t.grass[i] > .5 ? 0 : t.oreHere(i);
      D[i * 2] = lo < .3 ? clamp((t.rock[i] - t.soil[i]) * 3, 0, 1) : 0;
      D[i * 2 + 1] = lo > .5 ? 0 : t.first[i] - h;
      if (onCell) onCell(i, h);
    }
    for (const a of this.attrs) {
      a.addUpdateRange(z0 * N * a.itemSize, (z1 - z0 + 1) * N * a.itemSize); a.needsUpdate = true;
    }
    t.clean();
  }
  outside() {
    const size = 2400, seg = size / COARSE, g = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
    const p = g.attributes.position, n = p.count, splat = new Float32Array(n * 4), deep = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const x = p.getX(i), z = p.getZ(i), inside = Math.max(Math.abs(x), Math.abs(z)) < HALF - 1;
      p.setY(i, inside ? -40 : landHeight(x, z)); splat[i * 4] = 1;
    }
    g.setAttribute('splat', new THREE.BufferAttribute(splat, 4)); g.setAttribute('deep', new THREE.BufferAttribute(deep, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.material); m.receiveShadow = true;
    return m;
  }
  // Vannet får småbølger som speiler himmelen.
  water() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x16505f, roughness: .06, metalness: .1, transparent: true, opacity: .9 });
    this.waterT = { value: 0 };
    mat.onBeforeCompile = s => {
      s.uniforms.uT = this.waterT;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT;varying vec3 vW;').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Vannet tegnes ikke inne på det gravbare kartet, bortsett fra ved innsjøen i hjørnet. Ellers ville en grop dypere enn vannflaten se ut som den var full av vann.
        if(abs(vW.x)<${HALF.toFixed(1)}&&abs(vW.z)<${HALF.toFixed(1)}&&distance(vW.xz,vec2(${(-HALF).toFixed(1)},${HALF.toFixed(1)}))>48.)discard;
        {vec2 wv=vec2(sin(vW.x*.9+uT*1.3)+sin(vW.z*1.7-uT)+sin((vW.x+vW.z)*3.1+uT*2.),cos(vW.z*1.1+uT*1.1)+cos(vW.x*2.3+uT*.7)+cos((vW.x-vW.z)*2.7-uT*1.6))*.03;
        normal=normalize(normal+(viewMatrix*vec4(wv.x,0.,wv.y,0.)).xyz);}`);
    };
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), mat);
    m.receiveShadow = true; return m;
  }
}

export function makeSky(scene, sunDir) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: sunDir }, time: { value: 0 }, day: { value: 1 } },
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 sun;uniform float time,day;${NOISE}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.);
      vec3 c=mix(vec3(.66,.79,.88),vec3(.13,.36,.72),pow(smoothstep(0.,.62,y),.7));
      float s=max(dot(v,sun),0.);c+=vec3(1.,.82,.55)*(pow(s,420.)*2.+pow(s,9.)*.16);
      vec2 q=v.xz/(y+.13)*vec2(.9,2.1)+time*.004;
      float n=vn(q)*.5+vn(q*2.3)*.28+vn(q*5.1)*.14+vn(q*11.)*.08;
      c=mix(c,vec3(1.,.985,.96),smoothstep(.54,.74,n)*smoothstep(.02,.2,y)*.85);
      c=mix(vec3(.30,.27,.20),c,smoothstep(-.12,0.,v.y));
      // Natt: mørk himmel med stjerner, og sola blir til en blek måne.
      float star=step(.9975,h21(floor(v.xz/(abs(v.y)+.25)*190.)))*smoothstep(.04,.3,v.y);
      c=mix(vec3(.008,.014,.032)+star*.7+vec3(.7,.78,1.)*pow(s,260.)*1.4,c,day);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      }` });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), mat);
  m.frustumCulled = false; m.renderOrder = -1; scene.add(m);
  return m;
}
