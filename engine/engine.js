(function(){
"use strict";
const glc = document.getElementById('gl');
const gl = glc.getContext('webgl',{antialias:false,alpha:false,preserveDrawingBuffer:false});
if(!gl){
  document.getElementById('err').style.display='flex';
  if(/^https?:$/.test(location.protocol))   // сообщить серверу показа: в OBS иначе видно только чёрный экран
    fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({deck:decodeURIComponent(String(location.pathname||'').split('/').pop()||''),error:'WebGL недоступен'})}).catch(()=>{});
  return;
}
const $ = id => document.getElementById(id);
const N = SLIDES.length;

/* ---------- шейдеры ---------- */
const VS = `attribute vec2 p;varying vec2 vUv;void main(){vUv=p;gl_Position=vec4(p,0.,1.);}`;
const FS = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTex, uSky, uAnim;
uniform float uSkyOn, uAnimOn;
uniform float uTime, uAng, uFlat, uTilt, uHw, uBandAmt, uWarm, uDensity;
uniform vec3 uBg, uBand;
uniform sampler2D uPan; uniform float uPanOn; uniform vec4 uPanAz, uPanAl, uPanHw, uPanTl;   // вставки на куполе (до 4)
const float PI = 3.14159265;
float hash13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 hash33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
vec3 stars(vec3 d, float scale, float size, float seed){
  vec3 p = d*scale*uDensity;
  vec3 id = floor(p);
  vec3 c = hash33(id+seed)*.4+.3;
  float dist = length(fract(p)-c);
  float b = hash13(id+seed+7.3);
  float present = step(.55, hash13(id+seed+3.1));
  float tw = .75+.25*sin(uTime*(1.+b*3.)+b*60.);
  float s = smoothstep(size, 0., dist)*present*tw*(.35+.65*b);
  vec3 tint = mix(mix(vec3(.65,.78,1.), vec3(1.,.86,.68), hash13(id+seed+9.9)), vec3(1.,.86,.68), uWarm*.6);
  return tint*s*1.6;
}
// вставка: экран 4:3 с центром на tl от зенита, повёрнутый вокруг зенита на az (az > 0 — вправо), hw — тангенс полуширины;
// атлас 2×2, slot — номер клетки (0, 1 — верхний ряд)
vec4 panelAt(vec3 d, float az, float tl, float hw, float slot){
  float c = cos(az), s = sin(az);
  vec3 dl = vec3(c*d.x + s*d.y, -s*d.x + c*d.y, d.z);
  vec3 f = vec3(0., -sin(tl), cos(tl)), up = vec3(0., cos(tl), sin(tl));
  float t = dot(dl, f); if(t < .05) return vec4(0.);
  vec3 pp = dl/t; vec2 uv = vec2(pp.x/hw, dot(pp,up)/(hw*.75))*.5 + .5;
  if(uv.x <= 0. || uv.x >= 1. || uv.y <= 0. || uv.y >= 1.) return vec4(0.);
  float col = mod(slot, 2.), row = floor(slot/2.);
  return texture2D(uPan, vec2((col + uv.x)/2., (1. - row + uv.y)/2.));
}
void main(){
  vec2 q = vUv; float r = length(q); vec3 d;
  float a = uTilt;
  vec3 f  = vec3(0., -sin(a), cos(a));
  vec3 up = vec3(0.,  cos(a), sin(a));
  vec3 rt = vec3(1., 0., 0.);
  if(uFlat > .5){
    float k = tan(radians(50.));
    d = normalize(f + rt*q.x*k + up*q.y*k);
  } else {
    if(r > 1.0){ gl_FragColor = vec4(0.,0.,0.,1.); return; }
    float th = r*PI*.5;                       // 180° fisheye, равнодистантная
    float ph = atan(q.y, q.x);
    d = vec3(sin(th)*cos(ph), sin(th)*sin(ph), cos(th));
  }
  float cs = cos(uAng), sn = sin(uAng);
  vec3 dr = vec3(cs*d.x - sn*d.y, sn*d.x + cs*d.y, d.z);
  vec3 col = uBg * (1. + 1.6*(1.-d.z));
  vec3 axis = normalize(vec3(.35,.25,.9));
  float band = exp(-pow(dot(dr,axis)*3.2, 2.));
  float n = .5+.5*sin(dot(dr,vec3(9.,6.,11.))+sin(dot(dr,vec3(4.,13.,3.))*2.));
  col += uBand*band*(.25+.5*n)*uBandAmt;
  col += stars(dr, 38., .16, 1.);
  col += stars(dr, 90., .14, 11.) * .9;
  col += stars(dr, 210., .13, 23.) * .8;
  if((uSkyOn > .5 || uAnimOn > .5) && d.z > -.02){
    float sth = acos(clamp(d.z,-1.,1.)), sph = atan(d.y, d.x);
    vec2 duv = vec2(cos(sph), sin(sph))*(sth/(PI*.5))*.5 + .5;   // координаты domemaster
    if(uSkyOn > .5){ vec4 sk = texture2D(uSky, duv); col = mix(col, sk.rgb, sk.a); }    // картинка неба (sky)
    if(uAnimOn > .5){ vec4 an = texture2D(uAnim, duv); col = col*(1.-an.a) + an.rgb; } // анимация на куполе (премультипл.)
  }
  if(uPanOn > .5){
    if(uPanAl.x > 0.){ vec4 p = panelAt(d,uPanAz.x,uPanTl.x,uPanHw.x,0.); col = mix(col, p.rgb, p.a*uPanAl.x); }
    if(uPanAl.y > 0.){ vec4 p = panelAt(d,uPanAz.y,uPanTl.y,uPanHw.y,1.); col = mix(col, p.rgb, p.a*uPanAl.y); }
    if(uPanAl.z > 0.){ vec4 p = panelAt(d,uPanAz.z,uPanTl.z,uPanHw.z,2.); col = mix(col, p.rgb, p.a*uPanAl.z); }
    if(uPanAl.w > 0.){ vec4 p = panelAt(d,uPanAz.w,uPanTl.w,uPanHw.w,3.); col = mix(col, p.rgb, p.a*uPanAl.w); }
  }
  float t = dot(d, f);
  if(t > .05){
    vec3 pp = d/t;
    float hh = uHw*9./16.;
    vec2 uv = vec2(dot(pp,rt)/uHw, dot(pp,up)/hh)*.5+.5;
    if(uv.x>0. && uv.x<1. && uv.y>0. && uv.y<1.){
      vec4 tx = texture2D(uTex, uv);
      col = mix(col, tx.rgb, tx.a);
    }
  }
  gl_FragColor = vec4(col,1.);
}`;
function sh(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))console.error(gl.getShaderInfoLog(s));return s;}
const prog=gl.createProgram();
gl.attachShader(prog,sh(gl.VERTEX_SHADER,VS));gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,FS));
gl.linkProgram(prog);gl.useProgram(prog);
const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
const loc=gl.getAttribLocation(prog,'p');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
const U={};['uTex','uSky','uSkyOn','uAnim','uAnimOn','uTime','uAng','uFlat','uTilt','uHw','uBandAmt','uWarm','uDensity','uBg','uBand','uPan','uPanOn','uPanAz','uPanAl','uPanHw','uPanTl'].forEach(n=>U[n]=gl.getUniformLocation(prog,n));

/* ---------- текстура слайдов ---------- */
const TW=2048, TH=1152, M=140;           // M — безопасное поле по краям экрана
const tc=document.createElement('canvas');tc.width=TW;tc.height=TH;
const cx=tc.getContext('2d');
const tex=gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D,tex);
gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]]
  .forEach(([k,v])=>gl.texParameteri(gl.TEXTURE_2D,k,v));
gl.uniform1i(U.uTex,0);

/* ---------- полнокупольные картинки (sky): квадрат domemaster, низ — фронт ---------- */
const SW=Math.min(CONFIG.skyRes||2048,gl.getParameter(gl.MAX_TEXTURE_SIZE));   // 4096 — для фото на небе
const sc=document.createElement('canvas');sc.width=SW;sc.height=SW;
const sx=sc.getContext('2d');
const skyTex=gl.createTexture();
gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,skyTex);
[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]]
  .forEach(([k,v])=>gl.texParameteri(gl.TEXTURE_2D,k,v));
gl.activeTexture(gl.TEXTURE0);
gl.uniform1i(U.uSky,1);

/* ---------- анимации на весь купол (SKY_ANIMS[layout]): свой холст 2048, обновляется только пока видна анимация ---------- */
const AW=2048,AR=AW/2,ADEG=AW/180;
const ac=document.createElement('canvas');ac.width=ac.height=AW;
const ax=ac.getContext('2d');
const animTex=gl.createTexture();
gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,animTex);
[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]]
  .forEach(([k,v])=>gl.texParameteri(gl.TEXTURE_2D,k,v));
gl.activeTexture(gl.TEXTURE0);
gl.uniform1i(U.uAnim,2);
let animWas=false;

/* ---------- вставки на куполе: плоские экраны 4:3 по любому азимуту (до 4 сразу) ----------
   Раскладка каждый кадр вызывает panel(k, азимут°, прозрачность, draw, ver, side): азимут > 0 — вправо от фронта;
   side 0…1 — вставка «в центре внимания» (PANEL_BIG: крупнее, выше) … «отодвинутая» (PANEL_SMALL: меньше, ниже);
   размеры подобраны так, что четыре вставки через 90° по кругу не перекрываются. draw(g) рисует в логических
   координатах PLW×PLH (холст слота PW×PH = 2048×1536, атлас 4096×3072, масштаб — внутри). Слот — k % 4 (клетка атласа 2×2), грузится в текстуру
   только при перерисовке. ver — метка неизменного содержимого: совпала с прошлой — слот не перерисовывается. */
const PW=2048,PH=1536,PLW=1280,PLH=960,PANEL_BIG={fov:68,tilt:54},PANEL_SMALL={fov:52,tilt:62};
const pslots=[0,1,2,3].map(()=>{const c=document.createElement('canvas');c.width=PW;c.height=PH;return c;});
const panTex=gl.createTexture();
gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,panTex);
gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,2*PW,2*PH,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]]
  .forEach(([k,v])=>gl.texParameteri(gl.TEXTURE_2D,k,v));
gl.activeTexture(gl.TEXTURE0);
gl.uniform1i(U.uPan,3);
const PAN={az:[0,0,0,0],al:[0,0,0,0],hw:[1,1,1,1],tl:[1,1,1,1],ver:[null,null,null,null],dirty:[false,false,false,false],used:false};
let ASSET_MISS=0;   // модели тел, нарисованные заглушкой (текстура ещё не загружена): такой слот вставки не запоминается
function panel(k,azDeg,alpha,draw,ver,side,geo){   // geo — своя геометрия {fov, tilt} вместо PANEL_BIG/SMALL
  if(alpha<=.003)return;const sl=((k%4)+4)%4,v=ver==null?null:k+':'+ver,q=Math.min(1,Math.max(0,side||0));
  if(v===null||PAN.ver[sl]!==v){const g=pslots[sl].getContext('2d');g.save();g.clearRect(0,0,PW,PH);g.scale(PW/PLW,PH/PLH);
    const m0=ASSET_MISS;draw(g);g.restore();PAN.ver[sl]=ASSET_MISS===m0?v:null;PAN.dirty[sl]=true;}
  const fov=geo?geo.fov:lerp(PANEL_BIG.fov,PANEL_SMALL.fov,q),tl=geo?geo.tilt:lerp(PANEL_BIG.tilt,PANEL_SMALL.tilt,q);
  PAN.az[sl]=azDeg*Math.PI/180;PAN.al[sl]=Math.max(PAN.al[sl],alpha);PAN.hw[sl]=Math.tan(fov*Math.PI/360);PAN.tl[sl]=tl*Math.PI/180;PAN.used=true;
}
function panelsUpload(){
  gl.uniform1f(U.uPanOn,PAN.used?1:0);if(!PAN.used)return;
  if(PAN.dirty.some(Boolean)){gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,panTex);
    PAN.dirty.forEach((d,i)=>{if(d)gl.texSubImage2D(gl.TEXTURE_2D,0,(i%2)*PW,(1-(i>>1))*PH,gl.RGBA,gl.UNSIGNED_BYTE,pslots[i]);PAN.dirty[i]=false;});
    gl.activeTexture(gl.TEXTURE0);}
  gl.uniform4fv(U.uPanAz,PAN.az);gl.uniform4fv(U.uPanAl,PAN.al);gl.uniform4fv(U.uPanHw,PAN.hw);gl.uniform4fv(U.uPanTl,PAN.tl);
}
// подпись на куполе, низом к горизонту (как skyLabel, но на холсте анимаций; x,y — от центра)
function aLabel(txt,x,y,size,weight,col,glow,k){
  const r=Math.hypot(x,y),tz=Math.max(.02,r/AR*Math.PI/2),sq=Math.sin(tz)/tz;
  ax.save();ax.globalAlpha=k;ax.translate(x,y);ax.rotate(r>1?Math.atan2(-x,y):0);ax.scale(sq,1);
  lookFont(ax,size,weight);ax.textAlign='center';ax.textBaseline='middle';
  ax.shadowColor=rgba(glow,.8);ax.shadowBlur=size*.3*LK.glowK;ax.fillStyle=rgba(col,1);ax.fillText(txt,0,0);ax.restore();
}
/* Глобус Земли (общая модель), попиксельно: точка диска → широта/долгота с учётом оси и суточного поворота → цвет карты.
   Система зрителя: x — к зрителю, y — вправо, z — вверх. A — ось (единичный вектор, северный полюс), rot — суточный угол
   (убывает со временем: на обращённой к зрителю стороне материки плывут слева направо), L — направление на Солнце
   (null — свет от зрителя, весь диск освещён). cv — холст-приёмник (свой у каждого места использования). */
const MAPS=new Map();let dryGlobes=0;   // пиксели карт по источнику (Земля, Солнце…)
// mode: 'sun' — светящийся шар: потемнение и покраснение к краю диска (I = 1 − u(1 − μ)), без дня и ночи
function globeRender(cv,src,R,A,rot,L,mode){
  if(!src)return null;const im=getImg(src);if(!im._ok)return null;
  if(window.__domeDryRun&&++dryGlobes>4)return null;   // сухой прогон tools/check: код проверен, дальше не тратим время
  if(!MAPS.has(src)){const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');
    g.drawImage(im,0,0);let px=null;try{px=g.getImageData(0,0,im.width,im.height).data;}catch(e){}
    MAPS.set(src,{px,w:im.width,h:im.height});}
  const MP=MAPS.get(src),mapPx=MP.px,mapW=MP.w,mapH=MP.h;
  if(!mapPx)return null;
  const D=2*R;if(cv.width!==D){cv.width=cv.height=D;}
  const gx=cv.getContext('2d'),out=gx.createImageData(D,D),o=out.data;
  const [Ax,Ay,Az]=A;
  // базис на экваторе: e1 — «к зрителю», очищенное от оси (если ось к зрителю — «вправо»); e2 = A × e1
  let e1x=1-Ax*Ax,e1y=-Ax*Ay,e1z=-Ax*Az;
  if(Math.hypot(e1x,e1y,e1z)<.2){e1x=-Ay*Ax;e1y=1-Ay*Ay;e1z=-Ay*Az;}
  const n1=Math.hypot(e1x,e1y,e1z);e1x/=n1;e1y/=n1;e1z/=n1;
  const e2x=Ay*e1z-Az*e1y,e2y=Az*e1x-Ax*e1z,e2z=Ax*e1y-Ay*e1x;
  for(let j=0;j<D;j++){const v=1-(j+.5)/R;
    for(let i=0;i<D;i++){const u=(i+.5)/R-1,q=u*u+v*v,k=(j*D+i)*4;
      if(q>=1){o[k+3]=0;continue;}
      const x=Math.sqrt(1-q);   // к зрителю
      const sl=x*Ax+u*Ay+v*Az,lat=Math.asin(Math.max(-1,Math.min(1,sl)));
      let lon=Math.atan2(x*e2x+u*e2y+v*e2z,x*e1x+u*e1y+v*e1z)+rot;
      lon=((lon/(2*Math.PI)+.5)%1+1)%1;
      const tx=Math.min(mapW-1,(lon*mapW)|0),ty=Math.min(mapH-1,((.5-lat/Math.PI)*mapH)|0),m=(ty*mapW+tx)*4;
      let sh,hz=0;
      if(mode==='sun'){const e=1-x;   // потемнение к краю фотосферы, сильнее в синем — край краснее
        o[k]=mapPx[m]*(1-.45*e);o[k+1]=mapPx[m+1]*(1-.62*e);o[k+2]=mapPx[m+2]*(1-.8*e);
        o[k+3]=255*Math.min(1,(1-Math.sqrt(q))*R*.9);continue;}
      if(!L)sh=.35+.65*x;   // свет от зрителя: потемнение к краю
      else{const d=x*L[0]+u*L[1]+v*L[2],lit=Math.min(1,Math.max(0,(d+.06)/.14));   // мягкая граница дня и ночи
        sh=(lit*(.65+.75*Math.max(d,0))+(1-lit)*.045)*(.8+.2*x);   // день ярче, ночь почти чёрная
        hz=lit*(.45+.55*Math.max(d,0));}                           // голубая дымка атмосферы на дневной стороне
      const edge=Math.min(1,(1-Math.sqrt(q))*R*.9);   // сглаживание края
      o[k]=mapPx[m]*sh+30*hz;o[k+1]=mapPx[m+1]*sh+48*hz;o[k+2]=mapPx[m+2]*sh+78*hz;o[k+3]=255*edge;
    }}
  gx.putImageData(out,0,0);
  return cv;
}
// Земля со стороны Солнца: sigma — положение на орбите от весеннего равноденствия (π/2 — летнее солнцестояние), T — наклон
const globeCv=document.createElement('canvas'),tiltCv=document.createElement('canvas');
function earthGlobe(src,R,sigma,rot,T){
  return globeRender(globeCv,src,R,[Math.sin(T)*Math.sin(sigma),-Math.sin(T)*Math.cos(sigma),Math.cos(T)],rot,null);
}
/* ===== Общие модели небесных тел — использовать во ВСЕХ анимациях с Солнцем и Землёй =====
   Рисуют в текущей системе координат холста g с центром тела в (0,0): вызывающий сам делает translate/rotate,
   чтобы «верх» модели смотрел к зениту (как у подписей), и scale(sinθ/θ,1) против растяжения fisheye.
   Текстуры: CONFIG.models.sun / CONFIG.models.earth (style/assets/models/), можно перекрыть своими. */
/* Солнце: корона + вращающийся шар по карте фотосферы (style/assets/models/sun-map.jpg — построена по снимку
   NASA/SDO/HMI), потемнение и покраснение к краю. Оборот — SUN_TURN = 120 с (условно), ось наклонена на 7,25°.
   R — радиус диска в пикселях холста. Шар пересчитывается, только когда заметно повернулся (кэш по размеру). */
const SUN_TURN=120,SUN_TILT=7.25*Math.PI/180,SUN_CACHE=new Map();
function sunModel(g,R,t,src){
  const gr=g.createRadialGradient(0,0,R*.9,0,0,R*2.2);
  gr.addColorStop(0,'rgba(255,200,110,.55)');gr.addColorStop(.35,'rgba(255,150,60,.18)');gr.addColorStop(1,'rgba(255,120,40,0)');
  g.fillStyle=gr;g.beginPath();g.arc(0,0,R*2.2,0,7);g.fill();
  // пересчёт шара 5 раз в секунду (оборот 120 с — шаг ~0,01 рад, незаметен), размер не больше 180
  const RR=Math.max(16,Math.min(180,Math.round(R))),tq=Math.round(t*5)/5,rot=-2*Math.PI*tq/SUN_TURN,key=Math.round(tq*5);
  let c=SUN_CACHE.get(RR);if(!c){c={cv:document.createElement('canvas'),key:null,ok:false};SUN_CACHE.set(RR,c);}
  if(c.key!==key||!c.ok){c.ok=!!globeRender(c.cv,src||(CONFIG.models||{}).sun,RR,[0,Math.sin(SUN_TILT),Math.cos(SUN_TILT)],rot,null,'sun');if(c.ok)c.key=key;}
  if(c.ok)g.drawImage(c.cv,-R,-R,2*R,2*R);
  else{ASSET_MISS++;g.fillStyle='rgb(255,190,90)';g.beginPath();g.arc(0,0,R,0,7);g.fill();}
}
/* Земля, видимая со стороны Солнца: глобус (карта NASA, попиксельно), атмосфера и ось вращения через полюса.
   sigma — положение на орбите от весеннего равноденствия (0, π/2 — летнее солнцестояние, …);
   rot — угол суточного поворота (убывает со временем: со стороны Солнца материки плывут слева направо).
   Ось наклонена на 23,4°: в июне северный полюс к Солнцу (к зрителю), в равноденствия — вбок. */
function earthModel(g,R,sigma,rot,src,tilt){
  const T=tilt===undefined?23.44*Math.PI/180:tilt;
  const Ax=Math.sin(T)*Math.sin(sigma),Ay=-Math.sin(T)*Math.cos(sigma),Az=Math.cos(T);   // ось: к зрителю, вправо, вверх
  const L=1.45*R,W=Math.max(2,R*.07);
  // ось через полюса: дальний конец рисуется до глобуса (внутри диска его закроет шар), ближний — после,
  // от точки полюса на поверхности наружу (между центром и полюсом ось внутри шара и не видна)
  const stick=front=>{const sgn=front?(Ax>=0?1:-1):(Ax>=0?-1:1);   // +1 — северный конец, −1 — южный
    g.strokeStyle='rgba(235,240,255,.95)';g.lineWidth=W;g.lineCap='round';g.beginPath();
    if(front)g.moveTo(sgn*Ay*R,-sgn*Az*R);else g.moveTo(0,0);
    g.lineTo(sgn*Ay*L,-sgn*Az*L);g.stroke();
    if(front){g.fillStyle='#fff';g.beginPath();g.arc(sgn*Ay*R,-sgn*Az*R,W*.9,0,7);g.fill();}};   // видимый полюс
  stick(false);
  const ag=g.createRadialGradient(0,0,R*.95,0,0,R*1.18);   // атмосфера
  ag.addColorStop(0,'rgba(120,180,255,.55)');ag.addColorStop(1,'rgba(120,180,255,0)');
  g.fillStyle=ag;g.beginPath();g.arc(0,0,R*1.18,0,7);g.fill();
  const glob=earthGlobe(src||(CONFIG.models||{}).earth,Math.round(R),sigma,rot,T);
  if(glob)g.drawImage(glob,-R,-R,2*R,2*R);
  stick(true);
}
// строка из полей фиксированной ширины (в долях размера шрифта): [[текст, ширина, 'r'|'l'], …] — цифры не прыгают
function aFields(parts,x,y,size,weight,col,glow,k){
  const r=Math.hypot(x,y),tz=Math.max(.02,r/AR*Math.PI/2),sq=Math.sin(tz)/tz,total=parts.reduce((w,q)=>w+q[1],0)*size;
  ax.save();ax.globalAlpha=k;ax.translate(x,y);ax.rotate(r>1?Math.atan2(-x,y):0);ax.scale(sq,1);
  lookFont(ax,size,weight);ax.textBaseline='middle';ax.shadowColor=rgba(glow,.8);ax.shadowBlur=size*.3*LK.glowK;ax.fillStyle=rgba(col,1);
  let cx0=-total/2;
  for(const [txt,w,al2] of parts){const W=w*size;ax.textAlign=al2==='r'?'right':'left';ax.fillText(txt,al2==='r'?cx0+W:cx0,0);cx0+=W;}
  ax.restore();
}
// Земля в точке орбиты phi (радиус RO от зенита, в системе с центром в зените), верх к зениту; вид со стороны Солнца
function orbitGlobe(phi,RO,RE,k,rot,src){
  const ex=Math.cos(phi)*RO,ey=Math.sin(phi)*RO,tz=RO/AR*Math.PI/2,sq=Math.sin(tz)/tz;
  ax.save();ax.translate(ex,ey);ax.rotate(Math.atan2(-ex,ey));ax.scale(sq,1);ax.globalAlpha=k;
  earthModel(ax,RE,Math.PI/2-phi,rot,src);ax.restore();
}
/* ===== Планеты (общие модели) =====
   a — большая полуось, а. е.; P — период обращения, земных лет; tilt — наклон оси к орбите, °
   (> 90° — вращение обратное: Венера, Уран); day — звёздные сутки, земных суток (для условной скорости вращения);
   size — видимый радиус на куполе, ° (не в масштабе); year — подпись длины года. */
const PLANETS=[
  {key:'mercury',ru:'Меркурий',a:.387,P:.2408,tilt:.03,day:58.6,size:1.3,year:'88 сут'},
  {key:'venus',ru:'Венера',a:.723,P:.6152,tilt:177.4,day:243,size:1.9,year:'225 сут'},
  {key:'earth',ru:'Земля',a:1,P:1,tilt:23.44,day:1,size:2,year:'365 сут'},
  {key:'mars',ru:'Марс',a:1.524,P:1.8809,tilt:25.2,day:1.03,size:1.6,year:'687 сут'},
  {key:'jupiter',ru:'Юпитер',a:5.203,P:11.862,tilt:3.1,day:.41,size:3.4,year:'11,9 лет'},
  {key:'saturn',ru:'Сатурн',a:9.537,P:29.457,tilt:26.7,day:.44,size:2.7,year:'29,5 лет'},
  {key:'uranus',ru:'Уран',a:19.19,P:84.02,tilt:97.8,day:.72,size:2.4,year:'84 года'},
  {key:'neptune',ru:'Нептун',a:30.07,P:164.8,tilt:28.3,day:.67,size:2.4,year:'165 лет'},
];
const PLANET_CV=new Map(),RING={px:null,w:0};
/* Планета (общая модель): глобус по текстуре CONFIG.models[key], освещение L (null — со стороны зрителя/Солнца),
   ось A в системе зрителя (x — к зрителю, y — вправо, z — вверх), rot — суточный угол. У Сатурна — кольца по
   текстуре saturnRing (1,24…2,27 радиуса, в плоскости экватора): задняя половина под шаром, передняя поверх.
   Рисует в текущей системе координат g с центром в (0,0); R — радиус в пикселях холста. */
function planetModel(g,key,R,A,rot,L){
  const RR=Math.max(8,Math.min(200,Math.round(R)));
  let cv=PLANET_CV.get(key+RR);if(!cv){cv=document.createElement('canvas');PLANET_CV.set(key+RR,cv);}
  const ring=key==='saturn'&&ringDraw(g,R,A,false);
  const ok=globeRender(cv,(CONFIG.models||{})[key],RR,A,rot,L);
  if(ok)g.drawImage(cv,-R,-R,2*R,2*R);else{ASSET_MISS++;g.fillStyle='#888';g.beginPath();g.arc(0,0,R,0,7);g.fill();}
  if(ring)ringDraw(g,R,A,true);
}
function ringDraw(g,R,A,front){
  const src=(CONFIG.models||{}).saturnRing;if(!src)return false;const im=getImg(src);if(!im._ok)return false;
  if(!RING.px){const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const x=c.getContext('2d');x.drawImage(im,0,0);
    try{RING.px=x.getImageData(0,im.height>>1,im.width,1).data;RING.w=im.width;}catch(e){return false;}}
  // базис плоскости колец: b1 = A × x̂, b2 = A × b1
  let b1=[0,A[2],-A[1]];let n=Math.hypot(...b1);if(n<1e-3){b1=[0,1,0];n=1;}b1=b1.map(v=>v/n);
  const b2=[A[1]*b1[2]-A[2]*b1[1],A[2]*b1[0]-A[0]*b1[2],A[0]*b1[1]-A[1]*b1[0]];
  const N=40,r0=1.24,r1=2.27;g.save();g.lineWidth=Math.max(1,(r1-r0)/N*R*1.4);
  for(let i=0;i<N;i++){const f=(i+.5)/N,rr=(r0+(r1-r0)*f)*R,px=Math.min(RING.w-1,(f*RING.w)|0)*4,p=RING.px;
    const al=p[px+3]/255;if(al<.03)continue;g.strokeStyle='rgba('+p[px]+','+p[px+1]+','+p[px+2]+','+al+')';
    g.beginPath();let on=false;
    for(let k=0;k<=96;k++){const ph=k/96*2*Math.PI,P=[0,1,2].map(j=>Math.cos(ph)*b1[j]+Math.sin(ph)*b2[j]);
      const vis=front?P[0]>=0:P[0]<0,x=P[1]*rr,y=-P[2]*rr;
      if(vis){on?g.lineTo(x,y):g.moveTo(x,y);on=true;}else on=false;}
    g.stroke();}
  g.restore();return true;
}
// ось планеты в системе зрителя по наклону tilt и положению на орбите sigma (как у Земли: sigma=π/2 — полюс к Солнцу)
const planetAxis=(tiltDeg,sigma)=>{const T=tiltDeg*Math.PI/180;return[Math.sin(T)*Math.sin(sigma),-Math.sin(T)*Math.cos(sigma),Math.cos(T)];};
const TY_YEAR=16;   // tropicalYear: длительность оборота в сцене 1, с (купол и счётчик на экране — синхронно)
const plural=(n,f)=>{const a=n%10,b=n%100;return f[a===1&&b!==11?0:a>=2&&a<=4&&(b<10||b>=20)?1:2];};
/* Галактический год: модель Млечного Пути (galaxyModel; картинка — CONFIG.models.milkyWay или s.images.galaxy) на
   большой вставке перед зрителями. GY.sun — расстояние Солнце — центр в долях ширины картинки
   (PIA10748: Солнце в (2800, 3872) при центре (2800, 2800) из 5600 — 26 000 св. лет), Солнце — под центром. */
const GY={sun:1072/5600,turn:16,year:230};
// поворот: сцена 2 — один оборот за GY.turn с (плавный разгон и торможение); u — доля оборота (0…1)
function gyTurn(S,ts){if(S<2)return 0;if(S>2)return 1;const u=Math.min(1,Math.max(0,(ts-.5)/GY.turn));return u<.5?2*u*u:1-2*(1-u)*(1-u);}
/* ===== «Где центр Вселенной?» (noCenter): галактики в узлах треугольной сетки (сопутствующие координаты, шаг NC.SP°
   при a = 1, небольшой разброс). На куполе: экран = (p − o)·a, где a — масштаб (расширение), o — наблюдатель (в зените).
   Галактики — снимки s.images (случайный поворот, свои размеры) и эллиптические (рисуются), в начале координат — Млечный
   Путь (galaxyModel). Стрелки удаления от наблюдателя ∝ расстоянию (закон Хаббла); сами галактики не растут. */
const NC={SP:21,N:11,A:[1,1],B:[-1,0]},NC_STATE=new WeakMap();
const ncHash=(i,j,k)=>{let h=(i*73856093)^(j*19349663)^(k*83492791);h=(h^(h>>>13))*1274126177;return ((h^(h>>>16))>>>0)/4294967296;};
const ncPos=(i,j)=>[(i+.5*(j&1)+(ncHash(i,j,1)-.5)*.35)*NC.SP,(j*.866+(ncHash(i,j,2)-.5)*.35)*NC.SP];
// масштаб a и наблюдатель o на сцене S (плавно от значений на момент смены сцены)
function ncState(s,S,ts){
  let st=NC_STATE.get(s);if(!st){st={S:-1,a:1,o:[0,0],a0:1,o0:[0,0]};NC_STATE.set(s,st);}
  if(S<=1){st.S=S;st.a=1;st.o=[0,0];return st;}
  if(st.S!==S){st.S=S;st.a0=st.a;st.o0=st.o.slice();}
  const aT=[1,1,1.35,1.5,1.62][S],oT=S<3?[0,0]:ncPos(...(S===3?NC.A:NC.B)),ka=ease(ts/7),ko=ease(ts/2.6);
  st.a=lerp(st.a0,aT,ka);st.o=[lerp(st.o0[0],oT[0],ko),lerp(st.o0[1],oT[1],ko)];st.ko=ko;return st;
}
const NC_MW={cv:null};
function ncMilkyWay(){   // Млечный Путь почти плашмя — холст-спрайт (galaxyModel чистит холст вокруг себя, на купол — копией)
  if(NC_MW.cv)return NC_MW.cv;const im=getImg((CONFIG.models||{}).milkyWay);if(!im._ok)return null;
  const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');g.translate(128,128);galaxyModel(g,128,.35,0);NC_MW.cv=c;return c;
}
/* ===== Космический календарь (cosmicCalendar): 13,8 млрд лет = 365 суток (1 с ≈ 438 лет). Купол: кольцо месяцев по
   периметру (CC.rin…CC.rout° от зенита), 1 января — перед зрителями, дальше по часовой стрелке по кадру (влево от
   зрителя). Даты: день = 365·(1 − возраст/13,8 млрд); Млечный Путь — 15 марта (как в «Космосе» 2014 г.). */
const CC={rin:71,rout:79,rp:56,R:11.25,rp2:50,R2:9,months:['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь'],
  len:[31,28,31,30,31,30,31,31,30,31,30,31],
  ev:[{d:0,o:16,of:55,t:'Большой взрыв',date:'1 января',pic:null},{d:73.5,o:0,of:15,t:'Млечный Путь',date:'15 марта',pic:'mw'},   // o — сдвиг кружка от отметки, сут (of — в итоговой сцене 10)
    {d:244.1,o:-14,of:-14,t:'Солнце и Земля',date:'2 сентября',pic:'sunEarth'},{d:264.4,o:14,of:14,t:'Жизнь на Земле',date:'22 сентября',pic:'life'},
    {d:358.9,o:-18,of:-55,t:'Динозавры',date:'25 декабря',pic:'dino'}],
  last:[{sec:-685.6,t:'Человек разумный',sh:'Человек',time:'23:48',pic:'humans'},{sec:-11.88,t:'Письменность',sh:'Письменность',time:'23:59:48',pic:'writing'},
    {sec:-.1485,t:'Полёт в космос',sh:'Космос',time:'23:59:59,85',pic:'space'}]};
const CC_Y=365*86400,MON_S=['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'];
const two=v=>String(v).padStart(2,'0');
const ccHMS=T=>{const x=((T%86400)+86400)%86400;return[Math.floor(x/3600),Math.floor(x%3600/60),x%60];};
const CC_LV=[
  {step:86400,fmt:T=>{let d=Math.floor(T/86400+1e-6),m=0;while(m<11&&d>=CC.len[m]){d-=CC.len[m];m++;}return(d+1)+' '+MON_S[m];}},
  {step:3600,fmt:T=>{const [h]=ccHMS(T+1e-3);return two(h)+':00';}},
  {step:60,fmt:T=>{const [h,m]=ccHMS(T+1e-3);return two(h)+':'+two(m);}},
  {step:1,fmt:T=>{const [h,m,x]=ccHMS(T+1e-4);return two(h)+':'+two(m)+':'+two(Math.floor(x));}},
  {step:.1,fmt:T=>{const [h,m,x]=ccHMS(T+1e-5);return two(h)+':'+two(m)+':'+(Math.floor(x*10)/10).toFixed(1).padStart(4,'0').replace('.',',');}}];
// цель сцены: момент перед зрителями и длина окна; переходы: поворот в масштабе года — пропорционально промежутку
// (0,8 с + 9 с на год), приближение — логарифмически, текущий момент плавно сходится к центру
function ccTarget(S){const Y=CC_Y;if(S<=2)return{c:0,W:Y};if(S<=6)return{c:CC.ev[S-2].d*86400,W:Y};if(S>=10)return{c:Y,W:Y};
  return{c:Y+CC.last[S-7].sec,W:[3600,60,1][S-7]};}
function ccDur(S){if(S<=2||S>10)return 1;if(S<=6)return .8+9*(CC.ev[S-2].d-CC.ev[S-3].d)/365;return S===7?4.5:S===10?5:3.5;}
function ccView(S,ts){const B=ccTarget(S);if(S<=2)return{cur:B.c,W:B.W};const A=ccTarget(S-1),e=ease(ts/ccDur(S));
  const W=Math.exp(lerp(Math.log(A.W),Math.log(B.W),e));
  return{W,cur:A.W===B.W?lerp(A.c,B.c,e):B.c+(A.c-B.c)/A.W*(1-e)*W};}
// картинка в кружке (в текущей системе координат g, центр 0,0, радиус R): модели или снимок s.images[key]
function ccPic(g,key,R,s,t){
  g.save();g.beginPath();g.arc(0,0,R,0,7);g.fillStyle='rgba(4,5,12,.95)';g.fill();g.clip();
  if(key==='mw'){const mw=ncMilkyWay();if(mw)g.drawImage(mw,-R*1.15,-R*1.15,2.3*R,2.3*R);}
  else if(key==='sunEarth'){g.save();g.translate(-R*.55,0);sunModel(g,R*.62,t);g.restore();
    g.save();g.translate(R*.5,0);planetModel(g,'earth',R*.24,[0,0,1],-t*.8,[0,-1,0]);g.restore();}
  else{const src=(s.images||{})[key],im=src&&getImg(src);
    if(im&&im._ok){const k=2*R/Math.min(im.width,im.height);g.drawImage(im,-im.width*k/2,-im.height*k/2,im.width*k,im.height*k);}}
  g.restore();
  g.strokeStyle=rgba(ORANGE,1);g.lineWidth=Math.max(2,R*.06);g.beginPath();g.arc(0,0,R,0,7);g.stroke();
}
const SKY_ANIMS={
  /* cosmicCalendar (steps: 9), купол. Кольцо — окно времени длиной W, текущий момент cur всегда перед зрителями:
     угол(T) = π/2 + 2π(T − cur)/W (прошлое уходит вправо). 1 — кольцо года (прорисовывается от 1 января); 2–6 — события
     года, поворот к каждому длится пропорционально промежутку; 7–9 — приближение: окно сжимается до последнего часа
     (человек), минуты (письменность), секунды (полёт в космос); деления и подписи сменяются (месяцы → дни → часы →
     минуты → секунды). Время T — секунды от 1 января 00:00, конец года CC_Y — полночь, «Новый год». */
  cosmicCalendar(s,t,al,th,S,ts){
    if(S===0)return;
    const {cur,W}=ccView(S,ts),Y=CC_Y,D=ADEG,ri=CC.rin*D,ro=CC.rout*D,rm=(ri+ro)/2,sw=S===1?ease(ts/2.6):1;
    const ang=T=>Math.PI/2+2*Math.PI*(T-cur)/W,full=W>=Y*.98,win=T=>{const f=Math.abs(T-cur)/(W/2);return full?(f>1.0001?0:1):f>1?0:1-ease((f-.9)/.1);};
    const P=(T,r)=>{const a=ang(T);return[Math.cos(a)*r,Math.sin(a)*r];};
    const cyc=W>Y*.5,cp=T=>(cyc?[T-Y,T,T+Y]:[T]).filter(x=>x-cur>-W/2&&x-cur<=W/2);   // в масштабе года календарь замкнут в круг
    ax.save();ax.translate(AR,AR);
    // прошедшее время: от начала года (отметка Нового года = 1 января) по кругу до «сейчас»; не залит только кусок от «сейчас» до Нового года
    if(cur>0){const a1=ang(Y)-2*Math.PI;ax.globalAlpha=al*.1;ax.fillStyle=rgba(ORANGE,1);ax.beginPath();
      ax.arc(0,0,ro,a1,Math.PI/2);ax.arc(0,0,ri,Math.PI/2,a1,true);ax.closePath();ax.fill();}
    // кольцо
    ax.globalAlpha=al*.6;ax.strokeStyle='rgba(200,215,255,1)';ax.lineWidth=.12*D;
    const a0=S===1?ang(0):0,a1=S===1?ang(Y*sw):7;
    ax.beginPath();ax.arc(0,0,ri,a0,a1);ax.stroke();ax.beginPath();ax.arc(0,0,ro,a0,a1);ax.stroke();
    const tick=(T,w,col,a)=>{const [x0,y0]=P(T,ri),[x1,y1]=P(T,ro);ax.globalAlpha=a;ax.lineWidth=w*D;ax.strokeStyle=col;ax.beginPath();ax.moveTo(x0,y0);ax.lineTo(x1,y1);ax.stroke();};
    // месяцы (в масштабе года)
    const kM=ease((Math.log(W)-Math.log(20*86400))/(Math.log(90*86400)-Math.log(20*86400)));
    if(kM>0){let d=0;CC.len.forEach((n,m)=>{const T0=d*86400,km=S===1?ease((sw*365-d)/20):1;
      if(km>0){cp(T0).forEach(T=>tick(T,m===0?.3:.12,m===0?rgba(ORANGE,1):'rgba(200,215,255,1)',al*.6*km*kM*win(T)));
        cp((d+n/2)*86400).forEach(T=>{const [x,y]=P(T,rm);aLabel(CC.months[m],x,y,2.2*D,600,th.text,th.glow,al*km*kM*win(T));});}
      d+=n;});}
    // дни, часы, минуты, секунды, десятые: деление видно при шаге ≥ 1,2°, подписи — у самого мелкого уровня с шагом подписей ≥ 16°
    const lv=CC_LV.map(L=>{const sp=360*L.step/W,m=[1,2,3,5,6,10,15,30].find(k=>sp*k>=16)||30;return{...L,sp,lab:L.step*m,ka:ease((sp-1.2)/2),kl:ease((sp*m-16)/6)*ease((sp-1.2)/2)};});
    lv.forEach((L,i)=>{const kl=L.kl*(1-(lv[i+1]?lv[i+1].kl:0));if(L.ka<=0&&kl<=0)return;
      const T0=Math.ceil((cur-W/2)/L.step-1e-9),T1=Math.floor(Math.min(cur+W/2,Y)/L.step+1e-9);
      for(let k=T0;k<=T1;k++){const T=k*L.step;if(T<0)continue;const w=win(T);if(w<=0)continue;
        if(L.ka>0)tick(T,.1,'rgba(200,215,255,1)',al*.5*L.ka*w);
        const q=Math.round(T/L.lab*1e6)/1e6;if(kl>0&&Math.abs(q-Math.round(q))<1e-6&&Y-T>L.step*.5){const [x,y]=P(T,rm);aLabel(L.fmt(T),x,y,2.3*D,600,th.text,th.glow,al*kl*w);}}});
    // Новый год (полночь 31 декабря) — при приближении; «1 января» — в начале
    const kN=1-ease((Math.log(W)-Math.log(30*86400))/(Math.log(120*86400)-Math.log(30*86400)));
    if(kN>0&&win(Y)>0){tick(Y,.35,rgba(ORANGE,1),al*kN*win(Y));const [x,y]=P(Y,ri-3*D);aLabel('Новый год',x,y,2.3*D,700,ORANGE,ORANGE_G,al*kN*win(Y));}
    {const [x,y]=P(0,ri-3*D);aLabel('1 января',x,y,2.3*D,700,ORANGE,ORANGE_G,al*ease((ts-.3)/.8)*(S===1?1:S===2?1-ease(ts/.6):0));}
    // события года и последнего дня
    const kO=S===10?ease(ts/2.5):0,all=CC.ev.map((e,k)=>({...e,T:e.d*86400,To:(e.d+lerp(e.o,e.of,kO))*86400,sc:2+k})).concat(CC.last.map((e,k)=>({...e,date:e.time,T:Y+e.sec,To:Y+e.sec,sc:7+k})));
    const kF=S===10?ease((ts-2.5)/1.5):0;   // сцена 10: человек, письменность, космос — ряд кружков у «сейчас»
    if(kF>0)CC.last.forEach((e,i)=>{const a=Math.PI/2+(i-1)*.42,r=CC.rp2,x=Math.cos(a)*r*D,y=Math.sin(a)*r*D,[mx,my]=P(Y,ri),A=al*kF;
      ax.globalAlpha=A*.8;ax.strokeStyle=rgba(ORANGE,1);ax.lineWidth=.15*D;ax.beginPath();ax.moveTo(mx,my);ax.lineTo(x+Math.cos(a)*CC.R2*D,y+Math.sin(a)*CC.R2*D);ax.stroke();
      const tz=r/90*Math.PI/2,sq=Math.sin(tz)/tz;ax.save();ax.translate(x,y);ax.rotate(Math.atan2(-x,y));ax.scale(sq,1);ax.globalAlpha=A;ccPic(ax,e.pic,CC.R2*D,s,t);ax.restore();
      const rl=r-CC.R2-2.6,rl2=rl-2.8;aLabel(e.sh,Math.cos(a)*rl*D,Math.sin(a)*rl*D,2.3*D,700,th.text,th.glow,A);aLabel(e.time,Math.cos(a)*rl2*D,Math.sin(a)*rl2*D,2.1*D,700,ORANGE,ORANGE_G,A);});
    all.forEach(e=>{if(S<e.sc)return;const dur=ccDur(e.sc),ke=(S===e.sc?ease((ts-(e.sc>=7?dur*.7:.9))/1):1)*(e.sc>=7&&S===10?1-ease(ts/1.5):1);if(ke<=0)return;
      [cyc?Math.round((cur-e.T)/Y):0].forEach(c=>{const T=e.T+c*Y,To=e.To+c*Y,w=full?win(T):win(T)*win(To);if(w<=0)return;const A=al*ke*w;   // одна копия — ближайшая к «сейчас»
        const [mx,my]=P(T,ri),a=ang(To),ux=Math.cos(a),uy=Math.sin(a);
        ax.globalAlpha=A;ax.fillStyle=rgba(ORANGE,1);ax.beginPath();ax.arc(mx,my,.7*D,0,7);ax.fill();
        ax.strokeStyle=rgba(ORANGE,.8);ax.lineWidth=.18*D;ax.beginPath();ax.moveTo(mx,my);ax.lineTo(ux*(CC.rp+CC.R)*D,uy*(CC.rp+CC.R)*D);ax.stroke();
        const x=ux*CC.rp*D,y=uy*CC.rp*D,tz=CC.rp/90*Math.PI/2,sq=Math.sin(tz)/tz;
        ax.save();ax.translate(x,y);ax.rotate(Math.atan2(-x,y));ax.scale(sq,1);ax.globalAlpha=A;
        if(e.pic)ccPic(ax,e.pic,CC.R*D,s,t);
        else{const gr=ax.createRadialGradient(0,0,0,0,0,CC.R*D*1.3);gr.addColorStop(0,'rgba(255,255,240,1)');gr.addColorStop(.2,'rgba(255,230,150,.9)');
          gr.addColorStop(.55,'rgba(255,140,60,.35)');gr.addColorStop(1,'rgba(255,100,40,0)');ax.fillStyle=gr;ax.beginPath();ax.arc(0,0,CC.R*D*1.3,0,7);ax.fill();
          ax.strokeStyle='rgba(255,240,200,.7)';ax.lineWidth=.15*D;for(let i=0;i<16;i++){const b=i/16*6.283+t*.05,r1=CC.R*D*(.5+.4*(i%2));
            ax.beginPath();ax.moveTo(Math.cos(b)*r1,Math.sin(b)*r1);ax.lineTo(Math.cos(b)*CC.R*D*1.5,Math.sin(b)*CC.R*D*1.5);ax.stroke();}}
        ax.restore();
        const rl=CC.rp-CC.R-2.6,rl2=rl-3.3;
        aLabel(e.t,ux*rl*D,uy*rl*D,2.6*D,700,th.text,th.glow,A);aLabel(e.date,ux*rl2*D,uy*rl2*D,2.3*D,700,ORANGE,ORANGE_G,A);});
    });
    ax.restore();
  },

  /* noCenter (steps: 4): 1 — галактики и сетка, «Мы» — Млечный Путь в зените; 2 — расширение, стрелки удаления;
     3 — наблюдатель переезжает в другую галактику (NC.A), стрелки — от неё; 4 — ещё в одну (NC.B). */
  noCenter(s,t,al,th,S,ts){
    const kO=S===0?0:S===1?ease(ts/1.4)*al:al;if(kO<=0)return;
    const st=ncState(s,S,ts),a=st.a,o=st.o,kA=S<2?0:S===2?ease((ts-.6)/1.2):1,keys=Object.keys(s.images||{});
    const P=(i,j)=>{const p=ncPos(i,j);return[(p[0]-o[0])*a*ADEG,(p[1]-o[1])*a*ADEG];},vis=(x,y)=>1-ease((Math.hypot(x,y)/ADEG-80)/10);
    ax.save();ax.translate(AR,AR);
    // сетка: треугольники между соседями
    ax.globalAlpha=kO*.22;ax.strokeStyle='rgb(150,180,255)';ax.lineWidth=.12*ADEG;ax.beginPath();
    for(let j=-NC.N;j<=NC.N;j++)for(let i=-NC.N;i<=NC.N;i++){const p=P(i,j);if(Math.hypot(...p)>AR*1.4)continue;
      const nb=[[i+1,j],[j&1?i:i-1,j+1],[j&1?i+1:i,j+1]];for(const [u,v] of nb){const q=P(u,v);ax.moveTo(p[0],p[1]);ax.lineTo(q[0],q[1]);}}
    ax.stroke();
    // галактики
    for(let j=-NC.N;j<=NC.N;j++)for(let i=-NC.N;i<=NC.N;i++){
      const [x,y]=P(i,j),v=vis(x,y);if(v<=0)continue;const h=ncHash(i,j,3),rot=ncHash(i,j,4)*6.283;
      ax.save();ax.translate(x,y);ax.rotate(rot);ax.globalAlpha=kO*v;
      if(i===0&&j===0){const mw=ncMilkyWay(),R=6*ADEG;if(mw){ax.globalCompositeOperation='lighter';ax.drawImage(mw,-R,-R,2*R,2*R);}}
      else if(h<.27||!keys.length){const R=(2.2+ncHash(i,j,5)*2.4)*ADEG,q=.55+ncHash(i,j,6)*.45;ax.scale(1,q);   // эллиптическая
        const gr=ax.createRadialGradient(0,0,0,0,0,R);gr.addColorStop(0,'rgba(255,238,205,.95)');gr.addColorStop(.25,'rgba(255,220,175,.45)');gr.addColorStop(1,'rgba(255,205,160,0)');
        ax.globalCompositeOperation='lighter';ax.fillStyle=gr;ax.beginPath();ax.arc(0,0,R,0,7);ax.fill();}
      else{const im=getImg(s.images[keys[Math.floor(ncHash(i,j,7)*keys.length)]]),R=(3.8+ncHash(i,j,8)*3)*ADEG;
        if(im._ok){ax.globalCompositeOperation='lighter';ax.drawImage(im,-R,-R,2*R,2*R);}}
      ax.restore();
    }
    // стрелки удаления от наблюдателя (в зените): длина ∝ расстоянию
    if(kA>0){ax.strokeStyle=rgba(ORANGE,1);ax.fillStyle=rgba(ORANGE,1);ax.lineWidth=.32*ADEG;ax.lineCap='round';
      for(let j=-NC.N;j<=NC.N;j++)for(let i=-NC.N;i<=NC.N;i++){const [x,y]=P(i,j),d=Math.hypot(x,y),v=vis(x,y);if(v<=0||d<4*ADEG)continue;
        const ux=x/d,uy=y/d,L=Math.min(14*ADEG,.2*d),r0=4.6*ADEG,x0=x+ux*r0,y0=y+uy*r0,x1=x0+ux*L,y1=y0+uy*L,hw=.9*ADEG;
        ax.globalAlpha=kO*kA*v*.9;ax.beginPath();ax.moveTo(x0,y0);ax.lineTo(x1-ux*hw,y1-uy*hw);ax.stroke();
        ax.beginPath();ax.moveTo(x1+ux*hw*.4,y1+uy*hw*.4);ax.lineTo(x1-ux*hw*1.4-uy*hw,y1-uy*hw*1.4+ux*hw);ax.lineTo(x1-ux*hw*1.4+uy*hw,y1-uy*hw*1.4-ux*hw);ax.closePath();ax.fill();}}
    // наблюдатель: кольцо в зените (со сцены 3); «Мы» — у Млечного Пути
    if(S>=3){ax.globalAlpha=kO*ease((ts-2.4)/.6);ax.strokeStyle=rgba(ORANGE,1);ax.lineWidth=.3*ADEG;ax.beginPath();ax.arc(0,0,7.4*ADEG,0,7);ax.stroke();}
    const [mx,my]=P(0,0);aLabel('Мы',mx,my+8.2*ADEG,2.8*ADEG,700,ORANGE,ORANGE_G,kO*vis(mx,my));
    ax.restore();
  },
  /* Годы планет (steps: 11), купол. Зрители — на месте Солнца (Солнце в зените), орбиты восьми планет через равные 8°
     (22°…78° от зенита; расстояния не в масштабе — в масштабе внутренние планеты слиплись бы). Планеты неподвижны,
     стоят на одной линии, дневной стороной к залу (общие модели planetModel, настоящие наклоны осей), подписи
     «Марс · 687 сут». 1 — линия у фронта; со сцены 2 линия поворачивается вокруг зенита направо и освобождает место
     перед зрителями для вставок (столбики и факты — LAYOUTS.planetYears); в сцене 3 всё гаснет, пока приходит вставка Меркурия. */
  planetYears(s,t,al,th,S,ts){
    const kO=S===0?0:S===1?ease(ts/.9)*al:S===2?al:S===3?al*(1-ease(ts/1.2)):0;if(kO<=0)return;
    const VE=Math.PI/2,zen=i=>(22+8*i)*ADEG,phi=S<=1?VE:S===2?VE*(1-ease(ts/2.2)):0,fs=2.2*ADEG;
    ax.save();ax.translate(AR,AR);ax.globalAlpha=kO;
    ax.strokeStyle=rgba(th.sub,.35);ax.lineWidth=.18*ADEG;ax.setLineDash([1*ADEG,.9*ADEG]);
    PLANETS.forEach((p,i)=>{ax.beginPath();ax.arc(0,0,zen(i),0,7);ax.stroke();});
    ax.setLineDash([]);
    sunModel(ax,7*ADEG,t);
    PLANETS.forEach((p,i)=>{
      const r=zen(i),R=p.size*ADEG,x=Math.cos(phi)*r,y=Math.sin(phi)*r,tz=r/AR*Math.PI/2,sq=Math.sin(tz)/tz;
      ax.save();ax.translate(x,y);ax.rotate(Math.atan2(-x,y));ax.scale(sq,1);ax.globalAlpha=kO;
      planetModel(ax,p.key,R,planetAxis(p.tilt,0),0,null);
      ax.textAlign='left';ax.textBaseline='middle';ax.shadowColor=rgba(th.glow,.8);ax.shadowBlur=fs*.3*LK.glowK;
      lookFont(ax,fs,600);ax.fillStyle=rgba(th.text,1);ax.fillText(p.ru+' · '+p.year,R+.9*ADEG,0);
      ax.restore();
    });
    ax.restore();
  },
  /* Астрономический год на весь купол. Зрители — на месте Солнца (в центре купола); Солнце — в зените, Земля идёт
     вокруг по орбите вдоль купола (72° от зенита) и видна со стороны Солнца (общие модели sunModel, earthModel).
     Ориентация: весеннее равноденствие — у фронта (низ кадра), летнее солнцестояние — справа, осеннее
     равноденствие — сзади, зимнее солнцестояние — слева; движение против часовой стрелки по кадру (вид с севера).
     На куполе только сцена 1: один оборот от весеннего равноденствия (TY_YEAR с), в сцене 2 гаснет.
     Счётчик и сцены про високосный год — на экране перед зрителями (LAYOUTS.tropicalYear). */
  tropicalYear(s,t,al,th,S,ts){
    const RO=72*ADEG,RE=6*ADEG,RS=8*ADEG,VE=Math.PI/2,DAY=2.4,YEAR3=TY_YEAR;
    const k1=S===1?ease(ts/.9)*al:S===2?(1-ease(ts/.8))*al:0;if(k1<=0)return;
    const img=s.images||{};
    ax.save();ax.translate(AR,AR);ax.globalAlpha=k1;
    ax.strokeStyle=rgba(th.sub,.45);ax.lineWidth=.25*ADEG;ax.setLineDash([1.2*ADEG,1*ADEG]);
    ax.beginPath();ax.arc(0,0,RO,0,7);ax.stroke();ax.setLineDash([]);
    sunModel(ax,RS,t,img.sun);
    const p=S===1?Math.min(1,Math.max(0,(ts-.8)/YEAR3)):1,phi=VE-2*Math.PI*p;
    if(p>0){ax.strokeStyle=rgba(th.accent,1);ax.lineWidth=.7*ADEG;ax.shadowColor=rgba(th.glow,.9);ax.shadowBlur=1.2*ADEG*LK.glowK;
      ax.beginPath();ax.arc(0,0,RO,VE-2*Math.PI*p,VE,false);ax.stroke();ax.shadowBlur=0;}
    orbitGlobe(phi,RO,RE,k1,-2*Math.PI*t/DAY,img.earth);
    ax.restore();
  },
  /* Схема солнцестояний и равноденствий на весь купол (отдельный слайд). Та же ориентация и модели, что у tropicalYear:
     четыре положения Земли с осями, названия и даты, длительность сезонов (для Северного полушария) со стрелками
     направления движения, перигелий и афелий на большой оси. Появляется вместе со слайдом; со сцены 1 приглушается —
     перед зрителями рамка с Землёй (LAYOUTS.seasonsScheme). */
  seasonsScheme(s,t,al,th,S,ts){
    const RO=72*ADEG,RE=6*ADEG,RS=8*ADEG,VE=Math.PI/2,DAY=2.4,k2=al;if(k2<=0)return;
    const img=s.images||{},P=(a,r)=>[Math.cos(a)*r,Math.sin(a)*r];
    const globe=(phi,k,rot)=>orbitGlobe(phi,RO,RE,k,rot,img.earth);
    ax.save();ax.translate(AR,AR);ax.globalAlpha=k2;
    ax.strokeStyle=rgba(th.sub,.45);ax.lineWidth=.25*ADEG;ax.setLineDash([1.2*ADEG,1*ADEG]);
    ax.beginPath();ax.arc(0,0,RO,0,7);ax.stroke();ax.setLineDash([]);
      const SC=ORANGE,D2=Math.PI/180;
      // оси равноденствий и солнцестояний через Солнце
      ax.globalAlpha=k2*.6;ax.strokeStyle=rgba(SC,.7);ax.lineWidth=.18*ADEG;ax.setLineDash([.8*ADEG,.8*ADEG]);
      ax.beginPath();ax.moveTo(...P(0,RO-RE));ax.lineTo(...P(Math.PI,RO-RE));ax.moveTo(...P(VE,RO-RE));ax.lineTo(...P(-VE,RO-RE));ax.stroke();
      // большая ось: перигелий (~3 января, через 13 суток после зимнего солнцестояния) — афелий (~4 июля)
      const PER=Math.PI-13*D2,APH=-13*D2;
      ax.globalAlpha=k2;ax.strokeStyle='rgba(235,240,255,.75)';ax.beginPath();ax.moveTo(...P(PER,RO));ax.lineTo(...P(APH,RO));ax.stroke();ax.setLineDash([]);
      sunModel(ax,RS,t,img.sun);   // Солнце — поверх пунктирных осей
      [[PER,'Перигелий','147,1 млн км','~3 января'],[APH,'Афелий','152,1 млн км','~4 июля']].forEach(([a,n,d,dt])=>{
        ax.globalAlpha=k2;ax.fillStyle='#fff';ax.beginPath();ax.arc(...P(a,RO),.8*ADEG,0,7);ax.fill();
        const u=[Math.cos(a),Math.sin(a)];
        aLabel(n,u[0]*(RO+4*ADEG),u[1]*(RO+4*ADEG),2.4*ADEG,600,th.text,th.glow,k2);
        aLabel(d+' · '+dt,u[0]*(RO+7*ADEG),u[1]*(RO+7*ADEG),2*ADEG,400,th.sub,th.glow,k2);
      });
      // сезоны (для Северного полушария) на дугах между точками + стрелки направления движения
      [[VE-Math.PI/4,'Астрономическая весна 92,8 сут'],[-Math.PI/4,'Астрономическое лето 93,6 сут'],
       [-3*Math.PI/4,'Астрономическая осень 89,8 сут'],[3*Math.PI/4,'Астрономическая зима 89,0 сут']].forEach(([a,n])=>{
        const u=[Math.cos(a),Math.sin(a)],tg=[Math.sin(a),-Math.cos(a)];   // касательная по ходу движения (φ убывает)
        aLabel(n,u[0]*(RO-4.5*ADEG),u[1]*(RO-4.5*ADEG),2.2*ADEG,600,SC,th.glow,k2);
        const [x,y]=P(a,RO),h=1.5*ADEG;ax.globalAlpha=k2;ax.fillStyle=rgba(SC,1);ax.beginPath();
        ax.moveTo(x+tg[0]*h,y+tg[1]*h);ax.lineTo(x-tg[0]*h*.6+u[0]*h*.7,y-tg[1]*h*.6+u[1]*h*.7);ax.lineTo(x-tg[0]*h*.6-u[0]*h*.7,y-tg[1]*h*.6-u[1]*h*.7);ax.fill();
      });
      // четыре положения Земли: название и дата — подписи внутрь орбиты
      [[VE,'Весеннее равноденствие','20–21 марта'],[0,'Летнее солнцестояние','21–22 июня'],
       [-VE,'Осеннее равноденствие','22–23 сентября'],[Math.PI,'Зимнее солнцестояние','21–22 декабря']].forEach(([a,n,d])=>{
        globe(a,k2,-2*Math.PI*t/(DAY*3));
        const u=[Math.cos(a),Math.sin(a)],at=r=>[u[0]*(RO-r*ADEG),u[1]*(RO-r*ADEG)];
        aLabel(n,...at(10),3*ADEG,700,th.text,th.glow,k2);
        aLabel(d,...at(13.3),2.4*ADEG,400,th.sub,th.glow,k2);
      });
    // со сцены 1: затемнить три четверти купола, светлой остаётся четверть с Землёй текущей сцены
    // (1 — весна у фронта, 2 — лето справа, 3 — осень сзади, 4 — зима слева); при смене сцены светлый сектор едет
    if(S>=1&&!(S>=5&&ts>1.2)){
      const CEN=[VE,VE,0,-VE,-Math.PI],c1=CEN[Math.min(S,4)],c0=S>1?CEN[Math.min(S-1,4)]:c1,cen=S>=5?c1:c0+(c1-c0)*ease(ts/1.2);
      const kM=(S===1?ease(ts/.8):S>=5?1-ease(ts/1.2):1)*al*.68,rin=RS*2.4,N=96,D2=Math.PI/180;   // сцена 5 — затемнение уходит
      for(let i=0;i<N;i++){
        const a0=i/N*2*Math.PI,a1=(i+1.02)/N*2*Math.PI,am=(a0+a1)/2;
        let d=Math.abs(((am-cen)%(2*Math.PI)+3*Math.PI)%(2*Math.PI)-Math.PI);   // угловое расстояние до центра сектора
        const m=kM*Math.min(1,Math.max(0,(d-38*D2)/(14*D2)));                 // мягкий край: 38°…52°
        if(m<=.003)continue;
        ax.globalAlpha=m;ax.fillStyle='#000';ax.beginPath();ax.arc(0,0,AR,a0,a1);ax.arc(0,0,rin,a1,a0,true);ax.closePath();ax.fill();
      }
      ax.globalAlpha=1;
    }
    ax.restore();
  },
};
// нарисовать видимые анимации купола и загрузить текстуру; возвращает, есть ли что показывать
function drawAnims(){
  let any=false;
  for(let i=0;i<N;i++)if(SKY_ANIMS[SLIDES[i].layout]&&al[i]>.003)any=true;
  if(!any){if(animWas){ax.clearRect(0,0,AW,AW);animWas=false;}return false;}
  ax.clearRect(0,0,AW,AW);
  for(let i=0;i<N;i++){const s=SLIDES[i],f=SKY_ANIMS[s.layout];if(f&&al[i]>.003)f(s,st[i],ease(al[i]),themeOf(s),step[i],stT[i]);}
  gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,animTex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,ac);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  gl.activeTexture(gl.TEXTURE0);
  animWas=true;return true;
}
let skySig='';
/* подписи на небе: s.labels=[{t,x,y,side}] в пикселях картинки sky. Низ букв — к горизонту, верх — к зениту;
   по ширине текст сжат на sinθ/θ, чтобы на куполе не растягивался равнопромежуточной проекцией.
   Рисуется в системе координат с центром купола (уже повёрнутой на skyRotate). */
const SKY_R=SW/2,SKY_DEG=SW/180;   // радиус купола и пикселей на градус на холсте неба
function skyLabel(t,px,py,side,size,th,gapDeg){
  const gap=gapDeg!==undefined?gapDeg*SKY_DEG:size*.45,r=Math.hypot(px,py);
  const tz=Math.max(.02,r/SKY_R*Math.PI/2),squeeze=Math.sin(tz)/tz;  // tz — угол от зенита
  lookFont(sx,size,500);sx.textBaseline='middle';
  sx.fillStyle=rgba(th.sub,1);sx.shadowColor=rgba(th.glow,.7);sx.shadowBlur=size*.35;
  sx.save();sx.translate(px,py);sx.rotate(r>1?Math.atan2(-px,py):0);sx.scale(squeeze,1);
  side=side||'right';
  sx.textAlign=side==='left'?'right':side==='right'?'left':'center';   // 'center' — по центру точки
  const ox=side==='left'?-gap:side==='right'?gap:0,oy=side==='below'?size*.9:side==='above'?-size*.9:0;
  sx.fillText(t,ox,oy);sx.restore();sx.shadowBlur=0;
}
function skyLabels(s,im){
  const th=themeOf(s),size=(s.labelSize||2.4)*SKY_DEG;
  for(const L of s.labels)skyLabel(L.t,L.x/im.width*SW-SKY_R,L.y/im.height*SW-SKY_R,L.side,size,th);
}

/* ---------- разметка неба по шагам (s.marks), координаты — пиксели картинки sky или имена из s.points ----------
   общие поля: step (шаг появления, 0 — сразу), end (шаг, на котором исчезает), delay (с после начала шага),
   life (через сколько секунд после появления исчезнуть само), dur (длительность прорисовки, с).
   типы: path {pts[], closed, dash} · arrow {from, to} · circle {at, r°} · label {at, t, side, gap° — отступ от точки}
         · photo {at — объект, pos — центр фото, src, w° — ширина, t — подпись, tSide: 'above' — подпись над фото, credit — авторство}.
   Линии идут по дугам большого круга, поэтому на куполе они прямые. */
const markSteps=s=>(s.marks||[]).reduce((m,k)=>Math.max(m,k.step||0,Number.isFinite(k.end)?k.end:0),0);
function markVis(m,S,ts){
  const s0=m.step||0,e=Number.isFinite(m.end)?m.end:Infinity,d=m.delay||0;
  if(S<s0)return null;
  let a,p=1;
  if(S===s0){
    a=ease((ts-d)/.6);p=ease((ts-d)/(m.dur||1.4));
    if(m.life!==undefined)a*=1-ease((ts-d-m.life)/.6);
  } else a=m.life!==undefined?0:1;
  if(S>=e)a*=S===e?1-ease(ts/.6):0;
  return a>.003?{a,p}:null;
}
function skyDir(x,y){const r=Math.hypot(x,y),z=r/SKY_R*Math.PI/2,az=Math.atan2(y,x);return[Math.sin(z)*Math.cos(az),Math.sin(z)*Math.sin(az),Math.cos(z)];}
function skyPx(d){const z=Math.acos(Math.max(-1,Math.min(1,d[2]))),az=Math.atan2(d[1],d[0]),r=z/(Math.PI/2)*SKY_R;return[r*Math.cos(az),r*Math.sin(az)];}
// точки дуги большого круга от a до b (доли t0…t1)
function arcPts(a,b,t0,t1){
  const A=skyDir(a[0],a[1]),B=skyDir(b[0],b[1]);
  const om=Math.acos(Math.max(-1,Math.min(1,A[0]*B[0]+A[1]*B[1]+A[2]*B[2]))),so=Math.sin(om)||1e-6,n=Math.max(2,Math.ceil(om*180/1.5));
  const out=[];
  for(let k=0;k<=n;k++){
    const t=t0+(t1-t0)*k/n,ka=Math.sin((1-t)*om)/so,kb=Math.sin(t*om)/so;
    out.push(skyPx([A[0]*ka+B[0]*kb,A[1]*ka+B[1]*kb,A[2]*ka+B[2]*kb]));
  }
  return{pts:out,ang:om};
}
function strokePts(pts){sx.beginPath();pts.forEach((q,k)=>k?sx.lineTo(q[0],q[1]):sx.moveTo(q[0],q[1]));sx.stroke();}
function skyMarks(s,im,S,ts){
  const th=themeOf(s),D=SKY_DEG,P=s.points||{};
  const pt=v=>{const q=typeof v==='string'?P[v]:v;return q?[q[0]/im.width*SW-SKY_R,q[1]/im.height*SW-SKY_R]:null;};
  const base=sx.globalAlpha;
  sx.lineCap='round';sx.lineJoin='round';
  for(const m of s.marks)if(m.src)getImg(m.src);   // начать загрузку фото заранее
  for(const m of s.marks){
    const v=markVis(m,S,ts);if(!v)continue;
    sx.globalAlpha=base*v.a;
    sx.strokeStyle=rgba(m.color||th.accent,1);sx.lineWidth=(m.width||.28)*D;
    sx.shadowColor=rgba(th.glow,.8);sx.shadowBlur=.5*D;
    sx.setLineDash(m.dash?[.9*D,.7*D]:[]);
    if(m.type==='path'){
      const ps=m.pts.map(pt);if(ps.some(q=>!q))continue;
      if(m.closed)ps.push(ps[0]);
      const segs=[];for(let k=0;k+1<ps.length;k++)segs.push(arcPts(ps[k],ps[k+1],0,1));
      const total=segs.reduce((t,g)=>t+g.ang,0);let left=total*v.p;
      for(const g of segs){if(left<=0)break;const f=Math.min(1,left/g.ang);strokePts(f>=1?g.pts:arcPts(g.pts[0],g.pts[g.pts.length-1],0,f).pts);left-=g.ang;}
    } else if(m.type==='arrow'){
      const a=pt(m.from),b=pt(m.to);if(!a||!b)continue;
      const full=arcPts(a,b,0,1),gap=1.4*Math.PI/180/Math.max(full.ang,1e-6);
      const t0=Math.min(.45,gap),t1=Math.max(.55,1-gap),te=t0+(t1-t0)*v.p;
      const g=arcPts(a,b,t0,te).pts;strokePts(g);
      const e=g[g.length-1],f=g[g.length-2],an=Math.atan2(e[1]-f[1],e[0]-f[0]),h=1.3*D;
      sx.setLineDash([]);sx.beginPath();
      sx.moveTo(e[0]-h*Math.cos(an-.45),e[1]-h*Math.sin(an-.45));sx.lineTo(e[0],e[1]);sx.lineTo(e[0]-h*Math.cos(an+.45),e[1]-h*Math.sin(an+.45));
      sx.stroke();
    } else if(m.type==='circle'){
      const c=pt(m.at);if(!c)continue;
      sx.beginPath();sx.arc(c[0],c[1],(m.r||1.6)*D,-Math.PI/2,-Math.PI/2+2*Math.PI*v.p);sx.stroke();
    } else if(m.type==='photo'){
      const c=pt(m.at),o=pt(m.pos),ph=getImg(m.src);if(!c||!o||!ph._ok)continue;
      const w=(m.w||16)*D,h=w*ph.height/ph.width,ring=(m.ring||0)*D;
      // выноска: дуга от объекта к фото, обрезанная у объекта и у края фото
      const g=arcPts(c,o,0,1),dist=g.ang*180/Math.PI*D;
      if(dist>1){const t0=Math.min(.4,(ring+.6*D)/dist),t1=Math.max(t0,1-(Math.min(w,h)/2+.4*D)/dist);
        sx.setLineDash([]);strokePts(arcPts(c,o,t0,t0+(t1-t0)*v.p).pts);}
      // фото: верх к зениту, по ширине сжато на sinθ/θ, как подписи
      const r=Math.hypot(o[0],o[1]),tz=Math.max(.02,r/SKY_R*Math.PI/2),sq=Math.sin(tz)/tz,k=.85+.15*v.p;
      sx.save();sx.translate(o[0],o[1]);sx.rotate(r>1?Math.atan2(-o[0],o[1]):0);sx.scale(sq*k,k);
      sx.globalCompositeOperation='source-over';sx.shadowBlur=0;
      sx.fillStyle='#000';sx.fillRect(-w/2,-h/2,w,h);sx.drawImage(ph,-w/2,-h/2,w,h);
      sx.strokeRect(-w/2,-h/2,w,h);
      const fs=(m.size||s.labelSize||2.4)*D;
      sx.textAlign='center';sx.textBaseline='middle';
      const ty=m.tSide==='above'?-h/2-fs*.95:h/2+fs*.95;   // подпись под фото (к горизонту) или над ним
      if(m.t){lookFont(sx,fs,500);sx.fillStyle=rgba(th.sub,1);sx.fillText(m.t,0,ty);}
      if(m.credit){lookFont(sx,fs*.5,400);sx.fillStyle=rgba(th.sub,.75);sx.fillText(m.credit,0,h/2+fs*(m.t?1.85:.9));}
      sx.restore();sx.globalCompositeOperation='lighter';
    } else if(m.type==='label'){
      const c=pt(m.at);if(!c)continue;
      sx.setLineDash([]);sx.shadowBlur=0;
      skyLabel(m.t,c[0],c[1],m.side,(m.size||s.labelSize||2.4)*D,th,m.gap);
    }
  }
  sx.setLineDash([]);sx.shadowBlur=0;sx.globalAlpha=base;
}
// перерисовать холст неба, только если изменились прозрачности или догрузились картинки
function drawSky(alphas){
  let sig='',any=false;
  for(let i=0;i<N;i++){const s=SLIDES[i];if(s.sky&&alphas[i]>.003){const im=getImg(s.sky);sig+=i+':'+alphas[i].toFixed(3)+(im._ok?'+':'-')+';';if(im._ok)any=true;
    if(s.marks)for(const m of s.marks){const v=markVis(m,step[i],stT[i]);if(v)sig+=v.a.toFixed(2)+v.p.toFixed(2)+(m.src&&getImg(m.src)._ok?'+':'')+',';}}}
  if(sig===skySig)return any;
  skySig=sig;
  sx.globalCompositeOperation='source-over';sx.clearRect(0,0,SW,SW);
  sx.globalCompositeOperation='lighter';     // сумма с весами: перекрёстное затухание без провала яркости
  for(let i=0;i<N;i++){
    const s=SLIDES[i];if(!s.sky||alphas[i]<=.003)continue;
    const im=getImg(s.sky);if(!im._ok)continue;
    sx.save();sx.globalAlpha=ease(alphas[i]);sx.translate(SW/2,SW/2);sx.rotate((s.skyRotate||0)*Math.PI/180);
    sx.drawImage(im,-SW/2,-SW/2,SW,SW);
    if(s.labels)skyLabels(s,im);
    if(s.marks)skyMarks(s,im,step[i],stT[i]);
    sx.restore();
  }
  sx.globalCompositeOperation='source-over';
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,skyTex);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,sc);
  gl.activeTexture(gl.TEXTURE0);
  return any;
}

/* ---------- помощники рисования ---------- */
/* ===== Стиль оформления «Инструмент» (астрономический прибор): латунь, тонкие рамки с уголками видоискателя, почти без
   свечения, светлое начертание с разрядкой. Один набор токенов на все деки; CONFIG.lookOverride — правки отдельных токенов.
   accent / accentGlow — главный цвет отметок и рамок, cool — второй (холодный); rK — доля скругления углов; frameW —
   толщина рамки; glowK — сила свечения текста и линий; panelFill — плотность фона вставок; font — семейство;
   w — замена начертаний (400/600/700 → свои); track — разрядка, доля кегля. */
const LK=Object.assign({accent:[222,190,128],accentGlow:[170,140,90],cool:[150,195,235],rK:0,frameW:2.5,glowK:.2,panelFill:.8,
  font:'"Segoe UI","Clear Sans","Cantarell",system-ui,sans-serif',w:{700:500,600:400,400:300},track:.04},CONFIG.lookOverride||{});
const FONT=LK.font,LW=w=>LK.w[w]||w;
const ORANGE=LK.accent,ORANGE_G=LK.accentGlow,BLUE=LK.cool;
// разрядка и замена начертаний на любом 2D-контексте
const lookFont=(g,size,weight,style)=>{g.font=(style||'normal')+' '+LW(weight)+' '+Math.round(size)+'px '+FONT;try{g.letterSpacing=(LK.track*size).toFixed(1)+'px';}catch(e){}};
const ease=x=>x<0?0:x>1?1:x*x*(3-2*x);
const rgba=(c,a)=>'rgba('+c[0]+','+c[1]+','+c[2]+','+a+')';
const setFont=(size,weight,style)=>lookFont(cx,size,weight,style);
function fitSize(text,maxW,size,weight,min){
  let s=size;setFont(s,weight);
  while(cx.measureText(text).width>maxW&&s>(min||44)){s-=4;setFont(s,weight);}
  return s;
}
function wrap(text,maxW,size,weight,style){
  setFont(size,weight,style);
  const words=String(text).split(/\s+/),lines=[];let line='';
  for(const w of words){
    const test=line?line+' '+w:w;
    if(cx.measureText(test).width>maxW&&line){lines.push(line);line=w;}else line=test;
  }
  if(line)lines.push(line);return lines;
}
// прямоугольник (путь; скругление — LK.rK) и рамка визуализаций и снимков: тонкий контур и уголки видоискателя
function rrect(g,x0,y0,x1,y1,r){r*=LK.rK;g._rr=[x0,y0,x1,y1,r];g.beginPath();g.moveTo(x0+r,y0);g.arcTo(x1,y0,x1,y1,r);g.arcTo(x1,y1,x0,y1,r);g.arcTo(x0,y1,x0,y0,r);g.arcTo(x0,y0,x1,y0,r);g.closePath();}
function frameStroke(g,col){
  col=col||ORANGE;g.save();g.strokeStyle=rgba(col,.95);g.lineWidth=LK.frameW;g.shadowColor=rgba(col,.7);g.shadowBlur=18*LK.glowK;
  const R=g._rr||[0,0,0,0,0],[x0,y0,x1,y1]=R;
  g.globalAlpha*=.35;g.stroke();g.globalAlpha/=.35;g.lineWidth=LK.frameW*2;const L=Math.min(70,(x1-x0)/6,(y1-y0)/6);
  g.beginPath();[[x0,y0,1,1],[x1,y0,-1,1],[x0,y1,1,-1],[x1,y1,-1,-1]].forEach(([x,y,a,b])=>{g.moveTo(x+a*L,y);g.lineTo(x,y);g.lineTo(x,y+b*L);});g.stroke();
  g.restore();
}
/* вопрос залу (сцена 0 раскладок со сценами) — один вид на всех слайдах: кегль QSIZE, перенос на две строки
   (длинный вопрос не ужимается, а переносится; уменьшается, только если и в две строки не влезает) */
const QSIZE=110;
function question(q,t,k,th,S){
  if(k<=0)return;let size=QSIZE,lines=wrap(q,TW-2*M,size,700);
  while(lines.length>2&&size>60){size-=6;lines=wrap(q,TW-2*M,size,700);}
  lines.forEach((l,i)=>rt(l,TW/2,TH*.45+(i-(lines.length-1)/2)*size*1.2,size,700,th.text,th.glow,t,.2,k,S===0?'fade':'none'));
}
/* текст с появлением. mode: fade | rise | letters | none (сразу, без анимации). align: center | left */
function rt(txt,x,y,size,weight,col,glowC,t,delay,al,mode,align,style){
  setFont(size,weight,style);cx.textBaseline='middle';
  if(mode==='letters'){
    const total=cx.measureText(txt).width;
    let px=align==='left'?x:x-total/2;
    cx.textAlign='left';
    for(let i=0;i<txt.length;i++){
      const ch=txt[i],w=cx.measureText(ch).width,k=ease((t-delay-i*.06)/.5)*al;
      cx.shadowColor=rgba(glowC,.8*k);cx.shadowBlur=size*.3*LK.glowK;cx.fillStyle=rgba(col,k);
      cx.fillText(ch,px,y+(1-k)*30);px+=w;
    }
    cx.shadowBlur=0;return;
  }
  const k=mode==='none'?al:ease((t-delay)/.7)*al, dy=mode==='rise'?(1-k)*40:0;
  cx.textAlign=align==='left'?'left':align==='right'?'right':'center';
  cx.shadowColor=rgba(glowC,.8*k);cx.shadowBlur=size*.3*LK.glowK;cx.fillStyle=rgba(col,k);
  cx.fillText(txt,x,y+dy);cx.shadowBlur=0;
}
const imgCache={};
function getImg(src){
  if(!imgCache[src]){const im=new Image();im.onload=()=>{im._ok=true;};im.src=src;imgCache[src]=im;}
  return imgCache[src];
}

/* ---------- раскладки: (слайд, время слайда, прозрачность, тема) ---------- */
/* ===== Вставки слайда planetYears (рисуют в холст вставки PW×PH; tp — секунды с начала сцены, 99 — итог) ===== */
function ptxt(g,txt,x,y,size,weight,col,glow,align,a){
  if(a<=0)return;g.save();g.globalAlpha=Math.min(1,a);lookFont(g,size,weight);g.textAlign=align||'center';
  g.textBaseline='middle';g.shadowColor=rgba(glow,.8);g.shadowBlur=size*.35*LK.glowK;g.fillStyle=rgba(col,1);g.fillText(txt,x,y);g.restore();
}
function panelBox(g){rrect(g,24,24,PLW-24,PLH-24,44);g.fillStyle='rgba(2,2,6,'+LK.panelFill+')';g.fill();}
function panelEdge(g){g.save();rrect(g,24,24,PLW-24,PLH-24,44);frameStroke(g,ORANGE);g.restore();}
function kepler(M,e){let E=M;for(let i=0;i<10;i++)E-=(E-e*Math.sin(E)-M)/(1-e*Math.cos(E));
  return{nu:2*Math.atan(Math.sqrt((1+e)/(1-e))*Math.tan(E/2)),r:1-e*Math.cos(E)};}
// планета сверху (с северного полюса): ось к зрителю, свет от Солнца (sx, sy), флажок на поверхности под углом spin
// (математический угол, против часовой стрелки; поверхность вращается вместе с флажком)
function topPlanet(g,key,x,y,R,spin,sx,sy){
  const dx=sx-x,dy=sy-y,n=Math.hypot(dx,dy)||1,c=Math.cos(spin),s=-Math.sin(spin);
  g.save();g.translate(x,y);planetModel(g,key,R,[1,0,0],-spin,[0,dx/n,-dy/n]);
  g.strokeStyle=rgba(ORANGE,1);g.fillStyle=rgba(ORANGE,1);g.lineWidth=6;g.lineCap='round';
  g.beginPath();g.moveTo(c*R*.6,s*R*.6);g.lineTo(c*R*1.55,s*R*1.55);g.stroke();
  g.beginPath();g.arc(c*R*1.55,s*R*1.55,9,0,7);g.fill();g.restore();
}
function arcArrow(g,x,y,r,a0,a1,col,w){   // дуга со стрелкой; углы холста (по часовой), направление — от a0 к a1
  const ccw=a1<a0;g.save();g.strokeStyle=rgba(col,.95);g.fillStyle=rgba(col,.95);g.lineWidth=w;g.lineCap='round';
  g.beginPath();g.arc(x,y,r,a0,a1,ccw);g.stroke();
  const ex=x+r*Math.cos(a1),ey=y+r*Math.sin(a1),tx=ccw?Math.sin(a1):-Math.sin(a1),ty=ccw?-Math.cos(a1):Math.cos(a1),L=w*3.2;
  g.beginPath();g.moveTo(ex+tx*L,ey+ty*L);g.lineTo(ex-ty*L*.6,ey+tx*L*.6);g.lineTo(ex+ty*L*.6,ey-tx*L*.6);g.closePath();g.fill();g.restore();
}
// 1. Столбики: сколько длится год планеты (Земля — опорный «1 год», синий столбик). Все столбики вверх от общего
// основания 0,1 года; шкала логарифмическая, деления «1 год», «10 лет», «100 лет». Над столбиком — длина года:
// короче земного — в днях («88 дней»), длиннее — в годах, округлённо («≈ 12 лет»); подписи проявляются на своих местах
// после того, как выросли все столбики. Подпись, задевающая соседнюю слева,
// поднимается выше. Под основанием — планета и название (соседние — в два ряда). Подписи не мельче ~2,2° на вставке
// в центре внимания.
const ruN=(n,one,few,many)=>{const a=n%10,b=n%100;return n+' '+(a===1&&b!==11?one:a>=2&&a<=4&&(b<12||b>14)?few:many);};
const yearText=p=>p.key==='earth'?'1 год':p.P<1?ruN(Math.round(p.P*365.25),'день','дня','дней'):'≈ '+ruN(Math.round(p.P),'год','года','лет');
function pyBars(g,ls,tp,t,th){
  panelBox(g);
  ptxt(g,'Сколько длится год',PLW/2,84,56,700,th.text,th.glow,'center',1);
  const X0=80,CW=(PLW-60-X0)/8,Y0=760,K=180,Y=v=>Y0-(Math.log10(v)+1)*K;   // основание — 0,1 года
  g.save();g.strokeStyle='rgba(255,255,255,.2)';g.lineWidth=2;g.setLineDash([10,10]);
  [1,10,100].forEach(v=>{g.beginPath();g.moveTo(X0-10,Y(v));g.lineTo(PLW-56,Y(v));g.stroke();});
  g.setLineDash([]);g.strokeStyle='rgba(255,255,255,.55)';g.lineWidth=3;g.beginPath();g.moveTo(X0-10,Y0);g.lineTo(PLW-56,Y0);g.stroke();g.restore();
  [[10,'10 лет'],[100,'100 лет']].forEach(([v,txt])=>ptxt(g,txt,X0,Y(v)-26,42,600,th.sub,th.glow,'left',1));
  let prev=null;const kl=ls>0?1:ease((tp-3.1)/.7);   // подписи — когда все столбики выросли (последний — к 2,84 с)
  PLANETS.forEach((p,i)=>{
    const x=X0+CW*(i+.5),k=ls>0?1:ease((tp-.8-i*.12)/1.2),H=Y0-Y(p.P),h=H*k,ref=p.key==='earth',txt=yearText(p);
    g.fillStyle=ref?rgba(BLUE,.9):rgba(ORANGE,.9);g.fillRect(x-28,Y0-h,56,h);
    lookFont(g,44,700);const w=g.measureText(txt).width;let y=Y0-H-32;   // место подписи — по полной высоте: не едет за растущим столбиком
    if(prev&&x-prev.x<(w+prev.w)/2+12&&Math.abs(y-prev.y)<56)y=prev.y-56;   // не наезжать на подпись соседа слева
    ptxt(g,txt,x,y,44,700,ref?BLUE:ORANGE,ref?BLUE:ORANGE_G,'center',kl);prev={x,y,w};
    g.save();g.translate(x,Y0+30);planetModel(g,p.key,22,planetAxis(p.tilt,0),0,null);g.restore();
    ptxt(g,p.ru,x,Y0+78+54*(i%2),42,600,th.text,th.glow,'center',1);
  });
  panelEdge(g);
}
// 2. Меркурий. ls 0 — стоит в перигелии, флажок в полдень; 1 — первый оборот вокруг Солнца (флажок → полночь);
// 2 — второй (снова полдень): эллиптическая орбита (e = 0,206), вращение 3:2 (3 оборота вокруг оси за 2 года).
// ls 3 — на той же вставке вид от флажка: двойной восход. Флажок на долготе, где в перигелии Солнце на горизонте;
// у перигелия Меркурий бежит по орбите быстрее, чем вращается (1,55 против 1,5 средней скорости), и Солнце
// на несколько суток идёт назад. Высота Солнца = 1,5·M − ν (M — средняя, ν — истинная аномалия), радиус — по расстоянию.
const MER={e:.2056,P:87.969};
function pyMercury(g,ls,tp,t,th){
  panelBox(g);
  const e=MER.e,kS=ls<3?0:ls===3?ease(tp/1):1,kO=1-kS;
  if(kO>0){   // вид сверху
    const run=v=>Math.max(0,Math.min(MER.P,(tp-.3)*11)),days=ls===0?0:ls===1?run():MER.P+(ls===2?run():MER.P);
    const A=345,sx=640-A*e,sy=505,M=2*Math.PI*days/MER.P,k=kepler(M,e);
    g.save();g.globalAlpha=kO;g.strokeStyle='rgba(255,255,255,.3)';g.lineWidth=3;g.setLineDash([12,10]);g.beginPath();
    g.ellipse(sx+A*e,sy,A,A*Math.sqrt(1-e*e),0,0,7);g.stroke();g.setLineDash([]);
    g.save();g.translate(sx,sy);sunModel(g,52,t);g.restore();
    const a0=k.nu+Math.PI;topPlanet(g,'mercury',sx+A*k.r*Math.cos(a0),sy-A*k.r*Math.sin(a0),60,1.5*M,sx,sy);g.restore();   // перигелий слева
    ptxt(g,'1 сутки на Меркурии = 2 его года',PLW/2,PLH-70,50,700,th.text,th.glow,'center',kO*(ls===2?ease((tp-.3-MER.P/11)/.8):ls>2?1:0));
  }
  if(kS>0){   // двойной восход
    const days=-11+Math.max(0,Math.min(22,(tp-1.2)*1.6)),M=2*Math.PI*days/MER.P,k=kepler(M,e);
    const sx=235,sy=520,A=165;
    g.save();g.globalAlpha=kS;g.strokeStyle='rgba(255,255,255,.3)';g.lineWidth=3;g.setLineDash([10,9]);g.beginPath();
    g.ellipse(sx+A*e,sy,A,A*Math.sqrt(1-e*e),0,0,7);g.stroke();g.setLineDash([]);
    g.save();g.translate(sx,sy);sunModel(g,26,t);g.restore();
    const a0=k.nu+Math.PI;topPlanet(g,'mercury',sx+A*k.r*Math.cos(a0),sy-A*k.r*Math.sin(a0),30,1.5*Math.PI+1.5*M,sx,sy);
    const bx0=450,bx1=1225,by0=140,by1=900,hy=660,PX=82,alt=(1.5*M-k.nu)*180/Math.PI,rs=Math.asin(696000/(57.909e6*k.r))*180/Math.PI;
    g.save();rrect(g,bx0,by0,bx1,by1,24);g.clip();g.fillStyle='#000';g.fillRect(bx0,by0,bx1-bx0,by1-by0);
    g.save();g.translate((bx0+bx1)/2,hy-alt*PX);sunModel(g,rs*PX,t);g.restore();
    const gr=g.createLinearGradient(0,hy,0,by1);gr.addColorStop(0,'#5a524b');gr.addColorStop(1,'#1c1916');
    g.fillStyle=gr;g.fillRect(bx0,hy,bx1-bx0,by1-hy);g.restore();
    rrect(g,bx0,by0,bx1,by1,24);g.strokeStyle='rgba(255,255,255,.35)';g.lineWidth=3;g.stroke();
    g.restore();
    // фазы: центр Солнца поднимается до +0,55° (за 4 сут до перигелия), опускается до −0,55° (через 4 сут), снова встаёт
    const ph=days<-4?'Восход':days<4?'Солнце идёт назад':'Второй восход',kp=kS*ease((tp-1.2)/.6);
    ptxt(g,ph,(bx0+bx1)/2,by0+60,50,700,th.text,th.glow,'center',kp);
    ptxt(g,'Вид от флажка',sx+A*e,sy+A+60,42,600,th.sub,th.glow,'center',kS);
  }
  ptxt(g,'Меркурий',70,90,58,700,ORANGE,ORANGE_G,'left',1);
  panelEdge(g);
}
// 3. Венера сверху: по орбите — против часовой стрелки (год 224,7 сут), вокруг оси — по часовой (243 сут).
// ls 0 — стоит (флажок в полдень); 1 — запуск: двое солнечных суток (по 116,75 земных), остановка снова в полдень.
function pyVenus(g,ls,tp,t,th){
  panelBox(g);
  const PO=224.70,PS=243.02,SD=116.75,days=ls===0?0:Math.max(0,Math.min(2*SD,(tp-.3)*13)),sx=470,sy=500,A=300;
  g.save();g.strokeStyle='rgba(255,255,255,.3)';g.lineWidth=3;g.setLineDash([12,10]);g.beginPath();g.arc(sx,sy,A,0,7);g.stroke();g.restore();
  arcArrow(g,sx,sy,A+42,-1.1,-2.0,ORANGE,8);   // по орбите — против часовой
  g.save();g.translate(sx,sy);sunModel(g,52,t);g.restore();
  const a0=-Math.PI/2+2*Math.PI*days/PO,x=sx+A*Math.cos(a0),y=sy-A*Math.sin(a0),spin=Math.PI/2-2*Math.PI*days/PS;
  topPlanet(g,'venus',x,y,58,spin,sx,sy);
  arcArrow(g,x,y,58*2,-2.6,-.55,BLUE,7);   // вокруг оси — по часовой
  ptxt(g,'вокруг Солнца',1045,360,36,600,th.text,th.glow,'center',1);ptxt(g,'225 сут ↺',1045,415,52,700,ORANGE,ORANGE_G,'center',1);
  ptxt(g,'вокруг своей оси',1045,520,36,600,th.text,th.glow,'center',1);ptxt(g,'243 сут ↻',1045,575,52,700,BLUE,BLUE,'center',1);
  ptxt(g,'Венера',70,90,58,700,ORANGE,ORANGE_G,'left',1);
  panelEdge(g);
}
// 4. Уран: ls 0 — ось без наклона, Солнце справа, вращение видно по меридианам; 1 — ось наклоняется на 97,8° (почти
// на Солнце); 2 — Солнце переходит на другую сторону (через полгода Урана, 42 года): освещён другой полюс.
const URANUS_A=(()=>{const v=[.3,Math.sin(97.8*Math.PI/180),Math.cos(97.8*Math.PI/180)],n=Math.hypot(...v);return v.map(c=>c/n);})();
function meridians(g,R,A,ang,L,a){   // сетка на шаре: 8 меридианов и экватор, поворачивается с планетой; на ночной стороне гаснет
  let e1=[1-A[0]*A[0],-A[0]*A[1],-A[0]*A[2]];if(Math.hypot(...e1)<.2)e1=[-A[1]*A[0],1-A[1]*A[1],-A[1]*A[2]];
  const n1=Math.hypot(...e1);e1=e1.map(v=>v/n1);const e2=[A[1]*e1[2]-A[2]*e1[1],A[2]*e1[0]-A[0]*e1[2],A[0]*e1[1]-A[1]*e1[0]];
  const P=(la,lo)=>[0,1,2].map(j=>Math.cos(la)*(Math.cos(lo)*e1[j]+Math.sin(lo)*e2[j])+Math.sin(la)*A[j]);
  const seg=(p,q,w)=>{if(p[0]<=0||q[0]<=0)return;const lit=Math.min(1,Math.max(0,(p[0]*L[0]+p[1]*L[1]+p[2]*L[2])*2+.25));
    g.strokeStyle='rgba(255,255,255,'+(a*w*(.15+.85*lit))+')';g.beginPath();g.moveTo(p[1]*R,-p[2]*R);g.lineTo(q[1]*R,-q[2]*R);g.stroke();};
  g.save();g.lineWidth=3;
  for(let m=0;m<8;m++){const lo=ang+m*Math.PI/4;for(let i=0;i<36;i++)seg(P(-Math.PI/2+i*Math.PI/36,lo),P(-Math.PI/2+(i+1)*Math.PI/36,lo),.45);}
  for(let i=0;i<72;i++)seg(P(0,i*Math.PI/36),P(0,(i+1)*Math.PI/36),.75);
  g.restore();
}
function pyUranus(g,ls,tp,t,th){
  panelBox(g);
  const kT=ls===0?0:ls===1?ease((tp-.2)/1.8):1,th0=ls<2?0:Math.PI*ease((tp-.2)/2);   // наклон; свет: 0 — справа, π — слева
  const L=[Math.sin(th0),Math.cos(th0),0];
  g.save();rrect(g,24,24,PLW-24,PLH-24,44);g.clip();
  [[1,Math.max(0,Math.cos(th0))],[-1,Math.max(0,-Math.cos(th0))]].forEach(([sd,k])=>{if(k<=0)return;
    g.save();g.globalAlpha=k;g.translate(sd>0?PLW+170:-170,470);sunModel(g,400,t);g.restore();});
  g.restore();
  let A=[URANUS_A[0]*kT,URANUS_A[1]*kT,1-kT+URANUS_A[2]*kT];const n=Math.hypot(...A);A=A.map(v=>v/n);
  const R=260,X=PLW/2,Y=470,ang=2*Math.PI*t/10;
  g.save();g.translate(X,Y);g.strokeStyle='rgba(235,240,255,.9)';g.fillStyle='rgba(235,240,255,.95)';g.lineWidth=7;g.lineCap='round';
  g.beginPath();g.moveTo(-A[1]*R*1.35,A[2]*R*1.35);g.lineTo(A[1]*R*1.35,-A[2]*R*1.35);g.stroke();
  planetModel(g,'uranus',R,A,-ang,L);
  meridians(g,R,A,ang,L,1);
  g.strokeStyle='rgba(235,240,255,.9)';g.lineWidth=7;g.beginPath();g.moveTo(A[1]*R*.97,-A[2]*R*.97);g.lineTo(A[1]*R*1.35,-A[2]*R*1.35);g.stroke();
  g.strokeStyle='rgba(0,0,0,.6)';g.lineWidth=4;g.beginPath();g.arc(A[1]*R,-A[2]*R,16,0,7);g.fill();g.stroke();g.restore();
  ptxt(g,'Уран',70,90,58,700,ORANGE,ORANGE_G,'left',1);
  ptxt(g,ls<2?'Уран лежит на боку':'42 года день, 42 года ночь',PLW/2,PLH-70,50,700,th.text,th.glow,'center',ls===0?0:ease((tp-1.6)/.8));
  panelEdge(g);
}
const GY_GEO={fov:110,tilt:48};   // вставка с галактикой: наклонённый диск во всю ширину вставки (~110°)
/* ===== Галактика (общая модель): тонкий диск с картинкой Млечного Пути (CONFIG.models.milkyWay — вид с северного полюса
   Галактики, центр в центре картинки), наклонённый к зрителю на incl (0 — смотрим сверху, 90° — с ребра): ближний край —
   внизу. rot — поворот в плоскости диска; Млечный Путь вращается по часовой стрелке, если смотреть с севера (рукава
   отстающие) — rot растёт со временем. Поверх диска — объёмное свечение балджа (сплюснуто меньше диска: он толстый).
   Рисует в системе координат g с центром в (0, 0); R — радиус диска (50 000 св. лет) в пикселях.
   galaxyPt(R, incl, r, a) — точка диска на расстоянии r (доля R) под углом a (в плоскости диска, после поворота). */
const GAL_INCL=52*Math.PI/180;
function galaxyModel(g,R,incl,rot,src){
  const im=getImg(src||(CONFIG.models||{}).milkyWay),ci=Math.cos(incl);if(!im._ok){ASSET_MISS++;return false;}
  g.save();g.scale(1,ci);g.rotate(rot);g.drawImage(im,-R,-R,2*R,2*R);g.restore();
  // мягкий край диска: всё вне эллипса прозрачно
  g.save();g.scale(1,ci);g.globalCompositeOperation='destination-in';const m=g.createRadialGradient(0,0,R*.84,0,0,R);
  m.addColorStop(0,'rgba(0,0,0,1)');m.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=m;g.fillRect(-4*R,-4*R,8*R,8*R);g.restore();
  // балдж: выпуклое свечение, по высоте сплюснуто меньше, чем диск
  g.save();g.globalCompositeOperation='lighter';g.scale(1,Math.max(ci,.62));const b=g.createRadialGradient(0,0,0,0,0,R*.2);
  b.addColorStop(0,'rgba(255,235,195,.55)');b.addColorStop(.45,'rgba(255,215,160,.22)');b.addColorStop(1,'rgba(255,200,140,0)');
  g.fillStyle=b;g.beginPath();g.arc(0,0,R*.2,0,7);g.fill();g.restore();
  return true;
}
const galaxyPt=(R,incl,r,a)=>[Math.cos(a)*r*R,Math.sin(a)*r*R*Math.cos(incl)];
function gyDraw(g,S,ts,u,t,th,src){
  const C=[PLW/2,PLH/2],RD=600,ci=Math.cos(GAL_INCL),rot=2*Math.PI*u,rs=GY.sun*2*RD;
  g.save();g.translate(C[0],C[1]);galaxyModel(g,RD,GAL_INCL,rot,src);g.restore();
  const kS=S===1?ease((ts-1.3)/.8):1,a0=Math.PI/2,phi=a0+rot,[px,py]=galaxyPt(RD,GAL_INCL,GY.sun*2,phi),x=C[0]+px,y=C[1]+py;
  g.save();g.globalAlpha=kS*.7;g.strokeStyle=rgba(ORANGE,1);g.lineWidth=3;g.setLineDash([12,10]);g.beginPath();g.ellipse(C[0],C[1],rs,rs*ci,0,0,7);g.stroke();g.setLineDash([]);
  if(u>0){g.globalAlpha=.95;g.strokeStyle=rgba(ORANGE,1);g.lineWidth=7;g.beginPath();g.ellipse(C[0],C[1],rs,rs*ci,0,a0,phi);g.stroke();}
  g.globalAlpha=kS;let gr=g.createRadialGradient(x,y,0,x,y,22);gr.addColorStop(0,'rgba(255,245,200,1)');gr.addColorStop(.4,'rgba(255,215,120,.9)');gr.addColorStop(1,'rgba(255,190,90,0)');
  g.fillStyle=gr;g.beginPath();g.arc(x,y,22,0,7);g.fill();g.strokeStyle='rgba(255,255,255,.9)';g.lineWidth=3;g.beginPath();g.arc(x,y,26,0,7);g.stroke();g.restore();
  const kL=S===4?ease((ts-.2)/1):0;
  ptxt(g,'Солнце',x+38,y,40,700,ORANGE,ORANGE_G,'left',kS*(1-kL));
  if(kL>0){   // лупа: орбита у Солнца горизонтальна, Солнце идёт влево (по часовой), след — справа
    const LX=x+300,LY=y+40,LR=160,X0=112,v=ease((ts-1)/2.5),xs=X0*(1-2*v);
    g.save();g.globalAlpha=kL;g.strokeStyle=rgba(ORANGE,.95);g.lineWidth=3;g.beginPath();
    g.moveTo(x+18,y-20);g.lineTo(LX-LR*.55,LY-LR*.84);g.moveTo(x+18,y+20);g.lineTo(LX-LR*.55,LY+LR*.84);g.stroke();
    g.beginPath();g.arc(LX,LY,LR,0,7);g.save();g.clip();g.fillStyle='rgba(5,6,14,.97)';g.fill();
    let sd=77;const rn=()=>(sd=(sd*16807)%2147483647)/2147483647;
    for(let i=0;i<220;i++){const a=rn()*2*Math.PI,r=Math.sqrt(rn())*LR;g.fillStyle='rgba(220,225,255,'+(.2+rn()*.6)+')';const z=1+rn()*2.5;g.fillRect(LX+Math.cos(a)*r,LY+Math.sin(a)*r,z,z);}
    g.translate(LX,LY);g.strokeStyle=rgba(ORANGE,.55);g.lineWidth=3;g.setLineDash([10,8]);g.beginPath();g.moveTo(-LR,0);g.lineTo(LR,0);g.stroke();g.setLineDash([]);
    g.strokeStyle=rgba(ORANGE,1);g.lineWidth=8;g.lineCap='round';g.beginPath();g.moveTo(X0,0);g.lineTo(xs,0);g.stroke();
    g.fillStyle='rgba(255,255,255,.95)';g.beginPath();g.arc(X0,0,7,0,7);g.fill();
    gr=g.createRadialGradient(xs,0,0,xs,0,20);gr.addColorStop(0,'rgba(255,245,200,1)');gr.addColorStop(.4,'rgba(255,215,120,.9)');gr.addColorStop(1,'rgba(255,190,90,0)');
    g.fillStyle=gr;g.beginPath();g.arc(xs,0,20,0,7);g.fill();g.restore();
    g.strokeStyle=rgba(ORANGE,1);g.lineWidth=5;g.beginPath();g.arc(LX,LY,LR,0,7);g.stroke();g.restore();
    ptxt(g,'≈ 0,13%',LX,LY-62,58,700,ORANGE,ORANGE_G,'center',kL*ease((ts-3.3)/.8));   // 300 тыс. / 230 млн лет
    ptxt(g,'галактического',LX,LY+48,32,600,th.text,th.glow,'center',kL*ease((ts-3.3)/.8));ptxt(g,'года',LX,LY+88,32,600,th.text,th.glow,'center',kL*ease((ts-3.3)/.8));
  }
}
const PY_PANELS=[pyBars,pyMercury,pyVenus,pyUranus],PY_ARR=[2,3,7,9,12];   // сцена прихода каждой вставки (+ конец)
const LAYOUTS={
  /* @models seasonsTilt — «Чем отличается зима от лета?» Перед зрителями (текстовый экран) крупная вращающаяся Земля
     (общая модель, вид сбоку) в оранжевой скруглённой рамке; свет — Солнце у края рамки (часть диска с короной). Сцены (steps: 3): 0 — вопрос; 1 — Земля без наклона,
     свет справа: одна половина всегда освещена; 2 — ось плавно наклоняется на 23,4° к Солнцу — на севере лето
     (полярный день: Арктика освещена весь оборот); 3 — свет переходит на другую сторону — на севере зима.
     Подписи по умолчанию, можно заменить через s.captions[1..3]. */
  seasonsTilt(s,t,al,th,S,ts){
    S=S||0;ts=ts===undefined?99:ts;
    const q=s.title||'Чем отличается зима от лета?';
    const kq=S===0?al:S===1?al*(1-ease(ts/.6)):0;
    question(q,t,kq,th,S);
    const kE=S===1?ease((ts-.3)/1)*al:S>1?al:0;if(kE<=0)return;
    const TILT=23.44*Math.PI/180,tau=S<2?0:S===2?TILT*ease(ts/1.6):TILT;
    const th0=S<3?0:Math.PI*ease(ts/1.8);                     // свет: 0 — справа, π — слева
    const L=[Math.sin(th0),Math.cos(th0),0],A=[0,Math.sin(tau),Math.cos(tau)];   // x — к зрителю, y — вправо, z — вверх
    const cx0=TW/2,cy0=TH*.5,R=300,RR=180;                    // RR — разрешение глобуса, R — размер на экране
    // рамка визуализации (общая, frameStroke) и Солнце у её края — часть огромного диска с короной (общая модель).
    // Свет справа — Солнце справа; в сцене 3 оно плавно гаснет справа и появляется слева
    const FX0=240,FX1=TW-240,FY0=100,FY1=995,FR=44;
    const frame=()=>rrect(cx,FX0,FY0,FX1,FY1,FR);
    const SR=430;
    const sunAt=(side,k)=>{if(k<=0)return;
      cx.save();frame();cx.clip();cx.globalAlpha=k;cx.translate(side>0?FX1+260:FX0-260,cy0);
      sunModel(cx,SR,t);cx.restore();};
    sunAt(1,kE*Math.max(0,Math.cos(th0)));sunAt(-1,kE*Math.max(0,-Math.cos(th0)));
    // ось: концы снаружи диска (полюса на краю), рисуется до и после глобуса
    const ax2=Math.sin(tau),ay2=-Math.cos(tau);
    cx.save();cx.globalAlpha=kE;cx.strokeStyle='rgba(235,240,255,.95)';cx.lineWidth=7;cx.lineCap='round';
    cx.beginPath();cx.moveTo(cx0-ax2*R*1.32,cy0-ay2*R*1.32);cx.lineTo(cx0+ax2*R*1.32,cy0+ay2*R*1.32);cx.stroke();cx.restore();
    const g=globeRender(tiltCv,(CONFIG.models||{}).earth,RR,A,-2*Math.PI*t/4,L);
    if(g){cx.save();cx.globalAlpha=kE;cx.drawImage(g,cx0-R,cy0-R,2*R,2*R);
      // экватор (видим с ребра — линия, перпендикулярная оси) и северный полюс
      cx.strokeStyle=rgba(ORANGE,.7);cx.lineWidth=3;cx.setLineDash([14,10]);
      cx.beginPath();cx.moveTo(cx0+ay2*R*-1,cy0-ax2*R*-1);cx.lineTo(cx0+ay2*R,cy0-ax2*R);cx.stroke();cx.setLineDash([]);
      cx.fillStyle='#fff';cx.beginPath();cx.arc(cx0+ax2*R,cy0+ay2*R,10,0,7);cx.fill();cx.restore();}
    rt('С',cx0+ax2*R*1.47,cy0+ay2*R*1.47,48,700,th.text,th.glow,t,0,kE,'none');
    cx.save();cx.globalAlpha=kE;frame();frameStroke(cx,ORANGE);cx.restore();
    // подписи сцен — внизу экрана, сменяют друг друга
    const cap=s.captions||[],C=[null,cap[1]||'Земля без наклона',cap[2]||'Ось наклонена на 23,4° — на севере лето',cap[3]||'Земля с другой стороны от Солнца — на севере зима'];
    for(let k=1;k<=3;k++){const a2=S===k?ease((ts-(k===1?.6:1))/.7)*al:0;
      if(a2>0)rt(C[k],TW/2,TH*.91,fitSize(C[k],TW-2*M,64,600,44),600,th.text,th.glow,t,0,a2,'none');}
  },
  /* @models cosmicCalendar — «Вся история Вселенной в виде календаря» (steps: 9). Всё — на куполе (SKY_ANIMS.cosmicCalendar),
     здесь заголовок (сцена 0) и, в сценах приближения 7–9, сверху подпись окна: «Последний час / минута / секунда года». */
  cosmicCalendar(s,t,al,th,S,ts){
    S=S||0;ts=ts===undefined?99:ts;
    const kq=S===0?al:S===1?al*(1-ease(ts/.6)):0,q=s.title||'Вся история Вселенной в виде календаря';
    question(q,t,kq,th,S);
    if(S>=7&&S<=9){const txt=['Последний час года','Последняя минута года','Последняя секунда года'][S-7],a=al*ease((ts-ccDur(S)*.5)/.8);
      if(a>0){setFont(78,700);const w=cx.measureText(txt).width+100;
        cx.save();cx.globalAlpha=a*.75;rrect(cx,TW/2-w/2,TH*.08-62,TW/2+w/2,TH*.08+62,40);cx.fillStyle='#000';cx.fill();cx.restore();
        rt(txt,TW/2,TH*.08,78,700,th.text,th.glow,t,0,a,'none');}}
  },
  /* @models noCenter — «Где центр Вселенной?» (steps: 4). Купол — SKY_ANIMS.noCenter. Экран: 0 — вопрос;
     3 — сверху «Смотрим из другой галактики»; 4 — вывод «Центра нет» + «все далёкие галактики ещё сильнее удаляются». */
  noCenter(s,t,al,th,S,ts){
    S=S||0;ts=ts===undefined?99:ts;
    const kq=S===0?al:S===1?al*(1-ease(ts/.6)):0,q=s.title||'Где центр Вселенной?';
    question(q,t,kq,th,S);
    const pill=(y,txt,size,a,col)=>{if(a<=0)return;setFont(size,700);const w=cx.measureText(txt).width+90;
      cx.save();cx.globalAlpha=a*.75;rrect(cx,TW/2-w/2,y-size*.8,TW/2+w/2,y+size*.8,size*.5);cx.fillStyle='#000';cx.fill();cx.restore();
      rt(txt,TW/2,y,size,700,col||th.text,th.glow,t,0,a,'none');};
    if(S===3)pill(TH*.08,'Смотрим из другой галактики',72,al*ease((ts-.3)/.8));
    if(S===4){pill(TH*.08,'Центра нет',96,al*ease((ts-2.6)/.8),ORANGE);
      pill(TH*.2,'все далёкие галактики ещё сильнее удаляются',62,al*ease((ts-3.2)/.8));}
  },
  /* @models galacticYear — «Что такое галактический год?» (steps: 4). Галактика — общая модель galaxyModel (диск под
     углом GAL_INCL) на большой вставке перед зрителями (GY_GEO),
     поворачивается по часовой стрелке (так вращается Млечный Путь, если смотреть с севера; рукава отстающие).
     0 — вопрос; 1 — картинка, отмечено Солнце и его орбита; 2 — оборот: Солнце оставляет след, сверху счётчик
     «прошло: N млн лет» → «1 галактический год ≈ 230 млн лет»; 3 — слева вставка «Возраст Солнца 4,6 млрд лет ·
     ≈ 20 оборотов», сверху — «Солнце прошло ≈ 20 оборотов»; 4 — вставка слева уходит, лупа у Солнца: путь за 300 тыс. лет
     с появления человека — ≈ 0,13% галактического года (увеличение ×135). */
  galacticYear(s,t,al,th,S,ts){
    S=S||0;ts=ts===undefined?99:ts;
    const kq=S===0?al:S===1?al*(1-ease(ts/.6)):0,q=s.title||'Что такое галактический год?';
    question(q,t,kq,th,S);
    if(S<1)return;
    const src=(s.images||{}).galaxy||(CONFIG.models||{}).milkyWay,ok=!!(src&&getImg(src)._ok),u=gyTurn(S,ts);
    const live=!ok||S===2||S===4||(S===1&&ts<2.5);
    panel(0,0,al*(S===1?ease((ts-.3)/1.4):1),g=>gyDraw(g,S,ts,u,t,th,src),live?null:'st'+S,0,GY_GEO);
    if(S<2)return;
    const kc=S===2?ease(ts/.6)*al:al,kd=S===2?ease((ts-.5-GY.turn)/.8):1,kh=S===4?ease((ts-.2)/.8):0,y0=TH*.08;
    const pill=(y,w,a)=>{cx.save();cx.globalAlpha=a*.75;rrect(cx,TW/2-w/2,y-62,TW/2+w/2,y+62,40);cx.fillStyle='#000';cx.fill();cx.restore();};
    setFont(78,700);const fw=cx.measureText('000').width,l1='прошло: ',l2=' млн лет',w1=cx.measureText(l1).width,w2=cx.measureText(l2).width,W=w1+fw+w2;
    const fin='1 галактический год ≈ 230 млн лет',age='Солнце прошло ≈ 20 оборотов',hum='С появления человека — 300 тыс. лет',
      wf=cx.measureText(fin).width,wa=cx.measureText(age).width,wh=Math.min(cx.measureText(hum).width,TW-2*M-100),ka=S===3?ease((ts-.2)/.8):S>3?1:0;
    pill(y0,lerp(lerp(lerp(W,wf,kd),wa,ka),wh,kh)+100,kc);
    if(kd<1){const x0=TW/2-W/2,a=kc*(1-kd);cx.save();cx.textBaseline='middle';cx.shadowColor=rgba(th.glow,.8*a);cx.shadowBlur=24*LK.glowK;
      cx.fillStyle=rgba(th.text,a);cx.textAlign='left';cx.fillText(l1,x0,y0);cx.fillText(l2,x0+w1+fw,y0);
      cx.fillStyle=rgba(th.accent,a);cx.textAlign='right';cx.fillText(String(Math.round(GY.year*u)),x0+w1+fw,y0);cx.restore();}
    if(kd>0&&ka<1)rt(fin,TW/2,y0,78,700,th.text,th.glow,t,0,kc*kd*(1-ka),'none');
    if(ka>0&&kh<1)rt(age,TW/2,y0,78,700,th.text,th.glow,t,0,kc*ka*(1-kh),'none');   // главное число сцены 3 — перед зрителями
    if(kh>0)rt(hum,TW/2,y0,fitSize(hum,TW-2*M-120,78,700),700,th.text,th.glow,t,0,kc*kh,'none');
    if(S>=3)panel(1,-92,al*(S===3?ease((ts-.2)/1):1-ease(ts/.8)),g=>{   // в сцене 4 уходит: внимание — на лупу
      panelBox(g);
      ptxt(g,'Возраст Солнца',PLW/2,170,76,600,th.text,th.glow,'center',1);
      ptxt(g,'4,6 млрд лет',PLW/2,320,130,700,ORANGE,ORANGE_G,'center',1);
      g.save();g.strokeStyle='rgba(255,255,255,.25)';g.lineWidth=3;g.beginPath();g.moveTo(240,450);g.lineTo(PLW-240,450);g.stroke();g.restore();
      ptxt(g,'≈ 20 оборотов',PLW/2,590,130,700,ORANGE,ORANGE_G,'center',1);
      ptxt(g,'вокруг центра Галактики',PLW/2,740,80,600,th.sub,th.glow,'center',1);
      panelEdge(g);},'age',1,{fov:34,tilt:62});   // слева, азимут −92°: не заходит на круг галактики
  },
  /* @models planetYears — «Сколько длится год на других планетах?» (steps: 11). Купол — SKY_ANIMS.planetYears.
     0 — вопрос; 1 — орбиты, планеты в линию у фронта; 2 — линия уезжает направо, перед зрителями вставка со столбиками
     «сколько длится год» (все вверх, Земля — опорный «1 год»; дни / ≈ годы; логарифмическая шкала). Дальше вставки-факты (сцены — клики):
     3 — планеты, Солнце и орбиты гаснут, приходит Меркурий сверху (стоит), 4 — первый оборот (полдень → полночь),
     5 — второй (снова полдень), 6 — на той же вставке вид от флажка: двойной восход; 7 — Венера, 8 — запуск;
     9 — Уран без наклона оси, вращается, 10 — ось наклоняется на 97,8°, 11 — Солнце переходит на другую сторону.
     Новая вставка приходит справа и поворачивает все прежние вокруг зенита на 90° влево; все остаются на куполе
     (отодвинутые — меньше и ниже, см. panel). */
  planetYears(s,t,al,th,S,ts){
    S=S||0;ts=ts===undefined?99:ts;
    const kq=S===0?al:S===1?al*(1-ease(ts/.6)):0,q=s.title||'Сколько длится год на других планетах?';
    question(q,t,kq,th,S);
    if(S<2)return;
    let cnt=-1;PY_ARR.forEach((a,k)=>{if(S>=a)cnt=k;});
    const c=S===PY_ARR[cnt]&&cnt>0?cnt-1+ease(ts/1.8):cnt;
    PY_PANELS.forEach((f,k)=>{if(k>cnt)return;const d=k-c;
      let a=d>0?1-d:1;if(S===2&&k===0)a*=ease((ts-.6)/1);a*=al;if(a<=.003)return;
      const live=k===cnt,ls=live?S-PY_ARR[k]:PY_ARR[k+1]-1-PY_ARR[k];
      panel(k,d*90,a,g=>f(g,ls,live?ts:99,t,th),live?null:'hold',Math.abs(d));
    });
  },
  /* @models tropicalYear — «Что такое астрономический год?» и високосный год (steps: 7). Купол (SKY_ANIMS.tropicalYear):
     сцена 1 — оборот Земли. Текстовый экран (здесь): 0 — вопрос; 1 — строка-счётчик «365 сут 5 ч 48 мин» (одна строка
     до конца слайда, плавно перестраивается), «1 сутки = 24 часа»; 2 — «> 365 суток», в рамке настоящая Земля и
     «календарная» копия впереди; 3 — «5 ч 48 мин ≈ 6 часов»; 4 — «За 4 года ≈ 24 часа = 1 сутки»;
     5 — таблица «Правило 4/100/400» полосами «отстаёт / спешит» (1–4 год); 6 — 4 год високосный (+1 сутки → спешит 45 мин);
     7 — столетия: 100/200/300 не високосные, 400 — високосный. Схема сезонов — отдельный слайд seasonsScheme. */
  tropicalYear(s,t,al,th,S,ts){
    S=S||0;ts=ts===undefined?99:ts;
    const k=S===0?al:S===1?al*(1-ease(ts/.6)):0;
    const q=s.title||'Что такое астрономический год?';
    question(q,t,k,th,S);
    const SCH=s.steps||2;
    const vis=(a,b)=>S<a||S>b?0:S===a?ease(ts/.8)*al:al;   // видно со сцены a по сцену b включительно
    const GREEN=[130,230,150],RED=[255,125,105];
    // ---- строка-счётчик (сцены 1–6), куски плавно перестраиваются ----
    //  сцена 1: [365 сут][5 ч 48 мин] — счёт; 2: + [> 365 суток], строка сдвигается влево; 3–6: [5 ч 48 мин][≈ 6 часов]
    if(S>=1&&S<=SCH){
      const p=S===1?Math.min(1,Math.max(0,(ts-.8)/TY_YEAR)):1;
      const m=p<1?Math.floor(365.2422*p*1440):365*1440+5*60+48;
      const FS=84,Y=TH*.075;setFont(FS,700);const tw=x=>cx.measureText(x).width;
      // ширина числовых полей — по самому широкому значению (365, 23, 59), чтобы цифры не прыгали и не было дыр
      const w3=tw('365'),w2=Math.max(tw('23'),tw('59'),tw('00'));
      const P={A:[[String(Math.floor(m/1440)),w3,'r',th.accent],[' сут',tw(' сут'),'l',th.accent]],
        B:[[' '+Math.floor(m%1440/60),tw(' ')+w2,'r',th.accent],[' ч ',tw(' ч '),'l',th.accent],[String(m%60),w2,'r',th.accent],[' мин',tw(' мин'),'l',th.accent]],
        C:[['   >  365 суток',tw('   >  365 суток'),'l',th.text]],
        D:[['   ≈ 6 часов',tw('   ≈ 6 часов'),'l',th.text]]};
      const W=n=>P[n].reduce((w,f)=>w+f[1],0);
      const lay=list=>{const tot=list.reduce((w,n)=>w+W(n),0);let x=TW/2-tot/2;const o={};for(const n of list){o[n]=x;x+=W(n);}return o;};
      const ST=k=>k<=1?['A','B']:k===2?['A','B','C']:['B','D'];
      const cur=ST(S),prev=ST(S-1),Lc=lay(cur),Lp=lay(prev),e=ease(ts/.9);
      const gAl=S===1?ease(ts/.9)*al:al;   // строка остаётся до конца слайда
      for(const n of ['A','B','C','D']){
        const inC=cur.includes(n),inP=prev.includes(n);if(!inC&&!inP)continue;
        const x=inC&&inP?Lp[n]+(Lc[n]-Lp[n])*e:inC?Lc[n]:Lp[n];
        const k=inC&&inP?1:inC?ease((ts-.7)/.6):1-ease(ts/.5);
        let xx=x;
        cx.save();cx.textBaseline='middle';cx.shadowBlur=FS*.3;
        for(const [txt,w,a2,col] of P[n]){cx.textAlign=a2==='r'?'right':'left';cx.shadowColor=rgba(th.glow,.8*k*gAl);
          cx.fillStyle=rgba(col,k*gAl);cx.fillText(txt,a2==='r'?xx+w:xx,Y);xx+=w;}
        cx.restore();
      }
      if(S===1&&p>=1)rt('1 сутки = 24 часа',TW/2,Y+92,54,400,th.sub,th.glow,t,0,al*ease((ts-.8-TY_YEAR)/.8),'none');
    }
    if(SCH<5)return;   // дальше — сцены про високосный год: steps 5 — до 29 февраля, steps 8 — и правило 4/100/400
    // ---- сцена 4: «За 4 года ≈ 24 часа = 1 сутки» под строкой; в сцене 5 гаснет, вместо неё — таблица ----
    const k4t=S===4?ease((ts-.2)/.8)*al:S===5?al:S===6?(1-ease(ts/.5))*al:0;
    if(k4t>0)rt('За 4 года ≈ 24 часа = 1 сутки',TW/2,TH*.22,fitSize('За 4 года ≈ 24 часа = 1 сутки',TW-2*M,84,600,48),600,th.text,th.glow,t,0,k4t,'none');
    // ---- сцена 2: календарное положение против реального ----
    const k2=vis(2,2);
    if(k2>0){
      const X0=300,X1=TW-300,Y0=165,Y1=950;
      cx.save();cx.globalAlpha=k2;rrect(cx,X0,Y0,X1,Y1,44);cx.clip();
      // участок орбиты (вид со стороны Солнца, крупно): Земля движется слева направо
      const Rc=2400,ccx=TW/2,ccy=TH*.56+Rc,pa=a=>[ccx+Rc*Math.sin(a),ccy-Rc*Math.cos(a)];
      cx.strokeStyle=rgba(th.sub,.55);cx.lineWidth=5;cx.setLineDash([22,16]);
      cx.beginPath();cx.arc(ccx,ccy,Rc,-Math.PI/2-.34,-Math.PI/2+.34);cx.stroke();cx.setLineDash([]);
      const aR=-.075,aC=.105,grow=.35+.65*ease(ts/1.2),RE=105*grow;
      const [vx,vy]=pa(aC);   // отметка весеннего равноденствия
      cx.fillStyle=rgba(th.accent,1);cx.beginPath();cx.arc(vx,vy,13,0,7);cx.fill();
      const arr=pa(.27);cx.fillStyle=rgba(th.sub,.8);cx.beginPath();   // стрелка направления движения
      cx.moveTo(arr[0]+26,arr[1]+4);cx.lineTo(arr[0]-14,arr[1]-14);cx.lineTo(arr[0]-10,arr[1]+18);cx.fill();
      // календарная копия убегает вперёд к отметке
      const gp=ease((ts-1.3)/1.2),ag=aR+(aC-aR)*gp,[gx,gy]=pa(ag),[rx,ry]=pa(aR),rot=-2*Math.PI*t/2.4;
      if(gp>0){cx.save();cx.globalAlpha=k2*.38*Math.min(1,gp*2);cx.translate(gx,gy);earthModel(cx,RE,0,rot);cx.restore();}
      cx.save();cx.translate(rx,ry);earthModel(cx,RE,0,rot);cx.restore();
      cx.restore();
      const kl=k2*ease((ts-2.4)/.7);
      rt('по календарю',gx,gy-RE-70,46,600,th.text,th.glow,t,0,kl*.8,'none');
      rt('на самом деле',rx,ry-RE-70,46,600,th.text,th.glow,t,0,kl,'none');
      cx.save();cx.globalAlpha=k2;rrect(cx,X0,Y0,X1,Y1,44);frameStroke(cx,ORANGE);cx.restore();
      rt('Отличие календарного положения от реального',TW/2,TH*.915,fitSize('Отличие календарного положения от реального',TW-2*M,60,600,44),600,th.text,th.glow,t,0,k2*ease((ts-2.6)/.8),'none');
    }
    // ---- сцена 5: календарь «Февраль 2028» (високосный год), обведено 29 февраля ----
    const kc=S===5?ease((ts-.2)/.8)*al:S===6?(1-ease(ts/.5))*al:0;
    if(kc>0){
      const X0=640,X1=TW-640,Y0=330,Y1=1030,cw=100,ch=96,gx=TW/2-3.5*cw,gy=Y0+205;
      cx.save();cx.globalAlpha=kc;rrect(cx,X0,Y0,X1,Y1,40);cx.fillStyle='rgba(10,8,14,.55)';cx.fill();frameStroke(cx,ORANGE);cx.restore();
      rt('Февраль 2028',TW/2,Y0+70,62,700,ORANGE,ORANGE_G,t,0,kc,'none');
      ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].forEach((d,i)=>rt(d,gx+(i+.5)*cw,Y0+145,38,600,i>4?[255,140,120]:th.sub,th.glow,t,0,kc,'none'));
      for(let day=1;day<=29;day++){const pos=day,col=pos%7,row=Math.floor(pos/7);   // 1 февраля 2028 — вторник
        const x=gx+(col+.5)*cw,y=gy+row*ch;
        rt(String(day),x,y,44,day===29?800:500,col>4?[255,140,120]:th.text,th.glow,t,0,kc,'none');
        if(day===29){const kk=kc*ease((ts-1)/.8),pul=1+.06*Math.sin(t*3);
          cx.save();cx.globalAlpha=kk;cx.strokeStyle=rgba(ORANGE,1);cx.lineWidth=7;cx.shadowColor=rgba(ORANGE_G,.9);cx.shadowBlur=20*LK.glowK;
          cx.beginPath();cx.ellipse(x,y,48*pul,40*pul,0,0,7);cx.stroke();cx.restore();}}
    }
    // ---- сцены 6–8: таблица «Правило 4/100/400» — расхождение календаря с Солнцем ----
    // В каждой строке полоса от нуля: вправо — календарь отстаёт (оранжевая), влево — спешит (голубая).
    // 1–4 год: отставание растёт по 5 ч 48 мин 45 с. 4 год (сцена 5): +1 сутки → спешит 45 мин.
    // Столетия (сцена 6): за 25 циклов календарь убегает вперёд на 18 ч 45 мин; пропуск 29 февраля (+24 ч) возвращает
    // его назад: 100, 200, 300 — не високосные; к 400-му году он спешит всего на 3 ч — пропуск дал бы +21 ч, поэтому
    // 400-й год високосный. Значения: часы, + — отстаёт, − — спешит; [до решения, после решения].
    const k4=vis(6,8);
    if(k4>0){
      const X0=200,X1=TW-200,Y0=175,Y1=1010,r0=372,dy=72,BX=1010,BH=300,H24=BH/24;
      cx.save();cx.globalAlpha=k4;rrect(cx,X0,Y0,X1,Y1,44);frameStroke(cx,ORANGE);cx.restore();
      rt('Правило 4/100/400',TW/2,Y0+62,62,700,ORANGE,ORANGE_G,t,0,k4,'none');
      const LATE=ORANGE,EARLY=BLUE;
      rt('← спешит',BX-14,Y0+128,38,500,EARLY,EARLY,t,0,k4,'none','right');
      rt('отстаёт →',BX+14,Y0+128,38,500,LATE,LATE,t,0,k4,'none','left');
      const hm=v=>{const a=Math.floor(Math.abs(v)*60+1e-6),h=Math.floor(a/60),mi=a%60;
        return (v>=0?'отстаёт ':'спешит ')+(h?h+' ч ':'')+(mi||!h?mi+' мин':'').trim();};
      const R=[ // [год, до, после, решение, сцена появления, сцена решения]
        ['1 год',5.8125,null,['не високосный',RED],6],['2 год',11.625,null,['не високосный',RED],6],['3 год',17.4375,null,['не високосный',RED],6],
        ['4 год',23.25,-.75,['високосный',GREEN],6,7],
        ['…',null,null,null,8],
        ['100 год',-18.75,5.25,['не високосный',RED],8,8],['200 год',-13.5,10.5,['не високосный',RED],8,8],
        ['300 год',-8.25,15.75,['не високосный',RED],8,8],['400 год',-3,-3,['високосный',GREEN],8,8]];
      // нулевая линия
      const zk=k4;cx.save();cx.globalAlpha=zk;cx.strokeStyle='rgba(235,240,255,.55)';cx.lineWidth=3;
      cx.beginPath();cx.moveTo(BX,r0-36);cx.lineTo(BX,r0+8*dy+36);cx.stroke();cx.restore();
      R.forEach((r,i)=>{
        const [yr,v0,v1,dec,sa,sd]=r,ord=sa===6?i:i-4,y=r0+i*dy;
        const ka=S<sa?0:S===sa?ease((ts-.3-ord*.45)/.6)*al:k4;if(ka<=0)return;
        rt(yr,430,y,50,600,th.text,th.glow,t,0,ka,'none','right');
        if(v0===null)return;
        // момент решения: в сцене решения, после появления строки
        let f=0;if(sd!==undefined&&S>=sd){f=S>sd?1:ease((ts-(sd===sa?.3+ord*.45+.7:.4))/.7);}
        const v=v1===null?v0:v0+(v1-v0)*f,w=Math.abs(v)*H24,col=v>=0?LATE:EARLY;
        cx.save();cx.globalAlpha=ka;cx.fillStyle=rgba(col,.85);cx.shadowColor=rgba(col,.6);cx.shadowBlur=10*LK.glowK;
        rrect(cx,v>=0?BX:BX-w,y-17,v>=0?BX+w:BX,y+17,8);if(w>2)cx.fill();cx.restore();
        const txt=v1===null?hm(v0):(f<.5?hm(v0):hm(v1)),kt=v1===null?1:Math.abs(1-2*f);
        rt(txt,BX+BH+40,y,42,500,col,col,t,0,ka*Math.max(.25,kt),'none','left');
        const kd=v1===null?ka:ka*Math.min(1,f*2);   // без решения (1–3 год) — подпись сразу со строкой
        if(dec&&kd>0)rt(dec[0],455,y,40,700,dec[1],dec[1],t,0,kd,'none','left');
      });
    }
  },
  /* @models seasonsScheme — схема года на куполе (SKY_ANIMS.seasonsScheme); перед зрителями (steps: 4) в оранжевой рамке
     Земля и неподвижное Солнце справа (часть диска у края рамки). Камера летит вместе с Землёй по орбите, Солнце всегда
     справа, граница дня и ночи всегда вертикальна; ось Земли сохраняет направление в пространстве, поэтому для камеры
     поворачивается: 1 — весеннее равноденствие: ось наклонена вглубь, от зрителя (полюса на границе дня и ночи);
     2 — летнее солнцестояние: к Солнцу (Арктика на свету); 3 — осеннее равноденствие: к зрителю; 4 — зимнее
     солнцестояние: от Солнца (Арктика в тени). σ — положение на орбите от весеннего равноденствия, по кликам плавно
     растёт; ось в системе камеры: к зрителю −sin ε·cos σ, вправо (к Солнцу) sin ε·sin σ, вверх cos ε.
     5 — рамка гаснет, на куполе снова подсвечена вся схема (steps: 5).
     Экватор и Северный полярный круг — видимые половины настоящих эллипсов на глобусе. */
  seasonsScheme(s,t,al,th,S,ts){
    S=S||0;ts=ts===undefined?99:ts;
    const kE=S===0?0:S===1?ease((ts-.2)/.9)*al:S>=5?(1-ease(ts/.9))*al:al;if(kE<=0)return;   // сцена 5 — рамка гаснет
    const EPS=23.44*Math.PI/180,SG=[0,0,Math.PI/2,Math.PI,1.5*Math.PI],s1=SG[Math.min(S,4)],s0=S>1&&S<5?SG[S-1]:s1;
    const sg=s0+(s1-s0)*ease(ts/1.8);
    const A=[-Math.sin(EPS)*Math.cos(sg),Math.sin(EPS)*Math.sin(sg),Math.cos(EPS)];   // ось: к зрителю, вправо, вверх
    const cx0=TW/2,cy0=TH*.37,R=255,RR=170,X0=260,X1=TW-260,Y0=30,Y1=800;   // приподнято: внизу видна Земля на куполе
    // фон рамки и неподвижное Солнце справа на уровне экватора
    cx.save();cx.globalAlpha=kE;rrect(cx,X0,Y0,X1,Y1,44);cx.fillStyle='rgba(2,2,6,.92)';cx.fill();
    cx.clip();cx.translate(X1+260,cy0);sunModel(cx,430,t);cx.restore();
    // базис экватора: e1 ⟂ A, e2 = A × e1 — для линий широт
    let e1=[1-A[0]*A[0],-A[0]*A[1],-A[0]*A[2]];const n1=Math.hypot(...e1);e1=e1.map(v=>v/n1);
    const e2=[A[1]*e1[2]-A[2]*e1[1],A[2]*e1[0]-A[0]*e1[2],A[0]*e1[1]-A[1]*e1[0]];
    const scr=P=>[cx0+P[1]*R,cy0-P[2]*R];
    const lat=(phiDeg,col)=>{const f=phiDeg*Math.PI/180,sf=Math.sin(f),cf=Math.cos(f);
      cx.strokeStyle=col;cx.lineWidth=3;cx.setLineDash([14,10]);cx.beginPath();let on=false;
      for(let i=0;i<=180;i++){const l=i/180*2*Math.PI,P=[0,1,2].map(k=>sf*A[k]+cf*(Math.cos(l)*e1[k]+Math.sin(l)*e2[k]));
        const [x,y]=scr(P);if(P[0]>0){on?cx.lineTo(x,y):cx.moveTo(x,y);on=true;}else on=false;}
      cx.stroke();cx.setLineDash([]);};
    // ось: дальний конец — до глобуса (закроется шаром), ближний — после, от полюса на поверхности наружу
    const stick=front=>{const sgn=front?(A[0]>=0?1:-1):(A[0]>=0?-1:1);
      cx.strokeStyle='rgba(235,240,255,.95)';cx.lineWidth=7;cx.lineCap='round';cx.beginPath();
      if(front)cx.moveTo(cx0+sgn*A[1]*R,cy0-sgn*A[2]*R);else cx.moveTo(cx0,cy0);
      cx.lineTo(cx0+sgn*A[1]*R*1.35,cy0-sgn*A[2]*R*1.35);cx.stroke();
      if(front){cx.fillStyle='#fff';cx.beginPath();cx.arc(cx0+sgn*A[1]*R,cy0-sgn*A[2]*R,10,0,7);cx.fill();}};
    cx.save();cx.globalAlpha=kE;stick(false);
    const g=globeRender(tiltCv,(CONFIG.models||{}).earth,RR,A,-2*Math.PI*t/4,[0,1,0]);   // свет — от Солнца справа
    if(g)cx.drawImage(g,cx0-R,cy0-R,2*R,2*R);
    lat(0,'rgba(255,230,150,.75)');lat(66.56,'rgba(150,210,255,.75)');   // экватор, Северный полярный круг
    stick(true);cx.restore();
    rt('С',cx0+A[1]*R*1.5,cy0-A[2]*R*1.5,46,700,th.text,th.glow,t,0,kE,'none');
    cx.save();cx.globalAlpha=kE;rrect(cx,X0,Y0,X1,Y1,44);frameStroke(cx,ORANGE);cx.restore();
    // подписей сцен нет: какой это день, говорит лектор (note)
  },
  // обложка части (и финальная): логотип (CONFIG.logo или s.logo), title, part («Часть 1: …», необязательно), lecturer. Без анимации
  cover(s,t,al,th){
    const src=s.logo||CONFIG.logo;
    if(src){const im=getImg(src);if(im._ok){const h=220,w=h*im.width/im.height;
      cx.save();cx.globalAlpha=al;cx.drawImage(im,TW/2-w/2,TH*.21-h/2,w,h);cx.restore();}}
    const sz=fitSize(s.title,TW-2*M,150,700);   // длинный заголовок (финальная обложка) — в две строки, а не мельче 110
    const ln=sz<110?wrap(s.title,TW-2*M,120,700):[s.title],ls=ln.length>1?120:sz;
    ln.forEach((l,i)=>rt(l,TW/2,TH*.47+(i-(ln.length-1)/2)*ls*1.22,ls,700,th.text,th.glow,t,0,al,'none'));
    if(s.part)rt(s.part,TW/2,TH*.65,fitSize(s.part,TW-2*M,84,500,48),500,th.accent,th.glow,t,0,al,'none');
    if(s.lecturer)rt(s.lecturer,TW/2,TH*.79,fitSize(s.lecturer,TW-2*M,60,300,40),300,th.sub,th.glow,t,0,al,'none');
  },
  // без текста: только небо (sky) и необязательная подпись внизу экрана
  blank(s,t,al,th){
    if(s.caption)rt(s.caption,TW/2,TH*.87,64,300,th.sub,th.glow,t,.6,al,'fade');
  },
  // title, subtitle
  title(s,t,al,th){
    const sz=fitSize(s.title,TW-2*M,170,700);
    rt(s.title,TW/2,TH*.40,sz,700,th.text,th.glow,t,.3,al,s.reveal||'fade');
    if(s.subtitle)rt(s.subtitle,TW/2,TH*.58,84,300,th.sub,th.glow,t,1.4,al,'fade');
  },
  // kicker (необязательно), title
  section(s,t,al,th){
    if(s.kicker)rt(String(s.kicker).toUpperCase(),TW/2,TH*.30,56,600,th.accent,th.glow,t,.1,al,'fade');
    const sz=fitSize(s.title,TW-2*M,210,800);
    rt(s.title,TW/2,TH*.48,sz,800,th.text,th.glow,t,.3,al,s.reveal||'rise');
  },
  // title, items[] (до 6 коротких пунктов)
  bullets(s,t,al,th){
    const sz=fitSize(s.title,TW-2*M,110,700,60);
    rt(s.title,TW/2,TH*.17,sz,700,th.text,th.glow,t,.1,al,'fade');
    const items=s.items||[],gap=Math.min(120,(TH*.62)/Math.max(1,items.length));
    items.forEach((it,i)=>{
      const y=TH*.34+i*gap,d=.5+i*.35,k=ease((t-d)/.6)*al;
      cx.fillStyle=rgba(th.accent,k);cx.beginPath();cx.arc(M+40,y+(1-k)*30,13,0,7);cx.fill();
      const isz=fitSize(it,TW-2*M-120,64,400,40);
      rt(it,M+90,y,isz,400,th.sub,th.glow,t,d,al,'rise','left');
    });
  },
  // pages: [{title, items[]}] — несколько списков на одном слайде, по клику следующая страница (steps = pages.length − 1).
  // Например, авторы изображений. Старая страница гаснет, новая проявляется (пункты — как в bullets).
  pages(s,t,al,th,S,ts){
    S=S||0;ts=ts===undefined?99:ts;const P=s.pages||[];
    P.forEach((p,i)=>{const k=i===S?(S===0?1:ease((ts-.3)/.6)):i===S-1?1-ease(ts/.4):0;if(k<=0)return;
      LAYOUTS.bullets(p,i===S&&S>0?ts:t,al*k,th);});
  },
  // value (число или строка), unit, caption, decimals (для числа)
  bigNumber(s,t,al,th){
    let v=s.value;
    if(typeof v==='number'){const k=ease(t/1.8);v=(v*k).toFixed(s.decimals||0).replace('.',',');}
    const sz=fitSize(String(v),TW-2*M,320,800,120);
    rt(String(v),TW/2,TH*.40,sz,800,th.text,th.glow,t,.1,al,'fade');
    if(s.unit)rt(s.unit,TW/2,TH*.60,90,300,th.accent,th.glow,t,1.0,al,'fade');
    if(s.caption)wrap(s.caption,TW-2*M-200,60,300).forEach((l,i)=>rt(l,TW/2,TH*.77+i*74,60,300,th.sub,th.glow,t,1.5+i*.2,al,'fade'));
  },
  // text, author
  quote(s,t,al,th){
    rt('«',M+20,TH*.16,260,700,th.accent,th.glow,t,.1,al,'fade','left');
    const lines=wrap(s.text,TW-2*M-200,78,300,'italic'),lh=104,y0=TH*.5-(lines.length-1)*lh/2;
    lines.forEach((l,i)=>rt(l,TW/2,y0+i*lh,78,300,th.text,th.glow,t,.4+i*.3,al,'rise','center','italic'));
    if(s.author)rt('— '+s.author,TW/2,TH*.86,60,500,th.accent,th.glow,t,.4+lines.length*.3+.3,al,'fade');
  },
  // title, text (абзац)
  text(s,t,al,th){
    const sz=fitSize(s.title,TW-2*M,110,700,60);
    rt(s.title,TW/2,TH*.17,sz,700,th.text,th.glow,t,.1,al,'fade');
    const lines=wrap(s.text,TW-2*M-120,62,300),lh=88;
    lines.forEach((l,i)=>rt(l,TW/2,TH*.34+i*lh,62,300,th.sub,th.glow,t,.5+i*.2,al,'fade'));
  },
  // src (data: URI или файл рядом), caption
  image(s,t,al,th){
    const im=getImg(s.src),k=ease(t/.8)*al;
    if(im._ok){
      const bx=M,by=TH*.10,bw=TW-2*M,bh=TH*.66,sc=Math.min(bw/im.width,bh/im.height),w=im.width*sc,h=im.height*sc;
      cx.save();cx.globalAlpha=k;cx.shadowColor=rgba(th.glow,.6);cx.shadowBlur=40*LK.glowK;
      cx.drawImage(im,TW/2-w/2,by+(bh-h)/2,w,h);cx.restore();
    }
    if(s.caption)rt(s.caption,TW/2,TH*.87,64,300,th.sub,th.glow,t,.6,al,'fade');
  },
};

/* ---------- состояние ---------- */
const themeOf=s=>THEMES[s.theme||(s.layout==='cover'&&CONFIG.coverTheme)||CONFIG.defaultTheme]||THEMES[Object.keys(THEMES)[0]];   // обложка — coverTheme
// скорость вращения неба: у слайда (speed) → общая из CONFIG.skySpeed (стандарт) → из темы
const speedOf=s=>s.speed!==undefined?s.speed:CONFIG.skySpeed!==undefined?CONFIG.skySpeed:themeOf(s).speed;
let cur=0,time=0,ang=0,last=performance.now(),flat=false,res=CONFIG.resolution;
let tilt=CONFIG.tiltDeg*Math.PI/180,wantShot=false,autoT=0;
const al=SLIDES.map((_,i)=>i===0?1:0), st=SLIDES.map(()=>0);
// сцены внутри слайда: из разметки неба (marks) или явно (s.steps — для анимированных раскладок)
const step=SLIDES.map(()=>0), stT=SLIDES.map(()=>99), NSTEP=SLIDES.map(s=>Math.max(markSteps(s),s.steps||0));
const th0=themeOf(SLIDES[0]);
const P={bg:th0.bg.slice(),band:th0.band.slice(),bandAmt:th0.bandAmt,warm:th0.warm,speed:speedOf(SLIDES[0])};
const lerp=(a,b,k)=>a+(b-a)*k;
const info=$('info');

/* адрес: #s3 — слайд 3, #obs — режим для OBS (без панели, 4096), можно вместе: #obs&s3 */
const HASH=(location.hash||'').slice(1).split('&'), OBS=HASH.includes('obs');
let black=false,linked=false;   // linked — страница подключена к пульту (server.mjs)
// клик вперёд: сначала шаги текущего слайда, потом следующий слайд; назад — так же, в обратную сторону
function next(){if(step[cur]<NSTEP[cur]){step[cur]++;stT[cur]=0;autoT=0;sendState();}else go(cur+1);}
function prev(){if(step[cur]>0){step[cur]--;stT[cur]=99;sendState();}else{const n=(cur-1+N)%N;go(n);step[n]=NSTEP[n];stT[n]=99;sendState();}}
function go(n){
  n=(n+N)%N;if(n===cur)return;
  cur=n;st[n]=0;step[n]=0;stT[n]=99;autoT=0;info.textContent='слайд '+(cur+1)+' / '+N;
  try{history.replaceState(null,'','#'+(OBS?'obs&':'')+'s'+(cur+1));}catch(e){}
  sendState();
}
{const m=HASH.map(h=>/^s(\d+)$/.exec(h)).find(Boolean);if(m){const n=Math.min(N,Math.max(1,+m[1]))-1;cur=n;al.fill(0);al[n]=1;}}
{const t2=themeOf(SLIDES[cur]);P.bg=t2.bg.slice();P.band=t2.band.slice();P.bandAmt=t2.bandAmt;P.warm=t2.warm;P.speed=speedOf(SLIDES[cur]);}   // цвета неба — сразу от стартового слайда
info.textContent='слайд '+(cur+1)+' / '+N;

/* ---------- управление ---------- */
const maxRes=Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_VIEWPORT_DIMS)[0]);
if(maxRes<4096)$('r4096').disabled=true;
function setRes(r){
  res=Math.min(r,maxRes);glc.width=res;glc.height=res;gl.viewport(0,0,res,res);
  [1024,2048,4096].forEach(v=>$('r'+v).classList.toggle('on',v===res));
  sendState();
}
function fit(){const s=Math.max(100,Math.min(innerWidth,innerHeight));glc.style.width=s+'px';glc.style.height=s+'px';}
addEventListener('resize',fit);fit();setRes(res);
[1024,2048,4096].forEach(v=>$('r'+v).onclick=()=>setRes(v));
function setMode(f){flat=f;$('mDome').classList.toggle('on',!f);$('mFlat').classList.toggle('on',f);sendState();}
function setTilt(deg){tilt=Math.min(75,Math.max(10,deg))*Math.PI/180;sendState();}
function setBlack(b){black=b;document.body.classList.toggle('black',b);sendState();}
$('mDome').onclick=()=>setMode(false);$('mFlat').onclick=()=>setMode(true);
$('prev').onclick=prev;$('next').onclick=next;
const tiltDeg=()=>Math.round(tilt*180/Math.PI);
$('tiltM').onclick=()=>setTilt(tiltDeg()+5);
$('tiltP').onclick=()=>setTilt(tiltDeg()-5);
$('shot').onclick=()=>{wantShot=true;};
$('fs').onclick=()=>{try{(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>{});}catch(e){}};
function toggleHud(show){document.body.classList.toggle('nohud',show===undefined?!document.body.classList.contains('nohud'):!show);}
$('hideHud').onclick=()=>toggleHud(false);
$('edge').addEventListener('mouseenter',()=>{if(document.body.classList.contains('nohud'))toggleHud(true);});
addEventListener('keydown',e=>{
  const k=e.key;
  if(k==='ArrowRight'||k===' '||k==='PageDown')next();
  else if(k==='ArrowLeft'||k==='PageUp')prev();
  else if(k==='f'||k==='F')$('fs').click();
  else if(k==='d'||k==='D')setMode(!flat);
  else if(k==='h'||k==='H')toggleHud();
  else if(k==='b'||k==='B')setBlack(!black);
});
glc.addEventListener('click',next);
if(OBS){document.body.classList.add('obs','nohud');setRes(4096);}

/* ---------- пульт: страница открыта через server.mjs → команды с телефона ---------- */
const DECK=decodeURIComponent(String(location.pathname||'').split('/').pop()||'');
function slideLabel(s){
  const v=s.title||s.kicker||(s.value!==undefined?s.value+' '+(s.unit||''):'')||s.caption||s.text||
    (s.note||'').split(/[.!?]/)[0].trim()||s.layout;   // у слайдов без текста (кадры неба) — первая фраза заметки
  return String(v).slice(0,60);
}
function sendState(){
  if(!linked)return;
  const body={deck:DECK,cur,n:N,step:step[cur],steps:NSTEP[cur],flat,black,tilt:tiltDeg(),res,obs:OBS,
    slides:SLIDES.map((s,i)=>({t:slideLabel(s),layout:s.layout,note:s.note||'',steps:NSTEP[i]}))};
  fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).catch(()=>{});
}
// пульт: next/prev — со сценами (как клик); slide* — только слайды; step* — только сцены текущего слайда
function stepNext(){if(step[cur]<NSTEP[cur]){step[cur]++;stT[cur]=0;autoT=0;sendState();}}
function stepPrev(){if(step[cur]>0){step[cur]--;stT[cur]=99;sendState();}}
const CMDS={next,prev,slideNext:()=>go(cur+1),slidePrev:()=>go(cur-1),stepNext,stepPrev,go:a=>go(+a),flat:a=>setMode(!!a),black:a=>setBlack(!!a),
  tilt:a=>setTilt(+a),res:a=>setRes(+a),hud:()=>toggleHud(),reload:()=>location.reload(),ping:()=>sendState()};
if(/^https?:$/.test(location.protocol)&&typeof EventSource!=='undefined'){
  fetch('/api/ping').then(r=>r.ok?r.text():'').then(t=>{
    if(t!=='dome')return;
    linked=true;
    const es=new EventSource('/events?role=page&deck='+encodeURIComponent(DECK));
    es.addEventListener('cmd',e=>{try{const m=JSON.parse(e.data);if(CMDS[m.cmd])CMDS[m.cmd](m.arg);}catch(err){}});
    es.addEventListener('open',sendState);
  }).catch(()=>{});
}

/* ---------- цикл ---------- */
function frame(now){
  const dt=Math.min(.05,(now-last)/1000);last=now;time+=dt;
  if(CONFIG.autoplaySec>0){autoT+=dt;if(autoT>=CONFIG.autoplaySec)next();}
  const T=themeOf(SLIDES[cur]),k=Math.min(1,dt*2.5);
  for(let i=0;i<3;i++){P.bg[i]=lerp(P.bg[i],T.bg[i],k);P.band[i]=lerp(P.band[i],T.band[i],k);}
  P.bandAmt=lerp(P.bandAmt,T.bandAmt,k);P.warm=lerp(P.warm,T.warm,k);P.speed=lerp(P.speed,speedOf(SLIDES[cur]),k);
  ang+=dt*P.speed;

  cx.clearRect(0,0,TW,TH);
  PAN.al=[0,0,0,0];PAN.used=false;
  for(let i=0;i<N;i++){
    const target=i===cur?1:0,fstep=dt/Math.max(.05,CONFIG.fadeSec);   // fstep — шаг затухания (не путать с массивом сцен step)
    al[i]=target>al[i]?Math.min(1,al[i]+fstep):target<al[i]?Math.max(0,al[i]-fstep):al[i];
    if(al[i]>.003){
      st[i]+=dt;stT[i]+=dt;const s=SLIDES[i],th=themeOf(s),a=ease(al[i]);
      (LAYOUTS[s.layout]||LAYOUTS.title)(s,st[i],a,th,step[i],stT[i]);   // S — номер сцены, ts — секунды с начала сцены
    }
  }
  gl.uniform1f(U.uSkyOn,drawSky(al)?1:0);
  gl.uniform1f(U.uAnimOn,drawAnims()?1:0);
  panelsUpload();
  gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,tc);
  gl.uniform1f(U.uTime,time);gl.uniform1f(U.uAng,ang);gl.uniform1f(U.uFlat,flat?1:0);gl.uniform1f(U.uTilt,tilt);
  gl.uniform1f(U.uHw,Math.tan(CONFIG.screenFovDeg*Math.PI/360));
  gl.uniform1f(U.uBandAmt,P.bandAmt);gl.uniform1f(U.uWarm,P.warm);gl.uniform1f(U.uDensity,CONFIG.starScale);
  gl.uniform3fv(U.uBg,P.bg);gl.uniform3fv(U.uBand,P.band);
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  if(wantShot){wantShot=false;
    try{glc.toBlob(b=>{const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='dome-slide-'+(cur+1)+'-'+res+'.png';a.click();});}catch(e){}
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
