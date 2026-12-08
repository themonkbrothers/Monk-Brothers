import{A as e,F as t,I as n,M as r,O as i,S as a,T as o,_ as s,a as c,b as l,c as u,d,f,h as p,i as m,k as h,m as g,o as _,p as v,r as y,s as b,t as x,u as S,v as C,w,x as T,y as E}from"./three.module-CCDTxizt.js";var D=class extends h{constructor(){super(),this.name=`RoomEnvironment`,this.position.y=-3.5;let e=new y;e.deleteAttribute(`uv`);let t=new l({side:1}),n=new l,r=new o(0xffffff,900,28,2);r.position.set(.418,16.199,.3),this.add(r);let i=new s(e,t);i.position.set(-.757,13.219,.717),i.scale.set(31.713,28.305,28.591),this.add(i);let a=new f(e,n,6),c=new T;c.position.set(-10.906,2.009,1.846),c.rotation.set(0,-.195,0),c.scale.set(2.328,7.905,4.651),c.updateMatrix(),a.setMatrixAt(0,c.matrix),c.position.set(-5.607,-.754,-.758),c.rotation.set(0,.994,0),c.scale.set(1.97,1.534,3.955),c.updateMatrix(),a.setMatrixAt(1,c.matrix),c.position.set(6.167,.857,7.803),c.rotation.set(0,.561,0),c.scale.set(3.927,6.285,3.687),c.updateMatrix(),a.setMatrixAt(2,c.matrix),c.position.set(-2.017,.018,6.124),c.rotation.set(0,.333,0),c.scale.set(2.002,4.566,2.064),c.updateMatrix(),a.setMatrixAt(3,c.matrix),c.position.set(2.291,-.756,-2.621),c.rotation.set(0,-.286,0),c.scale.set(1.546,1.552,1.496),c.updateMatrix(),a.setMatrixAt(4,c.matrix),c.position.set(-2.193,-.369,-5.547),c.rotation.set(0,.516,0),c.scale.set(3.875,3.487,2.986),c.updateMatrix(),a.setMatrixAt(5,c.matrix),this.add(a);let u=new s(e,O(50));u.position.set(-16.116,14.37,8.208),u.scale.set(.1,2.428,2.739),this.add(u);let d=new s(e,O(50));d.position.set(-16.109,18.021,-8.207),d.scale.set(.1,2.425,2.751),this.add(d);let p=new s(e,O(17));p.position.set(14.904,12.198,-1.832),p.scale.set(.15,4.265,6.331),this.add(p);let m=new s(e,O(43));m.position.set(-.462,8.89,14.52),m.scale.set(4.38,5.441,.088),this.add(m);let h=new s(e,O(20));h.position.set(3.235,11.486,-12.541),h.scale.set(2.5,2,.1),this.add(h);let g=new s(e,O(100));g.position.set(0,20,0),g.scale.set(1,.1,1),this.add(g)}dispose(){let e=new Set;this.traverse(t=>{t.isMesh&&(e.add(t.geometry),e.add(t.material))});for(let t of e)t.dispose()}};function O(e){return new E({color:0,emissive:0xffffff,emissiveIntensity:e})}var k=2.6,A=matchMedia(`(max-width: 760px)`).matches,j=(e,t=!1)=>`img/tee3d/${e}${A&&!t?`-sm`:``}.webp`,M=(e,t)=>`${e}-${t}`,N=`model/tee.bin`,P=`model/tee-raw.bin`,F=`img/tee3d/fabric.json`,I=.55;function L(e){return new Promise((t,n)=>{let r=new Image;r.decoding=`async`,r.onload=()=>t(r),r.onerror=()=>n(Error(`tee prints failed: `+e)),r.src=e})}var R=e=>fetch(e).then(t=>{if(!t.ok)throw Error(`${e}: ${t.status}`);return t});async function z(){if(typeof DecompressionStream>`u`)return(await R(P)).arrayBuffer();let e=new Uint8Array(await(await R(N)).arrayBuffer());return e[0]!==31||e[1]!==139?e.buffer:new Response(new Blob([e]).stream().pipeThrough(new DecompressionStream(`gzip`))).arrayBuffer()}var B=null;function V(){return B??(B=z().then(e=>{let t=new DataView(e).getUint32(0,!0),n=JSON.parse(new TextDecoder().decode(new Uint8Array(e,4,t))),r=n.vertices,i=4+t,a=new Uint16Array(e,i,r*3);i+=r*6;let o=new Float32Array(r*3),{lo:s,hi:l}=n,u=(l[0]-s[0])/65535,d=(l[1]-s[1])/65535,f=(l[2]-s[2])/65535;for(let e=0,t=0,n=0,i=0;e<r;e++)t=t+a[3*e]&65535,n=n+a[3*e+1]&65535,i=i+a[3*e+2]&65535,o[3*e]=s[0]+t*u,o[3*e+1]=s[1]+n*d,o[3*e+2]=s[2]+i*f;let p=new Int8Array(e,i,r*4);i+=r*4;let h=new Uint8Array(e,i,r*4);i+=r*4,i+=(4-i%4)%4;let _=n.indices,y=r>=65536,b=y?new Uint32Array(e,i,_):new Uint16Array(e,i,_),x=y?new Uint32Array(_):new Uint16Array(_);for(let e=0,t=0;e<_;e++)t=y?t+b[e]>>>0:t+b[e]&65535,x[e]=t;let S=new c;return S.setAttribute(`position`,new m(o,3)),S.setAttribute(`normal`,new g(new v(p,4),3,0,!0)),S.setAttribute(`aExtra`,new m(h,4,!0)),S.setIndex(new m(x,1)),S.computeBoundingSphere(),{geo:S,meta:n}})),B}var H=null,U=()=>H??(H=R(F).then(e=>e.json()));function W(t,r){let i=new n(1024,512,{minFilter:p,magFilter:p,generateMipmaps:!1,depthBuffer:!0}),o=new e({uniforms:{uFlip:{value:1}},vertexShader:`
      uniform float uFlip;
      varying float vZ;
      void main() {
        vec3 p = position;
        p.z *= uFlip;
        vZ = p.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,fragmentShader:`
      varying float vZ;
      void main() { gl_FragColor = vec4((vZ + ${I.toFixed(2)}) / ${(2*I).toFixed(2)}, 0.0, 0.0, 1.0); }`,side:2}),c=new h,l=new s(r,o);l.frustumCulled=!1,c.add(l);let u=k/2,d=new a(-1.3,u,u,-1.3,.1,10);d.position.z=5;let f=t.getRenderTarget(),m=t.autoClear,g=t.getClearColor(new b),_=t.getClearAlpha();t.autoClear=!1,t.setClearColor(0,0),t.setRenderTarget(i),t.clear();for(let[e,n]of[[0,1],[512,-1]])i.viewport.set(e,0,512,512),t.setRenderTarget(i),o.uniforms.uFlip.value=n,t.render(c,d);return t.setRenderTarget(f),t.setClearColor(g,_),t.autoClear=m,o.dispose(),i.texture}function G(e){e.add(new d(`#fff6ee`,`#2a2018`,.3));for(let[t,n,r,i,a]of[[`#fff3e6`,1.9,2.4,3,3.8],[`#ff7a2e`,.9,-3.4,1.4,-3]]){let o=new u(t,n);o.position.set(r,i,a),e.add(o)}}function K(){let e=document.createElement(`canvas`);e.width=256,e.height=64;let t=e.getContext(`2d`),n=t.createRadialGradient(128,32,4,128,32,128);n.addColorStop(0,`rgba(0,0,0,.8)`),n.addColorStop(1,`rgba(0,0,0,0)`),t.setTransform(1,0,0,.25,0,24),t.fillStyle=n,t.fillRect(0,0,256,256);let r=new s(new w(3.2,.8),new C({map:new _(e),transparent:!0,depthWrite:!1,opacity:.55}));return r.rotation.x=-Math.PI/2,r.position.y=-1.42,r}var q=`
attribute vec4 aExtra;
varying vec4 vExtra;
varying vec3 vObj;
varying vec3 vObjN;
`,J=`
uniform sampler2D uPhoto;
uniform sampler2D uDepth;
uniform vec3 uFabric;
uniform vec3 uLift;
uniform vec3 uSheen;
uniform float uHasPhoto;
uniform float uHem;
uniform vec4 uCuff;
uniform vec4 uNeck;
varying vec4 vExtra;
varying vec3 vObj;
varying vec3 vObjN;

float teeHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float teeNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(teeHash(i), teeHash(i + vec3(1, 0, 0)), f.x), mix(teeHash(i + vec3(0, 1, 0)), teeHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(teeHash(i + vec3(0, 0, 1)), teeHash(i + vec3(1, 0, 1)), f.x), mix(teeHash(i + vec3(0, 1, 1)), teeHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// a thin line at distance d (model units), antialiased; w = half width
float teeLine(float d, float w) {
  float aa = max(fwidth(d), 1e-5);
  return 1.0 - smoothstep(w - aa, w + aa, abs(d));
}
// stitches: a dashed line
float teeStitch(float d, float along, float w) {
  float q = along / 0.011;
  float dash = smoothstep(0.15, 0.3, fract(q)) * (1.0 - smoothstep(0.75, 0.9, fract(q)));
  dash = mix(dash, 0.55, clamp(fwidth(q) * 2.0 - 0.5, 0.0, 1.0));
  return teeLine(d, w) * dash;
}
vec3 teePerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection) {
  vec3 vSigmaX = normalize(dFdx(surf_pos.xyz));
  vec3 vSigmaY = normalize(dFdy(surf_pos.xyz));
  vec3 vN = surf_norm;
  vec3 R1 = cross(vSigmaY, vN);
  vec3 R2 = cross(vN, vSigmaX);
  float fDet = dot(vSigmaX, R1) * faceDirection;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surf_norm - vGrad);
}
`,Y=`
vec2 teeDetail(vec3 p, float part) {
  float ax = abs(p.x);
  float body = 1.0 - step(0.5, part);
  float collar = step(1.5, part);
  // cotton slub: a soft, uneven tone
  float tint = 1.0 + (teeNoise(p * vec3(70.0, 16.0, 70.0)) - 0.5) * 0.06 + (teeNoise(p * 8.0) - 0.5) * 0.05;
  // collar ribs, across the band
  float rq = atan(p.x, p.z - uNeck.z) * 0.2 / 0.0105;
  float rfade = 1.0 - smoothstep(0.3, 0.8, fwidth(rq));
  float rib = (0.5 + 0.5 * cos(6.2831853 * rq)) * rfade;
  float seam = 0.0, stitch = 0.0;
  // hem: a double-needle row above the turned-up hem
  float hy = p.y - uHem;
  stitch += teeStitch(hy - 0.052, p.x + p.z, 0.0011) + teeStitch(hy - 0.072, p.x + p.z, 0.0011);
  seam += teeLine(hy - 0.08, 0.0018) * 0.5;
  // cuffs: the same, measured along the sleeve
  vec2 q = vec2(ax - uCuff.x, p.y - uCuff.y);
  float along = dot(q, uCuff.zw);
  float sl = smoothstep(0.55, 0.62, ax) * step(-0.25, p.y);
  float around = dot(q, vec2(-uCuff.w, uCuff.z)) + p.z;
  stitch += sl * (teeStitch(along + 0.05, around, 0.0011) + teeStitch(along + 0.068, around, 0.0011));
  seam += sl * teeLine(along + 0.076, 0.0018) * 0.5;
  // drop-shoulder armhole seam: a closed curve around where the sleeve is set in
  float xs = 0.655 + 0.085 * smoothstep(0.0, 0.92, p.y);
  float arm = step(-0.06, p.y) * step(p.y, 0.98);
  seam += arm * teeLine(ax - xs, 0.0022);
  stitch += arm * teeStitch(ax - xs + 0.006, p.y + p.z, 0.001);
  // shoulder seam along the top, a little toward the back
  seam += smoothstep(0.86, 0.95, p.y) * step(ax, xs) * smoothstep(0.18, 0.26, ax) * teeLine(p.z + 0.03, 0.0022);
  // side seams from the armpit to the hem
  seam += step(p.y, -0.02) * smoothstep(0.5, 0.58, ax) * teeLine(p.z + 0.005, 0.002);
  seam *= body;
  stitch *= body;
  float h = -seam * 1.4 + stitch * 0.7 + collar * (rib - 0.5) * 0.9;
  tint *= (1.0 - seam * 0.22 - stitch * 0.08) * (1.0 - collar * 0.12 * (rfade - rib));
  return vec2(h, tint);
}
`,X=`
vec3 teeN = normalize(vObjN);
float teeOut = gl_FrontFacing ? 1.0 : 0.0;
vec3 teeNV = teeN * (teeOut * 2.0 - 1.0); // the side of the cloth this fragment shows
float teePart = floor(vExtra.b * 255.0 + 0.5);
vec2 teeD = teeDetail(vObj, teePart);
vec2 teeUV = vObj.xy / ${k.toFixed(2)} + 0.5;
vec2 teeUF = vec2(teeUV.x * 0.5, teeUV.y);
vec2 teeUB = teeUF + vec2(0.5, 0.0);
float teeDF = texture2D(uDepth, teeUF).r * ${(2*I).toFixed(2)} - ${I.toFixed(2)};
float teeDB = ${I.toFixed(2)} - texture2D(uDepth, teeUB).r * ${(2*I).toFixed(2)};
float teeVF = smoothstep(0.045, 0.02, teeDF - vObj.z);
float teeVB = smoothstep(0.045, 0.02, vObj.z - teeDB);
float teeWF = smoothstep(-0.15, 0.15, teeNV.z);
vec4 teePF = texture2D(uPhoto, teeUF);
vec4 teePB = texture2D(uPhoto, teeUB);
float teeAF = teePF.a * teeVF * teeWF;
float teeAB = teePB.a * teeVB * (1.0 - teeWF);
// inside the shirt only the neck is in the photos (the label, the inside of the back);
// the hem and cuff rims are too thin to project onto
float teeIn = max(teeOut, step(0.85, vObj.y));
float teeRim = step(0.5, teePart) * (1.0 - step(1.5, teePart));
float teeW = clamp(teeAF + teeAB, 0.0, 1.0) * smoothstep(0.26, 0.6, abs(teeNV.z)) * teeIn * (1.0 - teeRim) * uHasPhoto;
vec3 teePhoto = (teePF.rgb * teeAF + teePB.rgb * teeAB) / max(teeAF + teeAB, 1e-4);
teePhoto += uLift * (1.0 - teePhoto);
vec3 teePlain = uFabric * teeD.y * mix(0.8, 1.0, teeOut);
diffuseColor.rgb = mix(teePlain, teePhoto, teeW);
`;function Z(e){let n={uPhoto:{value:null},uDepth:{value:null},uFabric:{value:new b(`#222`)},uLift:{value:new b(0,0,0)},uSheen:{value:new b(0,0,0)},uHasPhoto:{value:0},uHem:{value:-1.218},uCuff:{value:new t(.885,.045,.506,-.863)},uNeck:{value:new t(.345,.25,-.02,0)}},r=new l({color:`#ffffff`,roughness:.92,metalness:0,side:2,envMap:e,envMapIntensity:.6});return r.onBeforeCompile=e=>{Object.assign(e.uniforms,n),e.vertexShader=e.vertexShader.replace(`#include <common>`,`#include <common>
`+q).replace(`#include <begin_vertex>`,`#include <begin_vertex>
vObj = position;
vObjN = objectNormal;
vExtra = aExtra;`),e.fragmentShader=e.fragmentShader.replace(`#include <common>`,`#include <common>
`+J+Y).replace(`#include <map_fragment>`,`#include <map_fragment>
`+X).replace(`#include <normal_fragment_maps>`,`#include <normal_fragment_maps>
        {
          float teeH = teeD.x * 0.0011 * (1.0 - teeW);
          normal = teePerturb(-vViewPosition, normal, vec2(dFdx(teeH), dFdy(teeH)), faceDirection);
        }`).replace(`#include <aomap_fragment>`,`#include <aomap_fragment>
        {
          // baked occlusion outside; inside, the light that gets in through the openings. The photo
          // already carries its own fine shading, so it takes only part of it.
          float teeAo = mix(vExtra.g, vExtra.r, teeOut);
          teeAo = mix(teeAo, 1.0, 0.45 * teeW);
          reflectedLight.indirectDiffuse *= teeAo;
          reflectedLight.indirectSpecular *= teeAo;
          reflectedLight.directDiffuse *= mix(vExtra.g * 0.6, mix(1.0, teeAo, 0.55), teeOut);
          reflectedLight.directSpecular *= teeAo * teeOut;
          // the fuzz of cotton: a pale veil toward the silhouette
          float teeFv = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          reflectedLight.indirectSpecular += uSheen * (teeFv * teeFv * teeFv) * teeAo * teeOut;
        }`)},r.customProgramCacheKey=()=>`monk-tee-2`,{material:r,uniforms:n}}function Q(e,{sharp:t=[]}={}){e.toneMapping=7,e.toneMappingExposure=1;let n=Math.min(8,e.capabilities.getMaxAnisotropy()),a=new x(e),o=new D,l=a.fromScene(o,.04).texture;o.dispose?.(),a.dispose();let{material:u,uniforms:d}=Z(l),f=new s(new c,u),p=new S;p.add(f);let m=new Map,h=null,g=V().then(({geo:t,meta:n})=>{f.geometry=t,d.uDepth.value=W(e,t),d.uHem.value=n.hemY,d.uCuff.value.set(...n.cuff),d.uNeck.value.set(n.neck.rx,n.neck.rz,n.neck.zc,0)});function _(a){return m.has(a)||m.set(a,Promise.all([L(j(a,t.includes(a))),U(),g]).then(([t,o])=>{let s=new r(t);s.colorSpace=i,s.anisotropy=n,s.needsUpdate=!0,e.initTexture(s);let c=new b().setRGB(...(o[a]||[40,40,40]).map(e=>e/255),i),l=c.r*.2126+c.g*.7152+c.b*.0722,u=c.clone();return l<.028&&c.multiplyScalar(.028/Math.max(l,1e-4)),{tex:s,fabric:c,lift:c.clone().sub(u)}})),m.get(a)}function v(e){if(e===h)return!0;let t=m.get(e);if(!t||!t.done)return!1;let n=t.done;d.uPhoto.value=n.tex,d.uHasPhoto.value=1,d.uFabric.value.copy(n.fabric),d.uLift.value.copy(n.lift);let r=n.fabric.r*.2126+n.fabric.g*.7152+n.fabric.b*.0722;return d.uSheen.value.copy(n.fabric).lerp(new b(1,1,1),.5).multiplyScalar(.3-.18*Math.min(1,r*2)),h=e,!0}async function y(e){let t=_(e);t.done=await t,v(e)}function C(e){return Promise.all(e.map(e=>_(e).then(t=>(m.get(e).done=t,t))))}return{group:p,mesh:f,material:u,load:_,show:y,showNow:v,preload:C,fabricOf:e=>m.get(e)?.done?.fabric,warm:(t,n)=>e.extensions.has(`KHR_parallel_shader_compile`)?e.compileAsync(t,n).catch(()=>{}):Promise.resolve(),shown:()=>h}}export{K as i,Q as n,M as r,G as t};