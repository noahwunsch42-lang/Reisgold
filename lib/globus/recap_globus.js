// ---- Rutavia · Flug-Recap als 3D-Satelliten-Globus (Sprint 6) ----
// Eigenständiges Modul ohne Abhängigkeiten (WebGL 1). Öffentliche API: window.RecapGlobus
//   RecapGlobus.unterstuetzt()            → true, wenn WebGL geht (sonst alten Gold-Recap nehmen)
//   RecapGlobus.start(container, opts)    → Promise<Spieler>  (Spieler: play, pause, seek(ms), zeit(), dauer, zu())
//   RecapGlobus.video(opts)               → Promise<{blob, typ, endung, dauer}>  (1080×1920, 30 fps, ohne Ton)
//   RecapGlobus.ausStrecken(legs, hilfen) → Segmente aus fjStrecken() (Flug-/Boden-Logik aus build/s4/recap.js)
// Satellitenbild: NASA Blue Marble (Shaded Relief + Bathymetrie, NASA GIBS, gemeinfrei). Alles lokal, nichts wird hochgeladen.
(function(){
'use strict';
const PI=Math.PI,RAD=PI/180,ERDE_KM=6371,UMFANG=40075;
const C=u=>u<0?0:u>1?1:u,SS=(a,b,x)=>{const t=C((x-a)/(b-a));return t*t*(3-2*t)},L=(a,b,t)=>a+(b-a)*t;
const EIO=u=>u<.5?2*u*u:1-2*(1-u)*(1-u),EO=u=>1-(1-u)**3,EIO3=u=>u<.5?4*u*u*u:1-(-2*u+2)**3/2;
// ---------- Texte ----------
const TX={
 de:{titel:'Mein {j}:',laden:'Erde wird geladen …',km:'Kilometer',kmK:'KILOMETER',erde:'{x}× um die Erde',boden:'davon {k} km am Boden',
  flug1:'Flug',flugN:'Flüge',flugK:'IN DER LUFT',luft:'ca. {h} Stunden in der Luft',land1:'Land',landN:'Länder',landK:'LÄNDER',
  stadt1:'Stadt',stadtN:'Städte',stadtK:'STÄDTE',strecke1:'Strecke',streckeN:'Strecken',unterwegsK:'UNTERWEGS',neu:'Dein Reisejahr mit Rutavia',fehler:'3D-Globus geht auf diesem Gerät nicht'},
 en:{titel:'My {j}:',laden:'Loading the Earth …',km:'kilometers',kmK:'KILOMETERS',erde:'{x}× around the world',boden:'{k} km of it on the ground',
  flug1:'flight',flugN:'flights',flugK:'IN THE AIR',luft:'about {h} hours in the air',land1:'country',landN:'countries',landK:'COUNTRIES',
  stadt1:'city',stadtN:'cities',stadtK:'CITIES',strecke1:'trip',streckeN:'trips',unterwegsK:'ON THE ROAD',neu:'Your travel year with Rutavia',fehler:'3D globe is not available on this device'},
 es:{titel:'Mi {j}:',laden:'Cargando la Tierra …',km:'kilómetros',kmK:'KILÓMETROS',erde:'{x} vueltas al mundo',boden:'{k} km por tierra',
  flug1:'vuelo',flugN:'vuelos',flugK:'EN EL AIRE',luft:'unas {h} horas en el aire',land1:'país',landN:'países',landK:'PAÍSES',
  stadt1:'ciudad',stadtN:'ciudades',stadtK:'CIUDADES',strecke1:'trayecto',streckeN:'trayectos',unterwegsK:'DE VIAJE',neu:'Tu año de viajes con Rutavia',fehler:'El globo 3D no está disponible en este dispositivo'}};
const fmt=(s,o)=>s.replace(/\{(\w)\}/g,(_,k)=>o[k]??'');
// ---------- kleine Vektor-/Matrix-Helfer ----------
const v3=(la,lo)=>{const a=la*RAD,b=lo*RAD;return[Math.cos(a)*Math.cos(b),Math.cos(a)*Math.sin(b),Math.sin(a)]};
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],len=a=>Math.hypot(a[0],a[1],a[2]),nrm=a=>{const l=len(a)||1;return[a[0]/l,a[1]/l,a[2]/l]};
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const crs=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const ll=p=>[Math.asin(Math.max(-1,Math.min(1,p[2]/len(p))))/RAD,Math.atan2(p[1],p[0])/RAD];
function slerp(A,B,t){const d=Math.acos(Math.max(-1,Math.min(1,dot(A,B))));if(d<1e-6)return A.slice();const s=Math.sin(d),x=Math.sin((1-t)*d)/s,y=Math.sin(t*d)/s;return[A[0]*x+B[0]*y,A[1]*x+B[1]*y,A[2]*x+B[2]*y]}
const winkel=(A,B)=>Math.acos(Math.max(-1,Math.min(1,dot(A,B))));
function persp(fy,as,n,f){const t=1/Math.tan(fy/2),r=1/(n-f);return[t/as,0,0,0,0,t,0,0,0,0,(f+n)*r,-1,0,0,2*f*n*r,0]}
function lookAt(e,c,u){const z=nrm(sub(e,c)),x=nrm(crs(u,z)),y=crs(z,x);return[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,e),-dot(y,e),-dot(z,e),1]}
function mm(a,b){const o=new Array(16);for(let i=0;i<4;i++)for(let j=0;j<4;j++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+j]*b[i*4+k];o[i*4+j]=s}return o}
function inv4(m){const o=new Array(16),[a0,a1,a2,a3,a4,a5,a6,a7,a8,a9,a10,a11,a12,a13,a14,a15]=m;
 const b0=a0*a5-a1*a4,b1=a0*a6-a2*a4,b2=a0*a7-a3*a4,b3=a1*a6-a2*a5,b4=a1*a7-a3*a5,b5=a2*a7-a3*a6,b6=a8*a13-a9*a12,b7=a8*a14-a10*a12,b8=a8*a15-a11*a12,b9=a9*a14-a10*a13,b10=a9*a15-a11*a13,b11=a10*a15-a11*a14;
 const d=1/(b0*b11-b1*b10+b2*b9+b3*b8-b4*b7+b5*b6);
 o[0]=(a5*b11-a6*b10+a7*b9)*d;o[1]=(a2*b10-a1*b11-a3*b9)*d;o[2]=(a13*b5-a14*b4+a15*b3)*d;o[3]=(a10*b4-a9*b5-a11*b3)*d;o[4]=(a6*b8-a4*b11-a7*b7)*d;o[5]=(a0*b11-a2*b8+a3*b7)*d;o[6]=(a14*b2-a12*b5-a15*b1)*d;o[7]=(a8*b5-a10*b2+a11*b1)*d;
 o[8]=(a4*b10-a5*b8+a7*b6)*d;o[9]=(a1*b8-a0*b10-a3*b6)*d;o[10]=(a12*b4-a13*b2+a15*b0)*d;o[11]=(a9*b2-a8*b4-a11*b0)*d;o[12]=(a5*b7-a4*b9-a6*b6)*d;o[13]=(a0*b9-a1*b7+a2*b6)*d;o[14]=(a13*b1-a12*b3-a14*b0)*d;o[15]=(a8*b3-a9*b1+a10*b0)*d;return o}
// ---------- Ladehelfer ----------
const SKRIPTE={};
function skript(url,glob){if(window[glob])return Promise.resolve(window[glob]);return SKRIPTE[url]??=new Promise((ok,nein)=>{const s=document.createElement('script');s.src=url;s.onload=()=>ok(window[glob]);s.onerror=()=>{delete SKRIPTE[url];nein(new Error('Laden fehlgeschlagen: '+url))};document.head.appendChild(s)})}
const JSONC={};
async function json(q){if(!q||typeof q=='object')return q||null;return JSONC[q]??=fetch(q).then(r=>{if(!r.ok)throw new Error(q+' '+r.status);return r.json()}).catch(e=>{delete JSONC[q];throw e})}
const bild=src=>new Promise((ok,nein)=>{const i=new Image();i.decoding='async';i.onload=()=>ok(i);i.onerror=()=>nein(new Error('Bild: '+String(src).slice(0,80)));i.src=src});
// Pakete (1024 px JPEG) als Blob im Speicher halten – erst beim Hochladen dekodieren
const BLOBS=new Map();
function paketBlob(url){let p=BLOBS.get(url);if(!p){p=fetch(url).then(r=>{if(!r.ok)throw new Error(url+' '+r.status);return r.blob()});p.catch(()=>BLOBS.delete(url));BLOBS.set(url,p)}return p}
async function dekodiere(blob){if(window.createImageBitmap){try{return await createImageBitmap(blob)}catch(e){}}const u=URL.createObjectURL(blob);try{return await bild(u)}finally{setTimeout(()=>URL.revokeObjectURL(u),1000)}}
// ---------- Ländergrenzen aus world.json der App (Natural-Earth-Projektion wie proj() in app.js) ----------
function projNE(lat,lon){const l=lon*RAD,f=lat*RAD,a=f*f,b=a*a;return[1000+350*l*(.8707-.131979*a+b*(-.013791+b*(.003971*a-.001529*b))),500-350*f*(1.007226+a*(.015085+b*(-.044475+.028874*a-.005916*b)))]}
function invNE(x,y){let f=-(y-500)/350;for(let i=0;i<14;i++){const a=f*f,b=a*a,yy=f*(1.007226+a*(.015085+b*(-.044475+.028874*a-.005916*b))),d=1.007226+a*(3*.015085+b*(7*-.044475+9*.028874*a-11*.005916*b));f-=(yy-(-(y-500)/350))/d}
 const a=f*f,b=a*a;return[f/RAD,(x-1000)/350/(.8707-.131979*a+b*(-.013791+b*(.003971*a-.001529*b)))/RAD]}
function pfadRinge(d){const R=[];let cur=null;const re=/([MLZmlz])([^MLZmlz]*)/g;let m;
 while((m=re.exec(d))){const c=m[1].toUpperCase(),n=m[2].trim().split(/[\s,]+/).filter(Boolean).map(Number);
  if(c=='M'){cur=[];R.push(cur);for(let i=0;i+1<n.length;i+=2)cur.push(n.slice(i,i+2))}else if(c=='L'){for(let i=0;i+1<n.length;i+=2)cur&&cur.push(n.slice(i,i+2))}else cur=null}
 return R.filter(r=>r.length>=3).map(r=>r.map(([x,y])=>{const[la,lo]=invNE(x,y);return[lo,la]}))}
// ---------- Flugzeug-Symbol (von oben, weiß) ----------
let FLUGZEUG=null;
function flugzeug(){if(FLUGZEUG)return FLUGZEUG;const S=256,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d');g.translate(S/2,S/2);g.scale(S/200,S/200);
 const form=()=>{g.beginPath();
  // Rumpf
  g.moveTo(0,-92);g.bezierCurveTo(7,-90,8,-74,8,-60);g.lineTo(8,58);g.bezierCurveTo(8,74,4,88,0,94);g.bezierCurveTo(-4,88,-8,74,-8,58);g.lineTo(-8,-60);g.bezierCurveTo(-8,-74,-7,-90,0,-92);g.closePath();
  // Flügel
  g.moveTo(7,-14);g.lineTo(92,22);g.lineTo(94,32);g.lineTo(7,16);g.closePath();g.moveTo(-7,-14);g.lineTo(-92,22);g.lineTo(-94,32);g.lineTo(-7,16);g.closePath();
  // Höhenleitwerk
  g.moveTo(6,62);g.lineTo(36,80);g.lineTo(36,87);g.lineTo(6,80);g.closePath();g.moveTo(-6,62);g.lineTo(-36,80);g.lineTo(-36,87);g.lineTo(-6,80);g.closePath()};
 const sch=document.createElement('canvas');sch.width=sch.height=S;const h=sch.getContext('2d');
 form();const q=g.createLinearGradient(-90,0,90,0);q.addColorStop(0,'#E9EEF4');q.addColorStop(.45,'#FFFFFF');q.addColorStop(1,'#D9E0E8');g.fillStyle=q;g.fill('nonzero');
 g.lineWidth=1.6;g.strokeStyle='rgba(120,135,155,.55)';g.stroke();
 // Triebwerke
 g.fillStyle='#C9D2DC';for(const x of[-40,40]){g.beginPath();g.roundRect?g.roundRect(x-5,-6,10,24,4):g.rect(x-5,-6,10,24);g.fill()}
 g.fillStyle='rgba(60,80,110,.35)';g.beginPath();g.ellipse(0,-74,4.2,6,0,0,PI*2);g.fill();
 h.drawImage(c,0,0);h.globalCompositeOperation='source-in';h.fillStyle='#000';h.fillRect(0,0,S,S);
 return FLUGZEUG={c,sch}}
// Auto-/Zug-/Schiff-Symbol für Bodenstrecken (weißer Kreis mit Zeichen)
const SYM={};
function symbol(art){if(SYM[art])return SYM[art];const S=96,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d');
 g.fillStyle='#fff';g.shadowColor='rgba(0,0,0,.35)';g.shadowBlur=6;g.beginPath();g.arc(S/2,S/2,40,0,PI*2);g.fill();g.shadowBlur=0;g.fillStyle='#1E6FE8';g.strokeStyle='#1E6FE8';g.translate(S/2,S/2);
 const rr=(x,y,w,h,r)=>{g.beginPath();g.roundRect?g.roundRect(x,y,w,h,r):g.rect(x,y,w,h);g.fill()};
 if(art=='offen'){g.fillStyle='#7D8796';g.font='900 56px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('?',0,4);return SYM[art]=c}
 if(art=='zug'){rr(-15,-24,30,40,8);g.fillStyle='#fff';rr(-10,-17,20,12,3);g.beginPath();g.arc(-7,7,3,0,PI*2);g.arc(7,7,3,0,PI*2);g.fill();g.lineWidth=4;g.beginPath();g.moveTo(-10,18);g.lineTo(-16,27);g.moveTo(10,18);g.lineTo(16,27);g.stroke()}
 else if(art=='schiff'){g.beginPath();g.moveTo(-24,2);g.lineTo(24,2);g.lineTo(16,18);g.lineTo(-16,18);g.closePath();g.fill();rr(-11,-16,22,15,3)}
 else{rr(-24,-6,48,18,6);g.beginPath();g.moveTo(-16,-6);g.lineTo(-10,-20);g.lineTo(10,-20);g.lineTo(16,-6);g.closePath();g.fill();g.fillStyle='#fff';rr(-8,-16,16,8,2);g.fillStyle='#1E6FE8';g.beginPath();g.arc(-13,14,6,0,PI*2);g.arc(13,14,6,0,PI*2);g.fill()}
 return SYM[art]=c}
// ---- s22: Fahrzeuge für Bodenstrecken (analog zum Flugzeug: Draufsicht, dreht sich in Fahrtrichtung, mit Spur) + Bilder je Stopp als Sammelkarten ----
const FZ22={};
function fz22(art){if(FZ22[art])return FZ22[art];const S=256,c=document.createElement('canvas');c.width=c.height=S;const g=c.getContext('2d');g.translate(S/2,S/2);g.scale(S/200,S/200);
 const rr=(x,y,w,h,r)=>{g.beginPath();g.roundRect?g.roundRect(x,y,w,h,r):g.rect(x,y,w,h)};g.shadowColor='rgba(0,0,0,.45)';g.shadowBlur=10;g.shadowOffsetY=4;
 if(art=='zug'){// Lok + 2 Wagen, Spitze nach oben
  for(const[y,h]of[[-14,52],[42,52]]){rr(-19,y,38,h,7);g.fillStyle='#F4F6F9';g.fill()}
  g.beginPath();g.moveTo(-19,-22);g.lineTo(-19,-70);g.quadraticCurveTo(0,-98,19,-70);g.lineTo(19,-22);g.closePath();g.fillStyle='#F4F6F9';g.fill();g.shadowBlur=0;g.shadowOffsetY=0;
  g.fillStyle='#D4A23A';for(const y of[-60,-6,50])rr(-19,y,38,6,2),g.fill();g.fillStyle='#1E3A5C';rr(-13,-80,26,14,5);g.fill();for(const y of[4,60]){for(const x of[-13,3]){rr(x,y+8,10,22,3);g.fill()}}
  g.fillStyle='#FFE9A8';g.beginPath();g.arc(-8,-86,3,0,7);g.arc(8,-86,3,0,7);g.fill()}
 else if(art=='schiff'){g.beginPath();g.moveTo(0,-96);g.quadraticCurveTo(34,-50,32,10);g.lineTo(30,82);g.quadraticCurveTo(0,92,-30,82);g.lineTo(-32,10);g.quadraticCurveTo(-34,-50,0,-96);g.closePath();g.fillStyle='#F4F6F9';g.fill();g.shadowBlur=0;g.shadowOffsetY=0;
  g.strokeStyle='#1E3A5C';g.lineWidth=5;g.stroke();g.fillStyle='#D4A23A';rr(-20,-10,40,58,8);g.fill();g.fillStyle='#1E3A5C';rr(-14,-2,28,12,3);g.fill();g.fillStyle='#E9EEF4';g.beginPath();g.arc(0,30,9,0,7);g.fill();g.fillStyle='#1E3A5C';g.beginPath();g.arc(0,30,5,0,7);g.fill()}
 else if(art=='bus'){rr(-28,-88,56,176,14);g.fillStyle='#F2C14E';g.fill();g.shadowBlur=0;g.shadowOffsetY=0;g.fillStyle='#1E3A5C';rr(-22,-80,44,20,6);g.fill();for(let y=-48;y<70;y+=26){rr(-24,y,8,18,3);g.fill();rr(16,y,8,18,3);g.fill()}g.fillStyle='rgba(255,255,255,.5)';rr(-10,-40,20,100,6);g.fill();g.fillStyle='#FFF6D5';g.beginPath();g.arc(-17,-88,4,0,7);g.arc(17,-88,4,0,7);g.fill()}
 else{// Auto (Draufsicht), Gold wie RUTAVIA, Front oben
  g.fillStyle='#14202E';for(const[x,y]of[[-33,-50],[23,-50],[-33,28],[23,28]]){rr(x,y,10,26,4);g.fill()}
  rr(-28,-78,56,156,24);const q=g.createLinearGradient(-28,0,28,0);q.addColorStop(0,'#C98A1F');q.addColorStop(.5,'#F7D98B');q.addColorStop(1,'#C98A1F');g.fillStyle=q;g.fill();g.shadowBlur=0;g.shadowOffsetY=0;
  g.fillStyle='#1E3A5C';g.beginPath();g.moveTo(-22,-30);g.lineTo(22,-30);g.lineTo(18,-50);g.lineTo(-18,-50);g.closePath();g.fill();g.beginPath();g.moveTo(-20,36);g.lineTo(20,36);g.lineTo(17,52);g.lineTo(-17,52);g.closePath();g.fill();
  g.fillStyle='rgba(255,255,255,.28)';rr(-19,-26,38,58,10);g.fill();g.fillStyle='#FFF4C9';g.beginPath();g.ellipse(-16,-74,6,4,0,0,7);g.ellipse(16,-74,6,4,0,0,7);g.fill();g.fillStyle='#E0483C';rr(-24,72,12,5,2);g.fill();rr(12,72,12,5,2);g.fill()}
 return FZ22[art]=c}
const FZL22={auto:84,bus:96,zug:118,schiff:104};
// Fahrzeug zeichnen: a = Bildpunkt jetzt, Richtung aus den Nachbarpunkten auf der Strecke; Spur dahinter (Staub, Dampf, Kielwasser)
function fahr22(g,K,sg,Hh,q,fz,s,t){const art=sg.mittel,la=fz.a*(1-SS(.2,.9,fz.h||0));if(la<=.01)return;
 const pr=x=>{const P=bogen(sg,Hh,Math.min(1,Math.max(0,x)));return sichtbar(K,P)?proj(K,P):null};const a=pr(q);if(!a)return;
 if(art=='offen'||!FZL22[art]){const im=symbol('offen');g.save();g.globalAlpha=la;const w=58*s;g.drawImage(im,a[0]-w/2,a[1]-w/2,w,w);g.restore();return}
 const v=pr(q+.006),h=pr(q-.006);let ang=sg._w22??-Math.PI/2;if(v&&h&&Math.hypot(v[0]-h[0],v[1]-h[1])>.4*s)ang=Math.atan2(v[1]-h[1],v[0]-h[0]);sg._w22=ang;
 const L=FZL22[art]*s,ux=Math.cos(ang),uy=Math.sin(ang),nx=-uy,ny=ux;
 // Spur
 g.save();for(let k=1;k<=9;k++){const p=pr(q-k*.011);if(!p)break;const f=1-k/10;
  if(art=='schiff'){const o=(4+k*3.2)*s;g.globalAlpha=la*.55*f;g.fillStyle='#fff';for(const sgn of[-1,1]){g.beginPath();g.arc(p[0]+nx*o*sgn,p[1]+ny*o*sgn,(2.6+k*.25)*s,0,7);g.fill()}}
  else if(art=='zug'){g.globalAlpha=la*.22*f;g.fillStyle='#E9EEF4';g.beginPath();g.arc(p[0],p[1],(5+k*1.1)*s,0,7);g.fill()}
  else{g.globalAlpha=la*.3*f;g.fillStyle='#F2E2C0';const w=Math.sin(t/90+k)*2*s;g.beginPath();g.arc(p[0]+nx*w,p[1]+ny*w,(3+k*.9)*s,0,7);g.fill()}}
 g.restore();
 // Fahrzeug (leichtes Wippen beim Auto/Bus)
 const wip=art=='auto'||art=='bus'?Math.sin(t/55)*.9*s:0,im=fz22(art),S0=im.width,sc=L/S0*1.25;
 g.save();g.globalAlpha=la;g.translate(a[0]+nx*wip,a[1]+ny*wip);g.rotate(ang+Math.PI/2);g.scale(sc,sc);g.drawImage(im,-S0/2,-S0/2);g.restore()}
// Bilder je Stopp: Stapel steigt auf, Karten klappen nacheinander auf (Rückseite → Foto) und fächern sich auf, dazu „12 Bilder“
function fotos22(g,R,Z,W,H,s){const sg=Z.s.s,F=sg.fotos;if(!F)return;const lt=Z.lt,d=Z.s.d,M=F.img||[],n=M.length;
 const ein=EO(C(lt/520)),aus=SS(d-480,d,lt),a=ein*(1-aus);if(a<=.01)return;const cy=H*.665+(1-ein)*520*s+aus*260*s,cw=330*s,ch=cw*1.25;
 g.save();const q=g.createLinearGradient(0,H*.45,0,H);q.addColorStop(0,'rgba(2,6,14,0)');q.addColorStop(1,`rgba(2,6,14,${.7*a})`);g.fillStyle=q;g.fillRect(0,H*.45,W,H*.55);g.restore();
 const zw=n>1?Math.min(150*s,(W-cw-60*s)/(n-1)):0;
 for(let i=0;i<n;i++){const t0=420+i*Math.min(300,(d-1500)/Math.max(1,n)),u=C((lt-t0)/420),e=EIO(u),mid=(n-1)/2;
  const x=W/2+(i-mid)*zw*e,y=cy-Math.sin(PI*u)*40*s+Math.abs(i-mid)*14*s*e,rot=((i-mid)*7*e+(1-e)*(i%2?3:-3))*RAD,fl=Math.cos(PI*u),sx=Math.max(.02,Math.abs(fl)),vorn=fl<0||u>=1;
  g.save();g.globalAlpha=a;g.translate(x,y);g.rotate(rot);g.scale(sx*(1+.06*Math.sin(PI*u)),1);schatten(g,s,18,.55);
  rr(g,-cw/2,-ch/2,cw,ch,18*s);
  if(vorn){g.fillStyle='#FFFDF7';g.fill();g.shadowBlur=0;g.save();rr(g,-cw/2+12*s,-ch/2+12*s,cw-24*s,ch-24*s,10*s);g.clip();g.drawImage(M[i],-cw/2+12*s,-ch/2+12*s,cw-24*s,ch-24*s);g.restore()}
  else{const b=g.createLinearGradient(-cw/2,-ch/2,cw/2,ch/2);b.addColorStop(0,'#16385A');b.addColorStop(1,'#0A1A2C');g.fillStyle=b;g.fill();g.shadowBlur=0;g.strokeStyle='#E9C46A';g.lineWidth=4*s;rr(g,-cw/2+14*s,-ch/2+14*s,cw-28*s,ch-28*s,10*s);g.stroke();
   g.globalAlpha=a*.9;g.fillStyle='#E9C46A';g.beginPath();g.arc(0,0,34*s,0,PI*2);g.fill();g.fillStyle='#16385A';g.font=`800 ${30*s}px ${R.F}`;g.textAlign='center';g.fillText(String(F.n),0,11*s);g.textAlign='left'}
  g.restore()}
 // Anzahl
 const zahl=Math.round(F.n*EO(C((lt-200)/900)));const txt=F.t.replace(/\d+/,zahl);g.save();g.globalAlpha=a;g.font=`700 ${36*s}px ${R.F}`;const tw=g.measureText(txt).width,bw=tw+92*s,bx=W/2-bw/2,by=cy+ch/2+34*s;
 schatten(g,s,12,.5);g.fillStyle='rgba(12,24,40,.88)';rr(g,bx,by,bw,62*s,31*s);g.fill();g.shadowBlur=0;g.strokeStyle='rgba(233,196,106,.7)';g.lineWidth=2*s;g.stroke();
 g.strokeStyle='#E9C46A';g.lineWidth=3.4*s;rr(g,bx+24*s,by+19*s,30*s,24*s,5*s);g.stroke();g.fillStyle='#fff';g.fillText(txt,bx+66*s,by+43*s);g.restore()}
// ---------- Shader ----------
const VS_Q=`attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}`;
const FS_G=`#extension GL_OES_standard_derivatives : enable
precision highp float;
uniform mat4 uInv;uniform vec3 uEye;uniform sampler2D uBase,uS0,uS1;uniform vec4 uR0,uR1;uniform float uA0,uA1,uDim;uniform vec3 uBg;
varying vec2 v;
const float PI=3.14159265;
vec3 grade(vec3 c){
 // Blue-Marble-Bild Richtung Vorbild: hellere, sattere Meere, frischeres Land
 float l=dot(c,vec3(.299,.587,.114));
 float w=smoothstep(.02,.16,c.b-max(c.r,c.g*.92));            // Wasseranteil
 vec3 land=pow(c,vec3(.80))*1.07; float ll=dot(land,vec3(.299,.587,.114));
 float warm=smoothstep(.05,.25,land.r-land.b); land=mix(vec3(ll),land,1.15-.35*warm); land.r+=.02*warm; land.b+=.03*warm;
 vec3 meer=pow(c,vec3(.72)); meer=mix(meer,vec3(.13,.43,.88)*(.78+.85*l),.5); meer.b=max(meer.b,meer.g*1.55+.06);
 return clamp(mix(land,meer,w),0.,1.);
}
vec4 slot(sampler2D s,vec4 R,vec2 m){vec2 q=(m-R.xy)/(R.zw-R.xy);float w=smoothstep(0.,.07,q.x)*smoothstep(1.,.93,q.x)*smoothstep(0.,.07,q.y)*smoothstep(1.,.93,q.y);vec3 a=texture2D(s,q,-.4).rgb,b=texture2D(s,q,1.7).rgb;return vec4(clamp(a+(a-b)*.38,0.,1.),w);}
void main(){
 vec4 a=uInv*vec4(v,-1.,1.),b=uInv*vec4(v,1.,1.);vec3 p0=a.xyz/a.w,p1=b.xyz/b.w,rd=normalize(p1-p0),ro=uEye;
 float B=dot(ro,rd),C2=dot(ro,ro)-1.,D=B*B-C2;
 if(D<0.||B>0.){
  float r=sqrt(max(dot(ro,ro)-B*B,1.));float g=exp(-(r-1.)/.008)*.35+exp(-(r-1.)/.04)*.05;if(B>0.)g=0.;
  gl_FragColor=vec4(uBg+vec3(.32,.58,1.)*g*(1.-uDim*.6),1.);return;}
 vec3 n=normalize(ro+rd*(-B-sqrt(D)));
 float lat=asin(clamp(n.z,-1.,1.)),lon=atan(n.y,n.x);
 float x=lon/(2.*PI),uA=x+.5,uB=fract(x)+.5;float u=fwidth(uA)<.3?uA:uB;
 vec2 bu=vec2(u,.5-lat/PI);vec3 c=texture2D(uBase,bu,-.3).rgb;c=clamp(c+(c-texture2D(uBase,bu,1.6).rgb)*.25,0.,1.);
 float lc=clamp(lat,-1.4844,1.4844);vec2 m=vec2(x+.5,.5-log(tan(PI*.25+lc*.5))/(2.*PI));
 if(uA0>0.){vec4 s0=slot(uS0,uR0,m);c=mix(c,s0.rgb,s0.a*uA0);}
 if(uA1>0.){vec4 s1=slot(uS1,uR1,m);c=mix(c,s1.rgb,s1.a*uA1);}
 c=grade(c);
 float mu=max(dot(n,-rd),0.);
 c*=.80+.24*pow(mu,.6);
 float rim=pow(1.-mu,3.5);c=mix(c,vec3(.7,.82,1.),rim*.32);
 c*=1.-uDim;
 gl_FragColor=vec4(c,1.);
}`;
const VS_L=`precision highp float;attribute vec3 aP,aA,aB;attribute vec3 aX;
uniform mat4 uVP;uniform vec2 uRes;uniform float uHalf;uniform vec3 uEye;
varying float vV,vS,vVis,vL;
float sicht(vec3 P){vec3 d=P-uEye;float a=dot(d,d),b=dot(uEye,d),c=dot(uEye,uEye)-1.,D=b*b-a*c;if(D<0.)return 1.;float t=(-b-sqrt(D))/a;return t>.9985?1.:0.;}
void main(){vec4 c=uVP*vec4(aP,1.),ca=uVP*vec4(aA,1.),cb=uVP*vec4(aB,1.);
 vec2 s=c.xy/c.w*uRes,sa=ca.xy/ca.w*uRes,sb=cb.xy/cb.w*uRes;vec2 d=sb-sa;if(dot(d,d)<1e-8)d=vec2(1.,0.);d=normalize(d);vec2 nn=vec2(-d.y,d.x);
 s+=nn*aX.x*uHalf;gl_Position=vec4(s/uRes*c.w,c.z,c.w);vV=aX.x*uHalf;vS=aX.y;vL=aX.z;vVis=sicht(aP);}`;
const FS_L=`precision highp float;uniform float uCore,uHalf,uSmax,uSmin,uAlpha,uGlow,uDash;uniform vec3 uC0,uC1,uC2;
varying float vV,vS,vVis,vL;
void main(){if(vS>uSmax||vS<uSmin||vVis<.5)discard;if(uDash>0.&&fract(vL/uDash)>.56)discard;
 float d=abs(vV);vec3 c=mix(uC1,uC0,smoothstep(uCore*.05,uCore*.7,d));c=mix(c,uC2,smoothstep(uCore*.55,uCore,d));
 float a=1.-smoothstep(uCore-.6,uCore+.6,d);float g=uGlow*exp(-max(d-uCore,0.)/max(uHalf-uCore,.5)*3.)*(1.-a);
 gl_FragColor=vec4(c*a+uC0*g,a+g)*uAlpha;}`;
const VS_F=`precision highp float;attribute vec3 aP;uniform mat4 uVP;uniform vec3 uEye;varying float vVis;
void main(){vec3 d=aP-uEye;float a=dot(d,d),b=dot(uEye,d),c=dot(uEye,uEye)-1.,D=b*b-a*c;vVis=1.;if(D>0.){float t=(-b-sqrt(D))/a;vVis=t>.9985?1.:0.;}gl_Position=uVP*vec4(aP,1.);}`;
const FS_F=`precision highp float;uniform vec4 uC;varying float vVis;void main(){if(vVis<.5)discard;gl_FragColor=uC;}`;
function prog(gl,vs,fs){const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error('Shader: '+gl.getShaderInfoLog(o));return o};
 const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,vs));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error('Programm: '+gl.getProgramInfoLog(p));
 const U={},n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);for(let i=0;i<n;i++){const k=gl.getActiveUniform(p,i).name;U[k]=gl.getUniformLocation(p,k)}
 const A={},m=gl.getProgramParameter(p,gl.ACTIVE_ATTRIBUTES);for(let i=0;i<m;i++){const k=gl.getActiveAttrib(p,i).name;A[k]=gl.getAttribLocation(p,k)}return{p,U,A}}
// ---------- Daten aufbereiten ----------
function landName(cc,spr,o){if(!cc)return'';try{const n=new Intl.DisplayNames([spr],{type:'region'}).of(cc);if(n&&n!=cc)return n}catch(e){}return o.welt?.find?.(w=>w.cc==cc)?.n||cc}
function aufbereiten(o){
 const spr=TX[o.sprache]?o.sprache:'de',T=Object.assign({},TX[spr],o.texte||{}),home=o.home;
 if(!home||home.lat==null)throw Object.assign(new Error('Heimatort fehlt'),{code:'kein-heim'});
 const S=(o.segmente||[]).filter(s=>s&&s.von&&s.nach&&isFinite(s.von.lat)&&isFinite(s.nach.lat)).map(s=>{
  const A=v3(s.von.lat,s.von.lon),B=v3(s.nach.lat,s.nach.lon),th=winkel(A,B),km=s.km??th*ERDE_KM,flug=s.flug!==false;
  return{A,B,th,km,flug,mittel:s.mittel||'auto',offen:!!s.offen,fotos:s.fotos&&s.fotos.n?s.fotos:null,von:s.von,nach:s.nach,cc:s.nach.cc||s.land_cc,land:s.land||landName(s.nach.cc,spr,o),ort:s.ort||s.nach.name,vonOrt:s.vonOrt||s.von.name,heim:!!(s.nach.home||Math.abs(s.nach.lat-home.lat)+Math.abs(s.nach.lon-home.lon)<.05)}}).filter(s=>s.th>1e-4);
 if(!S.length)throw Object.assign(new Error('Keine Strecken'),{code:'keine-strecken'});
 const lae=new Set(),orte=new Set();let km=0,kmF=0,fl=0,luft=0;
 for(const s of S){km+=s.km;if(s.flug){kmF+=s.km;fl++;luft+=s.km/800+.5}if(!s.heim){if(s.cc&&s.cc!=home.cc)lae.add(s.cc);orte.add(s.ort+'|'+s.cc)}}
 const st=Object.assign({km,kmF,kmB:km-kmF,fluege:fl,laender:[...lae],staedte:orte.size,erde:km/UMFANG,luft},o.statistik||{});
 return{spr,T,home:Object.assign({},home,{P:v3(home.lat,home.lon)}),S,st,jahr:o.jahr||new Date().getFullYear()}}
// ---------- Drehbuch: Kamera + Ereignisse als reine Funktion der Zeit ----------
const FOV=44*RAD;
const dFlug=th=>Math.max(.135,Math.min(2.4,1.75*th+.075));
const neig=d=>(48-8*SS(.1,.6,d))*RAD*(1-SS(.7,2.9,d));
function drehbuch(D){const SC=[],H=D.home.P;let t=0;const push=s=>{s.a=t;t+=s.d;SC.push(s);return s};
 const n=D.S.length;let fd=D.S.map(s=>Math.max(1400,Math.min(2600,1250+330*Math.log2(1+s.km/250)))),hd=D.S.map((s,i)=>s.heim?(i==n-1?500:300):520);
 const sum=fd.reduce((a,b)=>a+b,0)+hd.reduce((a,b)=>a+b,0),BUD=Math.min(30000,sum);
 if(sum>BUD){const f=BUD/sum;fd=fd.map(x=>Math.max(780,x*f));hd=hd.map(x=>Math.max(180,x*f))}
 {const nf=D.S.filter(s=>s.fotos&&!s.heim).length,d22=nf>8?2500:3400;hd=hd.map((x,i)=>D.S[i].fotos&&!D.S[i].heim?Math.max(x,d22):x)}
 const d0=dFlug(D.S[0].th)*.85;
 push({k:'in',d:2000,c0:{P:v3(D.home.lat-10,D.home.lon-4),d:1.9},c1:{P:D.S[0].A,d:d0}});
 let dCur=d0;
 D.S.forEach((s,i)=>{const dF=dFlug(s.th),dE=dF*.82;
  push({k:'f',d:fd[i],i,s,dS:dCur,dE,H:Math.min(.06,.085*s.th)*(s.flug?1:0)+(s.flug?0:.0006)});
  push({k:'h',d:hd[i],i,s,dE});dCur=dE*.96});
 // Überblick über alle Strecken
 let M=[0,0,0];for(const s of D.S){M=add(M,s.A);M=add(M,s.B)}M=nrm(add(M,mul(H,2)));let mx=0;for(const s of D.S)mx=Math.max(mx,winkel(M,s.A),winkel(M,s.B));
 const dU=Math.max(1.05,Math.min(3.6,1.9*mx+.55));
 push({k:'u',d:1700,c0:{P:D.S[n-1].B,d:dCur},c1:{P:M,d:dU}});
 const F=folien(D);F.forEach((f,j)=>push({k:'st',d:j==0?2000:1750,f,j,M,dU}));
 push({k:'end',d:2600,M,dU});
 return{SC,dauer:t}}
function folien(D){const T=D.T,st=D.st,F=[];
 F.push({kopf:st.fluege?T.kmK:T.unterwegsK,v:st.km,u:T.km,z:fmt(T.erde,{x:zahl(st.erde,D.spr,st.erde<10?1:0)})+(st.kmB>=1&&st.fluege?' · '+fmt(T.boden,{k:zahl(st.kmB,D.spr)}):'')});
 if(st.fluege)F.push({kopf:T.flugK,v:st.fluege,u:st.fluege==1?T.flug1:T.flugN,z:st.luft>=1?fmt(T.luft,{h:zahl(st.luft,D.spr)}):''});
 if(st.laender.length)F.push({kopf:T.landK,v:st.laender.length,u:st.laender.length==1?T.land1:T.landN,fl:st.laender.slice(0,8)});
 if(st.staedte)F.push({kopf:T.stadtK,v:st.staedte,u:st.staedte==1?T.stadt1:T.stadtN});
 return F.slice(0,4)}
function zahl(v,spr,d=0){const loc={de:'de-DE',en:'en-US',es:'es-ES'}[spr]||'de-DE';return(d?v:Math.round(v)).toLocaleString(loc,{maximumFractionDigits:d,minimumFractionDigits:d})}
// Zustand zur Zeit t: Kamera und Ereignisse
function zustand(R,t){const{SC}=R.plan,D=R.D;t=Math.max(0,Math.min(R.plan.dauer-1,t));let i=0;while(i<SC.length-1&&t>=SC[i+1].a)i++;const s=SC[i],lt=t-s.a,u=C(lt/s.d);
 let P,d,flz=null,prog=new Array(D.S.length).fill(0),aktiv=-1,fu=0,dim=0;
 for(const x of SC)if(x.k=='f'&&x.a+x.d<=t)prog[x.i]=1;
 if(s.k=='in'){const e=EIO3(SS(.18,1,u));P=nrm(slerp(s.c0.P,s.c1.P,e));d=Math.exp(L(Math.log(s.c0.d),Math.log(s.c1.d),e))}
 else if(s.k=='f'){const pe=EIO(u),ce=EIO(C(u*1.03-.015));P=slerp(s.s.A,s.s.B,ce);d=L(s.dS,s.dE,SS(0,1,u))*(1+.2*Math.sin(PI*u)*Math.min(1,s.s.th*8));prog[s.i]=pe;aktiv=s.i;fu=u;
  flz={i:s.i,p:pe,u,a:SS(0,.05,u)*(1-SS(.76,.88,u))}}
 else if(s.k=='h'){P=s.s.B;d=s.dE*(1-.04*EO(u));aktiv=s.i;fu=1;flz={i:s.i,p:1,u:1,a:0,h:u}}
 else if(s.k=='u'){const e=EIO3(u);P=nrm(slerp(s.c0.P,s.c1.P,e));d=Math.exp(L(Math.log(s.c0.d),Math.log(s.c1.d),e))}
 else{const tt=t-SC.find(x=>x.k=='st'||x.k=='end').a,r=tt*.0032*RAD*1000/1000;const[la,lo]=ll(s.M);P=v3(la,lo+tt*.004);d=s.dU*(1+tt/90000);dim=s.k=='end'?.0:.0}
 return{s,i,lt,u,P,d,flz,prog,aktiv,fu,t}}
function kamera(P,d,W,H){const n=nrm(P),tau=neig(d);let nord=[-n[2]*n[0],-n[2]*n[1],1-n[2]*n[2]];if(len(nord)<1e-6)nord=[1,0,0];nord=nrm(nord);
 const eye=add(n,mul(add(mul(n,Math.cos(tau)),mul(nord,-Math.sin(tau))),d)),up=nrm(add(mul(n,Math.sin(tau)),mul(nord,Math.cos(tau))));
 const fern=len(eye)+1.2,nah=Math.max(.0015,d*.25);const VP=mm(persp(FOV,W/H,nah,fern),lookAt(eye,n,up));return{eye,VP,inv:inv4(VP),tau,d,n,W,H}}
function proj(K,p){const m=K.VP,x=m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12],y=m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13],w=m[3]*p[0]+m[7]*p[1]+m[11]*p[2]+m[15];if(w<=1e-6)return null;return[(x/w*.5+.5)*K.W,(.5-y/w*.5)*K.H,w]}
function sichtbar(K,P){const d=sub(P,K.eye),a=dot(d,d),b=dot(K.eye,d),c=dot(K.eye,K.eye)-1,D=b*b-a*c;if(D<0)return true;return(-b-Math.sqrt(D))/a>.9985}
// Bogenpunkt (Höhe h·sin(πs) über Grund)
const bogen=(s,H,q)=>{const g=slerp(s.A,s.B,q),sn=Math.sin(PI*q);if(!s.seite)s.seite=nrm(crs(nrm(sub(s.B,s.A)),nrm(add(s.A,s.B))));return mul(nrm(add(g,mul(s.seite,s.th*.035*sn))),1+H*sn)};
// ---------- Kacheln (Fenster aus 2×2 Paketen in Web-Mercator) ----------
function merc(P){const[la,lo]=ll(P),l=Math.max(-85.05,Math.min(85.05,la))*RAD;return[(lo+180)/360,(1-Math.log(Math.tan(PI/4+l/2))/PI)/2,la]}
function fensterFuer(R,P,d){const[mx,my,la]=merc(P),kmPx=2*d*Math.tan(FOV/2)*ERDE_KM/1920,cos=Math.max(.2,Math.cos(la*RAD));
 if(UMFANG/4096<=kmPx*1.5)return null;
 let z=5;for(const zz of[5,6,7]){z=zz;if(UMFANG*cos/(256*2**zz)<=kmPx*1.0)break}
 for(;z>=5;z--){const n=2**z/4,px=Math.max(0,Math.min(n-2,Math.round(mx*n)-1)),py=Math.max(0,Math.min(n-2,Math.round(my*n)-1));
  if(R.hat(z,px,py)&&R.hat(z,px+1,py)&&R.hat(z,px,py+1)&&R.hat(z,px+1,py+1))return{z,px,py,id:z+'/'+px+'_'+py,rect:[px/n,py/n,(px+2)/n,(py+2)/n]}}
 return null}
const paketUrls=(R,f)=>[[0,0],[1,0],[0,1],[1,1]].map(([a,b])=>`${R.basis}erde/k/${f.z}/${f.px+a}_${f.py+b}.jpg`);
// ---------- Renderer ----------
class Globus{
 constructor(canvas,R){this.R=R;this.cv=canvas;const gl=canvas.getContext('webgl',{antialias:true,alpha:false,premultipliedAlpha:true,preserveDrawingBuffer:false,powerPreference:'high-performance'});
  if(!gl)throw Object.assign(new Error('kein WebGL'),{code:'kein-webgl'});this.gl=gl;gl.getExtension('OES_standard_derivatives');this.ani=gl.getExtension('EXT_texture_filter_anisotropic')||gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  this.pG=prog(gl,VS_Q,FS_G);this.pL=prog(gl,VS_L,FS_L);this.pF=prog(gl,VS_F,FS_F);
  this.quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  this.slots=[0,1].map(()=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,2048,2048,0,gl.RGB,gl.UNSIGNED_BYTE,null);this.texPar(false);return{t,f:null,bereit:false,ab:-1e9,benutzt:0,laedt:null}});
  this.linien=[];this.laender={}}
 texPar(mip){const gl=this.gl;gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,mip?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);if(this.ani)gl.texParameterf(gl.TEXTURE_2D,this.ani.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(16,gl.getParameter(this.ani.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))}
 basis(img){const gl=this.gl;this.tb=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.tb);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img);gl.generateMipmap(gl.TEXTURE_2D);
  this.texPar(true);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT)}
 // Polylinie: Punkte (vec3) + Parameter s (0..1) + Länge (für Strichelung)
 linie(P,S){const gl=this.gl,n=P.length,f=new Float32Array(n*2*12),I=new Uint16Array((n-1)*6);let lg=0;
  for(let i=0;i<n;i++){const a=P[Math.max(0,i-1)],b=P[Math.min(n-1,i+1)];if(i)lg+=len(sub(P[i],P[i-1]));for(let k=0;k<2;k++){const o=(i*2+k)*12;f.set(P[i],o);f.set(a,o+3);f.set(b,o+6);f[o+9]=k?1:-1;f[o+10]=S[i];f[o+11]=lg}}
  for(let i=0;i<n-1;i++)I.set([i*2,i*2+1,i*2+2,i*2+1,i*2+3,i*2+2],i*6);
  const vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,f,gl.STATIC_DRAW);const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,I,gl.STATIC_DRAW);
  return{vb,ib,n:I.length,lg}}
 flaeche(T){const gl=this.gl,b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,T,gl.STATIC_DRAW);return{b,n:T.length/3}}
 // Fenster laden: 4 Pakete dekodieren und hochladen (sofort = für Video, sonst je Bild ein Paket)
 async fensterLaden(sl,f,t,sofort){const gl=this.gl;sl.bereit=false;sl.f=f;const tok=sl.laedt={};
  let B;try{B=await Promise.all(paketUrls(this.R,f).map(async u=>dekodiere(await paketBlob(u))))}catch(e){if(sl.laedt===tok){sl.f=null;sl.laedt=null}return}if(sl.laedt!==tok||this.weg)return;
  const hoch=k=>{gl.bindTexture(gl.TEXTURE_2D,sl.t);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texSubImage2D(gl.TEXTURE_2D,0,(k&1)*1024,(k>>1)*1024,gl.RGB,gl.UNSIGNED_BYTE,B[k]);B[k].close?.()};
  if(sofort)for(let k=0;k<4;k++)hoch(k);else for(let k=0;k<4;k++){await new Promise(r=>requestAnimationFrame(r));if(sl.laedt!==tok||this.weg)return;hoch(k)}
  gl.bindTexture(gl.TEXTURE_2D,sl.t);gl.generateMipmap(gl.TEXTURE_2D);this.texPar(true);sl.bereit=true;sl.ab=sofort?t:null;sl.laedt=null}
 // Welche Fenster braucht Zeit t? (aktuell + Vorschau) → Slots füllen
 async sichern(t,sofort){const R=this.R,need=[];for(const dt of[0,650]){const Z=zustand(R,t+dt),f=fensterFuer(R,Z.P,Z.d);if(f&&!need.some(x=>x.id==f.id))need.push(f)}
  for(const sl of this.slots)if(sl.f&&need.some(f=>f.id==sl.f.id))sl.benutzt=t;
  const jobs=[];for(const f of need){if(this.slots.some(sl=>sl.f&&sl.f.id==f.id))continue;const frei=this.slots.filter(sl=>!sl.laedt&&!(sl.f&&need.some(x=>x.id==sl.f.id))).sort((a,b)=>a.benutzt-b.benutzt)[0];if(!frei)break;frei.benutzt=t;jobs.push(this.fensterLaden(frei,f,t,sofort))}
  if(sofort)await Promise.all(jobs);else jobs.forEach(j=>j.catch(()=>{}))}
 render(t,K,Z,echtzeit){const gl=this.gl,R=this.R,W=this.cv.width,H=this.cv.height,sc=H/1920;gl.viewport(0,0,W,H);gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);
  // Globus
  const g=this.pG;gl.useProgram(g.p);gl.bindBuffer(gl.ARRAY_BUFFER,this.quad);gl.enableVertexAttribArray(g.A.p);gl.vertexAttribPointer(g.A.p,2,gl.FLOAT,false,0,0);
  gl.uniformMatrix4fv(g.U.uInv,false,K.inv);gl.uniform3fv(g.U.uEye,K.eye);gl.uniform3fv(g.U.uBg,R.hg);
  const now=echtzeit?performance.now():t;const ord=this.slots.slice().sort((a,b)=>(a.f?.z||0)-(b.f?.z||0));
  ord.forEach((sl,k)=>{gl.activeTexture(gl.TEXTURE1+k);gl.bindTexture(gl.TEXTURE_2D,sl.t);gl.uniform1i(g.U['uS'+k],1+k);if(sl.bereit&&sl.ab==null)sl.ab=now;
   gl.uniform4fv(g.U['uR'+k],sl.f?sl.f.rect:[-3,-3,-2,-2]);gl.uniform1f(g.U['uA'+k],sl.bereit&&sl.f?SS(0,280,now-sl.ab):0)});
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.tb);gl.uniform1i(g.U.uBase,0);gl.uniform1f(g.U.uDim,Z.dim||0);
  gl.drawArrays(gl.TRIANGLE_STRIP,0,4);gl.disableVertexAttribArray(g.A.p);
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  // Länderfläche
  const f=this.pF;gl.useProgram(f.p);gl.uniformMatrix4fv(f.U.uVP,false,K.VP);gl.uniform3fv(f.U.uEye,K.eye);gl.enableVertexAttribArray(f.A.aP);
  for(const[cc,a]of Z.laender){const m=this.laender[cc];if(!m||a<=0)continue;gl.bindBuffer(gl.ARRAY_BUFFER,m.fl.b);gl.vertexAttribPointer(f.A.aP,3,gl.FLOAT,false,0,0);const al=.32*a;gl.uniform4f(f.U.uC,.5*al,.72*al,1*al,al);gl.drawArrays(gl.TRIANGLES,0,m.fl.n)}
  gl.disableVertexAttribArray(f.A.aP);
  // Linien
  const l=this.pL;gl.useProgram(l.p);gl.uniformMatrix4fv(l.U.uVP,false,K.VP);gl.uniform2f(l.U.uRes,W/2,H/2);gl.uniform3fv(l.U.uEye,K.eye);
  for(const x of['aP','aA','aB','aX'])gl.enableVertexAttribArray(l.A[x]);
  const zeich=(L,o)=>{gl.bindBuffer(gl.ARRAY_BUFFER,L.vb);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,L.ib);const st=48;gl.vertexAttribPointer(l.A.aP,3,gl.FLOAT,false,st,0);gl.vertexAttribPointer(l.A.aA,3,gl.FLOAT,false,st,12);gl.vertexAttribPointer(l.A.aB,3,gl.FLOAT,false,st,24);gl.vertexAttribPointer(l.A.aX,3,gl.FLOAT,false,st,36);
   gl.uniform1f(l.U.uHalf,o.half*sc);gl.uniform1f(l.U.uCore,o.core*sc);gl.uniform1f(l.U.uSmax,o.smax??2);gl.uniform1f(l.U.uSmin,o.smin??-1);gl.uniform1f(l.U.uAlpha,o.a??1);gl.uniform1f(l.U.uGlow,o.glow||0);gl.uniform1f(l.U.uDash,o.dash||0);
   gl.uniform3fv(l.U.uC0,o.c0);gl.uniform3fv(l.U.uC1,o.c1||o.c0);gl.uniform3fv(l.U.uC2,o.c2||o.c0);gl.drawElements(gl.TRIANGLES,L.n,gl.UNSIGNED_SHORT,0)};
  for(const[cc,a]of Z.laender){const m=this.laender[cc];if(!m||a<=0)continue;for(const r of m.ringe)zeich(r,{half:1.8,core:1.4,a:.85*a,c0:[.66,.84,1]})}
  const BL=[.13,.47,1],HELL=[.42,.7,1],DUNK=[.02,.16,.56],dashW=Math.max(.0009,K.d*.012);
  this.R.D.S.forEach((s,i)=>{const p=Z.prog[i];if(p<=0)return;const L=this.linien[i];
   if(s.flug){if(i==Z.aktiv)zeich(L.schatten,{half:2,core:1.4,smax:p,a:.2*Z.la*(1-Z.fu*.0),c0:[0,0,0]});zeich(L.bogen,{half:11,core:5.6,smax:p,glow:.28,a:Z.la,c0:BL,c1:HELL,c2:DUNK})}
   else zeich(L.bogen,s.offen?{half:5,core:2.4,smax:p,glow:.08,a:Z.la*.6,c0:[.7,.73,.78],c1:[.84,.86,.9],c2:[.48,.52,.6],dash:dashW*1.7}:{half:6,core:3.2,smax:p,glow:.25,a:Z.la,c0:[.95,.97,1],c1:[1,1,1],c2:[.55,.7,.95],dash:dashW})});
  for(const x of['aP','aA','aB','aX'])gl.disableVertexAttribArray(l.A[x]);gl.disable(gl.BLEND)}
 weg_(){this.weg=1;try{this.gl.getExtension('WEBGL_lose_context')?.loseContext()}catch(e){}}}
// ---------- Ressourcen (einmal je Recap) ----------
async function vorbereiten(o,fort=()=>{}){
 const R={o,basis:(o.basis||'').replace(/([^/])$/,'$1/'),hg:[.085,.088,.10]};R.D=aufbereiten(o);R.plan=drehbuch(R.D);
 const schrift=o.schrift||'Figtree, system-ui, -apple-system, "Segoe UI", sans-serif';R.F=schrift;
 const [idx,flags,welt]=await Promise.all([json(R.basis+'erde/index.json').catch(()=>({z:{5:null,6:null}})),json(o.daten?.flags??'flags.json').catch(()=>({})),json(o.daten?.welt??'world.json').catch(()=>null)]);
 R.idx={};for(const k in idx.z)R.idx[k]=idx.z[k]?new Set(idx.z[k]):'alle';
 R.hat=(z,x,y)=>{const s=R.idx[z];if(!s)return false;const n=2**z/4;if(x<0||y<0||x>=n||y>=n)return false;return s=='alle'||s.has(x+'_'+y)};
 R.D.welt=welt;
 // Pakete für den ganzen Ablauf vorladen (nur Blobs), mit Fortschritt
 const need=new Set();for(let t=0;t<R.plan.dauer;t+=120){const Z=zustand(R,t),f=fensterFuer(R,Z.P,Z.d);if(f)for(const u of paketUrls(R,f))need.add(u)}
 const L=[R.basis+'erde/erde_4k.jpg',...need];let fertig=0;const tick=()=>fort(++fertig/(L.length+2));
 const basisImg=paketBlob(L[0]).then(dekodiere).then(x=>(tick(),x));basisImg.catch(()=>{});
 let q=[...need];await Promise.all(Array.from({length:6},async()=>{while(q.length){const u=q.shift();await paketBlob(u).catch(()=>{});tick()}}));
 R.basisImg=await basisImg;
 // Flaggen + Schriften + Logo
 const ccs=new Set([R.D.home.cc,...R.D.S.map(s=>s.cc),...R.D.S.map(s=>s.von.cc),...R.D.st.laender].filter(Boolean));R.flag={};
 await Promise.all([...ccs].map(async c=>{const s=flags&&flags[c];if(!s)return;try{R.flag[c]=await bild('data:image/svg+xml,'+encodeURIComponent(s.replace('<svg ','<svg width="513" height="342" preserveAspectRatio="none" ')))}catch(e){}}));
 try{R.logo=await bild(o.logo||R.basis+'zeichen.svg')}catch(e){R.logo=null}
 try{if(document.fonts){await Promise.all(['600 40px','700 40px','800 40px'].map(w=>document.fonts.load(w+' '+schrift.split(',')[0])));await document.fonts.load('500 40px Cinzel').catch(()=>{})}}catch(e){}
 tick();
 // Länderformen (Ziel- und Heimatland) aus world.json: Ringe → Dreiecke (earcut) → Kugel
 R.formen={};const lc=new Set([R.D.home.cc,...R.D.S.map(s=>s.cc)].filter(Boolean));
 if(welt&&Array.isArray(welt)){let ec=null;try{ec=(await skript(R.basis+'lib/earcut.min.js','earcut'));ec=ec.default||ec}catch(e){}
  for(const cc of lc){const w=welt.find(x=>x.cc==cc);if(!w||!w.d)continue;const ringe=pfadRinge(w.d);const tri=[];
   if(ec)for(const r of ringe){const flat=r.flat(),I=ec(flat,null,2);for(let k=0;k<I.length;k+=3)teile(r[I[k]],r[I[k+1]],r[I[k+2]],tri,0)}
   R.formen[cc]={ringe,tri:new Float32Array(tri)}}}
 tick();return R}
// Dreieck in Länge/Breite fein unterteilen, damit es der Kugel folgt
function teile(a,b,c,out,t){const e=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]),m=(p,q)=>[(p[0]+q[0])/2,(p[1]+q[1])/2];
 if(t<6&&Math.max(e(a,b),e(b,c),e(c,a))>1.6){const ab=m(a,b),bc=m(b,c),ca=m(c,a);teile(a,ab,ca,out,t+1);teile(ab,b,bc,out,t+1);teile(ca,bc,c,out,t+1);teile(ab,bc,ca,out,t+1);return}
 for(const p of[a,b,c])out.push(...mul(v3(p[1],p[0]),1.0004))}
function globusBauen(cv,R){const G=new Globus(cv,R);G.basis(R.basisImg);
 for(const s of R.D.S){const n=Math.max(24,Math.min(140,Math.round(s.th*400))),P=[],Sh=[],S=[],H=s.flug?Math.min(.06,.085*s.th):.0006;
  for(let k=0;k<=n;k++){const q=k/n;P.push(bogen(s,H,q));Sh.push(mul(bogen(s,0,q),1.0004));S.push(q)}
  G.linien.push({bogen:G.linie(P,S),schatten:G.linie(Sh,S)})}
 for(const cc in R.formen){const f=R.formen[cc];G.laender[cc]={fl:G.flaeche(f.tri),ringe:f.ringe.filter(r=>r.length>=4).map(r=>{const P=[],S=[];const st=Math.max(1,Math.floor(r.length/1500));for(let k=0;k<r.length;k+=st){P.push(mul(v3(r[k][1],r[k][0]),1.0006));S.push(0)}P.push(P[0]);S.push(0);return G.linie(P,S)})}}
 return G}
// ---------- Ebene über dem Globus (Texte, Flugzeug, Marker) ----------
function lagen(R,Z){const D=R.D,SC=R.plan.SC,t=Z.t;const lab=new Map(),land=new Map(),mark=[];
 const setz=(m,k,v)=>m.set(k,Math.max(m.get(k)||0,v));
 // Heimat immer
 setz(lab,'H',1);
 for(const x of SC){if(x.k!='f')continue;const s=x.s,u=(t-x.a)/x.d,h=SC[SC.indexOf(x)+1],end=h.a+h.d,un=(t-end)/1;
  // Ziel: Label/Ring ab Anflug bis zum Abflug der nächsten Strecke (dann ausblenden)
  if(u>=.6&&t<end+1500){let a=SS(.84,.97,u);if(t>end)a*=1-SS(900,1500,t-end);if(!s.heim)setz(lab,'Z'+x.i,a);setz(land,s.cc,SS(.55,.9,u)*(t>end?1-SS(500,1100,t-end):1));if(!s.heim)mark.push({P:s.B,a,pop:C((t-(x.a+x.d*.93))/380)})}}
 if(Z.s.k=='u'||Z.s.k=='st'||Z.s.k=='end'){const a=1-SS(0,500,t-Z.s.a);for(const[k,v]of lab)if(k!='H')lab.set(k,v*a);for(const[k,v]of land)land.set(k,v*a);if(Z.s.k!='u')lab.set('H',1-SS(0,300,t-SC.find(q=>q.k=='st').a))}
 return{lab,land,mark}}
function rr(g,x,y,w,h,r){g.beginPath();if(g.roundRect)g.roundRect(x,y,w,h,r);else g.rect(x,y,w,h)}
function flagge(g,R,cc,x,y,w,h){const f=R.flag[cc];g.save();rr(g,x,y,w,h,Math.max(2,h*.14));g.clip();if(f)g.drawImage(f,x,y,w,h);else{g.fillStyle='rgba(255,255,255,.3)';g.fillRect(x,y,w,h)}g.restore();
 g.save();rr(g,x,y,w,h,Math.max(2,h*.14));g.lineWidth=Math.max(1,h*.04);g.strokeStyle='rgba(0,0,0,.18)';g.stroke();g.restore()}
function schatten(g,s,b=8,a=.5){g.shadowColor=`rgba(0,0,0,${a})`;g.shadowBlur=b*s;g.shadowOffsetY=1.5*s}
// Label: Flagge + Name, versetzt über (oder unter) dem Ort, immer voll lesbar; kurzes Einblenden mit leichtem Hochgleiten
function label(g,R,K,P,cc,txt,a,s,o={}){if(a<=.01||!sichtbar(K,P))return;const q=proj(K,P);if(!q)return;const[x,y]=q,gross=o.gross||1,ein=EO(C(a*1.25));g.save();g.globalAlpha=C(a*1.4);
 const fs=44*s*gross,fw=fs*1.12,fh=fw*.68;g.font=`700 ${fs}px ${R.F}`;const tw=g.measureText(txt).width,w=fw+10*s+tw,x0=x-w/2+(o.dx||0)*s,rise=(1-ein)*10*s,yb=o.unten?y+fh+30*s-rise:y-28*s+rise;
 if(o.pille>0){g.save();g.globalAlpha=C(a*1.4)*o.pille*.5;g.fillStyle='#2A3340';rr(g,x0-14*s,yb-fh*.86-10*s,w+28*s,fh+20*s,(fh+20*s)/2);g.fill();g.restore()}
 schatten(g,s,o.stark?14:10,o.stark?.75:.6);if(cc)flagge(g,R,cc,x0,yb-fh*.86,fw,fh);g.fillStyle='#fff';g.fillText(txt,x0+fw+10*s,yb);if(o.stark){g.shadowBlur=3*s;g.shadowColor='rgba(0,0,0,.5)';g.fillText(txt,x0+fw+10*s,yb)}g.restore();
 g.save();g.globalAlpha=C(a*1.4);g.fillStyle='#fff';schatten(g,s,10,.6);g.beginPath();g.arc(x,y,(o.stark?6.5:5.5)*s,0,PI*2);g.fill();if(o.stark){g.globalAlpha*=.35;g.beginPath();g.arc(x,y,12*s,0,PI*2);g.fill()}g.restore()}
// weißer Kreis-Marker am Ziel mit kleinem Pulsieren
function ring(g,K,P,a,pop,s,t){if(a<=.01||!sichtbar(K,P))return;const q=proj(K,P);if(!q)return;const[x,y]=q,sq=Math.cos(K.tau)*.9+.1,k=1+.7*(1-EO(C(pop)));g.save();g.globalAlpha=a*C(pop*2);g.translate(x,y);g.scale(1,sq);
 g.strokeStyle='#fff';g.lineWidth=3.4*s/sq**.5;schatten(g,s,6,.45);g.beginPath();g.arc(0,0,20*s*k,0,PI*2);g.stroke();g.beginPath();g.arc(0,0,9*s*k,0,PI*2);g.lineWidth=2*s;g.globalAlpha*=.7;g.stroke();
 const ph=((t/950)%1+1)%1;g.globalAlpha=a*C(pop*2)*(1-ph)*.75;g.lineWidth=2.4*s;g.shadowBlur=0;g.beginPath();g.arc(0,0,20*s*k*(1+1.1*EO(ph)),0,PI*2);g.stroke();g.restore()}
function ebene(g,R,K,Z){const W=K.W,H=K.H,s=H/1920,D=R.D,T=D.T,t=Z.t,SC=R.plan.SC,ly=lagen(R,Z);Z.laender=[...ly.land];
 g.textBaseline='alphabetic';g.textAlign='left';
 // Flugzeug / Bodensymbol
 const fz=Z.flz;if(fz&&fz.a>0){const sg=D.S[fz.i],x=SC.find(q=>q.k=='f'&&q.i==fz.i),Hh=sg.flug?Math.min(.06,.085*sg.th):.0006,q=Math.min(.999,Math.max(.001,fz.p)),P=bogen(sg,Hh,q),P2=bogen(sg,Hh,Math.min(1,q+.004)),Pm=bogen(sg,Hh,Math.max(0,q-.004));
  if(sichtbar(K,P)){const a=proj(K,P),b=proj(K,P2),c=proj(K,Pm);if(a&&b&&c){
   if(sg.flug){const F=nrm(sub(P2,Pm)),Rv=nrm(crs(F,nrm(P))),e=.01*K.d,pf=proj(K,add(P,mul(F,e))),pr=proj(K,add(P,mul(Rv,e)));
    let fx=pf[0]-a[0],fy=pf[1]-a[1],rx=pr[0]-a[0],ry=pr[1]-a[1];const m=Math.max(Math.hypot(fx,fy),Math.hypot(rx,ry))||1,gr=132*s/m;fx*=gr;fy*=gr;rx*=gr;ry*=gr;
    const FZ=flugzeug(),S0=FZ.c.width,G=nrm(P),ground=proj(K,bogen(sg,0,q)),la=fz.a*(1-SS(.25,1,fz.h||0));
    // Schatten am Boden
    if(ground){ground[0]=a[0]+(ground[0]-a[0])*.22;ground[1]=a[1]+(ground[1]-a[1])*.22;g.save();g.globalAlpha=.3*la;g.filter&&(g.filter=`blur(${3*s}px)`);g.setTransform(rx/S0,ry/S0,-fx/S0,-fy/S0,ground[0]+6*s,ground[1]+10*s);g.drawImage(FZ.sch,-S0/2,-S0/2);g.restore();g.filter&&(g.filter='none')}
    g.save();g.globalAlpha=la;g.setTransform(rx/S0,ry/S0,-fx/S0,-fy/S0,a[0],a[1]);g.drawImage(FZ.c,-S0/2,-S0/2);g.restore();g.setTransform(1,0,0,1,0,0)}
   else fahr22(g,K,sg,Hh,q,fz,s,t)}}}
 // Ringe + Labels
 for(const m of ly.mark)ring(g,K,m.P,m.a,m.pop,s,t);
 const H0=D.home;label(g,R,K,H0.P,H0.cc,H0.name,ly.lab.get('H')*C((t-700)/500),s,{gross:1.06,stark:1});
 for(const[k,a]of ly.lab){if(k=='H')continue;const i=+k.slice(1),sg=D.S[i],x=SC.find(q=>q.k=='f'&&q.i==i),pl=SS(x.a+x.d*.9,x.a+x.d*1.02,t)*(1-SS(x.a+x.d+120,x.a+x.d+600,t));const pa=proj(K,bogen(sg,sg.flug?Math.min(.06,.085*sg.th):.0006,.8)),pb=proj(K,sg.B),unten=!!(pa&&pb&&pa[1]<pb[1]-4*s&&Math.abs(pa[0]-pb[0])<Math.abs(pa[1]-pb[1])*1.6);label(g,R,K,sg.B,sg.cc,sg.ort,a,s,{pille:pl,unten})}
 // Kilometerzähler (Mitte, 64 % Höhe)
 const ak=Z.aktiv;if(ak>=0&&Z.s.k!='u'){const sg=D.S[ak],x=SC.find(q=>q.k=='f'&&q.i==ak),u=C((t-x.a)/x.d),val=Math.round(sg.km*EIO(C(u*1.04))),a=SS(0,.08,u)*(Z.s.k=='h'?(Z.s.s&&Z.s.s.fotos&&!Z.s.s.heim?1-SS(0,.12,Z.u):1-SS(.55,1,Z.u)):1);
  if(a>0){g.save();g.globalAlpha=a;schatten(g,s,8,.45);g.font=`600 ${46*s}px ${R.F}`;const txt='+'+val,w1=g.measureText(txt).width;g.font=`600 ${22*s}px ${R.F}`;const w2=g.measureText(' km').width;const x0=W/2-(w1+w2)/2,y=H*.64;
   g.font=`600 ${46*s}px ${R.F}`;g.fillStyle='#fff';g.fillText(txt,x0,y);g.font=`600 ${22*s}px ${R.F}`;g.fillStyle='rgba(255,255,255,.72)';g.fillText(' km',x0+w1,y);g.restore()}}
 // Land unten (Flagge + Name), Wechsel mit Aus-/Einblenden
 let bl=null,ba=0;{let cur={cc:D.home.cc,name:landName(D.home.cc,D.spr,D),a:SS(400,900,t)},prev=null;
  for(const x of SC){if(x.k!='f'||t<x.a)continue;prev=cur;cur={cc:x.s.cc,name:x.s.land,a0:x.a};}
  if(cur.a0!=null&&prev&&prev.cc!=cur.cc){const lt=t-cur.a0;if(lt<260){bl=prev;ba=1-SS(0,260,lt)}else{bl=cur;ba=SS(260,560,lt)}}else{bl=cur;ba=cur.a??1}
  if(Z.s.k=='u'||Z.s.k=='st'||Z.s.k=='end')ba*=1-SS(0,400,t-SC.find(q=>q.k=='u').a)}
 if(bl&&ba>0){g.save();g.globalAlpha=ba;const fs=58*s,fw=fs*1.12,fh=fw*.68;g.font=`600 ${fs}px ${R.F}`;const tw=g.measureText(bl.name).width,w=fw+16*s+tw,x0=W/2-w/2,y=H*.905;schatten(g,s,10,.5);
  if(bl.cc)flagge(g,R,bl.cc,x0,y-fh*.84,fw,fh);g.fillStyle='#fff';g.fillText(bl.name,x0+fw+16*s,y);g.restore()}
 // Titel oben
 const ta=SS(250,700,t)*(Z.s.k=='end'?1-SS(0,400,Z.lt):1);if(ta>0){g.save();g.globalAlpha=ta;g.font=`700 ${44*s}px ${R.F}`;g.textAlign='center';schatten(g,s,8,.55);g.fillStyle='#fff';g.fillText(fmt(T.titel,{j:D.jahr}),W/2,H*.21);g.restore()}
 if(Z.s.k=='h'&&Z.s.s&&Z.s.s.fotos&&!Z.s.s.heim)fotos22(g,R,Z,W,H,s);
 if(Z.s.k=='st')folie(g,R,Z,W,H,s);if(Z.s.k=='end')abspann(g,R,Z,W,H,s);if(Z.s.k=='u'||Z.s.k=='st'){}}
function folie(g,R,Z,W,H,s){const f=Z.s.f,lt=Z.lt,d=Z.s.d,D=R.D,first=Z.s.j==0;
 const veil=first?SS(0,400,lt):1;g.save();const q=g.createLinearGradient(0,0,0,H);q.addColorStop(0,`rgba(2,6,14,${.25*veil})`);q.addColorStop(.5,`rgba(2,6,14,${.62*veil})`);q.addColorStop(1,`rgba(2,6,14,${.35*veil})`);g.fillStyle=q;g.fillRect(0,0,W,H);g.restore();
 const a=EO(C(lt/320))*(1-SS(d-240,d,lt)),dy=(1-EO(C(lt/420)))*40*s;g.save();g.globalAlpha=a;g.textAlign='center';schatten(g,s,14,.5);
 g.font=`800 ${30*s}px ${R.F}`;g.fillStyle='#F2D58A';if('letterSpacing'in g)g.letterSpacing=`${6*s}px`;g.fillText(f.kopf,W/2,H*.40+dy);if('letterSpacing'in g)g.letterSpacing='0px';
 const v=f.v*(.35+.65*EO(C(lt/700)));g.font=`800 ${190*s}px ${R.F}`;g.fillStyle='#fff';g.fillText(zahl(v,D.spr),W/2,H*.40+200*s+dy);
 g.font=`700 ${54*s}px ${R.F}`;g.fillText(f.u,W/2,H*.40+280*s+dy);
 if(f.z){g.font=`600 ${34*s}px ${R.F}`;g.fillStyle='rgba(255,255,255,.82)';g.fillText(f.z,W/2,H*.40+350*s+dy)}
 if(f.fl){const n=f.fl.length,fw=78*s,fh=fw*.68,gap=16*s,tw=n*fw+(n-1)*gap;f.fl.forEach((c,i)=>{const aa=EO(C((lt-250-i*70)/300));g.globalAlpha=a*aa;flagge(g,R,c,W/2-tw/2+i*(fw+gap),H*.40+330*s+dy+(1-aa)*20*s,fw,fh)})}
 g.restore()}
function abspann(g,R,Z,W,H,s){const lt=Z.lt,a=SS(0,500,lt);g.save();g.globalAlpha=a;const q=g.createRadialGradient(W/2,H*.45,0,W/2,H*.45,H*.75);q.addColorStop(0,'#13304A');q.addColorStop(1,'#060D17');g.fillStyle=q;g.fillRect(0,0,W,H);
 const b=EO(C((lt-200)/700)),sz=300*s*(.9+.1*b);g.globalAlpha=a*b;if(R.logo)g.drawImage(R.logo,W/2-sz/2,H*.36-sz/2,sz,sz*(R.logo.height/R.logo.width||1));
 g.textAlign='center';g.fillStyle='#E9C46A';g.font=`500 ${92*s}px Cinzel, Georgia, serif`;if('letterSpacing'in g)g.letterSpacing=`${10*s}px`;g.fillText(R.o.marke||'RUTAVIA',W/2+5*s,H*.36+sz*.5+120*s);if('letterSpacing'in g)g.letterSpacing='0px';
 const c=EO(C((lt-600)/600));g.globalAlpha=a*c;g.fillStyle='rgba(255,255,255,.86)';g.font=`600 ${36*s}px ${R.F}`;g.fillText(R.D.T.neu,W/2,H*.36+sz*.5+200*s);
 g.fillStyle='rgba(255,255,255,.55)';g.font=`600 ${28*s}px ${R.F}`;g.fillText(R.o.url||'',W/2,H*.86);g.restore()}
// ein ganzes Bild zeichnen (Globus + Ebene)
function bildZeichnen(R,G,g2,t,echtzeit){const W=G.cv.width,H=G.cv.height,Z=zustand(R,t);const K=kamera(Z.P,Z.d,W,H);
 Z.la=1;g2.clearRect(0,0,g2.canvas.width,g2.canvas.height);g2.save();const sx=g2.canvas.width/W;if(sx!=1)g2.scale(sx,sx);ebene(g2,R,K,Z);g2.restore();
 G.render(t,K,Z,echtzeit);return Z}
// ---------- Öffentliche API ----------
const RG={};
RG.unterstuetzt=()=>{try{const c=document.createElement('canvas');const ok=!!(c.getContext('webgl'));return ok}catch(e){return false}};
RG.texte=TX;
// Segmente aus fjStrecken(legs) (build/s4/recap.js): Flug/Boden-Entscheidung bleibt dort (fjFlug), hier nur Umformen.
// hilfen: {landName(cc)→Name, mittel(leg)→'auto'|'zug'|'schiff'}
RG.ausStrecken=(legs,h={})=>legs.map(l=>({von:{name:l.a.name,cc:l.a.cc,lat:l.a.lat,lon:l.a.lon,home:!!l.a.home},nach:{name:l.b.name,cc:l.b.cc,lat:l.b.lat,lon:l.b.lon,home:!!l.b.home},km:l.km,flug:!!l.flug,mittel:l.flug?undefined:(h.mittel?h.mittel(l):'auto'),land:h.landName?h.landName(l.b.cc):undefined,ort:l.b.name}));
RG.start=async function(box,o={}){
 if(!RG.unterstuetzt())throw Object.assign(new Error('kein WebGL'),{code:'kein-webgl'});
 const wrap=document.createElement('div');wrap.className='rg-globus';wrap.style.cssText='position:relative;width:100%;height:100%;overflow:hidden;background:#090B10;touch-action:manipulation';
 const cv=document.createElement('canvas'),ov=document.createElement('canvas');for(const c of[cv,ov])c.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block';
 const lad=document.createElement('div');lad.style.cssText='position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;color:#fff;font:600 17px '+(o.schrift||'Figtree, system-ui, sans-serif');
 const T=Object.assign({},TX[TX[o.sprache]?o.sprache:'de'],o.texte||{});lad.innerHTML=`<div style="opacity:.85">${T.laden}</div><div style="width:180px;height:6px;border-radius:3px;background:rgba(255,255,255,.18);overflow:hidden"><i style="display:block;height:100%;width:0;background:#D4A23A;border-radius:3px;transition:width .2s"></i></div>`;
 wrap.append(cv,ov,lad);box.appendChild(wrap);
 const R=await vorbereiten(o,p=>{lad.querySelector('i').style.width=Math.round(p*100)+'%'});
 const groesse=()=>{const r=wrap.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1);let w=Math.round(r.width*dpr),h=Math.round(r.height*dpr);if(!w||!h){w=540;h=960}cv.width=w;cv.height=h;ov.width=w;ov.height=h};groesse();
 const G=globusBauen(cv,R),g2=ov.getContext('2d');lad.remove();
 const sp={dauer:R.plan.dauer,el:wrap,R,lauf:false,t:0};let t0=0,raf=0;
 const schleife=()=>{if(G.weg)return;const t=sp.lauf?Math.min(sp.dauer,performance.now()-t0):sp.t;sp.t=t;G.sichern(t,false).catch(()=>{});bildZeichnen(R,G,g2,t,true);o.fortschritt?.(t/sp.dauer);
  if(sp.lauf&&t>=sp.dauer){sp.lauf=false;o.onEnde?.()}raf=requestAnimationFrame(schleife)};
 sp.play=()=>{if(sp.t>=sp.dauer)sp.t=0;t0=performance.now()-sp.t;sp.lauf=true};sp.pause=()=>{sp.lauf=false};sp.seek=ms=>{sp.t=Math.max(0,Math.min(sp.dauer,ms));t0=performance.now()-sp.t};sp.zeit=()=>sp.t;
 sp.zu=()=>{cancelAnimationFrame(raf);window.removeEventListener('resize',groesse);G.weg_();wrap.remove()};
 sp.video=vo=>RG.video(Object.assign({},o,vo,{_R:R}));
 window.addEventListener('resize',groesse);if(o.autoplay!==false)sp.play();schleife();return sp};
// Video: Bild für Bild (WebCodecs + mp4-muxer), sonst Echtzeit mit MediaRecorder
RG.video=async function(o={}){const W=o.breite||1080,H=o.hoehe||1920,FPS=o.fps||30,fort=o.fortschritt||(()=>{});
 const R=o._R||await vorbereiten(o,p=>fort(p*.1));const cv=document.createElement('canvas');cv.width=W;cv.height=H;const G=globusBauen(cv,R);
 const out=document.createElement('canvas');out.width=W;out.height=H;const g=out.getContext('2d',{alpha:false}),ov=document.createElement('canvas');ov.width=W;ov.height=H;const g2=ov.getContext('2d');
 const N=Math.ceil(R.plan.dauer/1000*FPS);const frame=async f=>{const t=f*1000/FPS;await G.sichern(t,true);bildZeichnen(R,G,g2,t,false);g.drawImage(cv,0,0);g.drawImage(ov,0,0)};
 try{
  let cfg=null;if(window.VideoEncoder&&!o.echtzeit){for(const codec of['avc1.640028','avc1.4d0028','avc1.42e028']){const c={codec,width:W,height:H,bitrate:o.bitrate||Math.round(7e6*W*H/(1080*1920)),framerate:FPS,avc:{format:'avc'}};try{if((await VideoEncoder.isConfigSupported(c)).supported){cfg=c;break}}catch(e){}}}
  if(cfg){const M=await skript(R.basis+'lib/mp4-muxer.min.js','Mp4Muxer');const mux=new M.Muxer({target:new M.ArrayBufferTarget(),video:{codec:'avc',width:W,height:H,frameRate:FPS},fastStart:'in-memory'});
   let fehler=null;const enc=new VideoEncoder({output:(ch,meta)=>mux.addVideoChunk(ch,meta),error:e=>fehler=e});enc.configure(cfg);
   for(let f=0;f<N;f++){if(o.signal?.aborted)throw new DOMException('abgebrochen','AbortError');if(fehler)throw fehler;await frame(f);const vf=new VideoFrame(out,{timestamp:Math.round(f*1e6/FPS),duration:Math.round(1e6/FPS)});enc.encode(vf,{keyFrame:f%(FPS*2)==0});vf.close();
    while(enc.encodeQueueSize>6)await new Promise(r=>setTimeout(r,4));fort(.1+.9*f/N)}
   await enc.flush();enc.close();mux.finalize();fort(1);return{blob:new Blob([mux.target.buffer],{type:'video/mp4'}),typ:'video/mp4',endung:'mp4',dauer:R.plan.dauer,bilder:N,weg:'webcodecs'}}
  // Ersatz: Echtzeit-Aufnahme
  const ty=['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp9','video/webm'].find(k=>{try{return MediaRecorder.isTypeSupported(k)}catch(e){return false}});if(!ty)throw Object.assign(new Error('Keine Videoaufnahme möglich'),{code:'kein-video'});
  const st=out.captureStream(FPS),rec=new MediaRecorder(st,{mimeType:ty,videoBitsPerSecond:o.bitrate||9e6}),teile=[];rec.ondataavailable=e=>e.data.size&&teile.push(e.data);
  await G.sichern(0,true);await frame(0);rec.start(250);const s0=performance.now();
  await new Promise(fertig=>{const lauf=async()=>{const t=performance.now()-s0;if(t>=R.plan.dauer||o.signal?.aborted){rec.onstop=fertig;rec.stop();return}await G.sichern(t,false);bildZeichnen(R,G,g2,t,false);g.drawImage(cv,0,0);g.drawImage(ov,0,0);fort(.1+.9*t/R.plan.dauer);requestAnimationFrame(lauf)};lauf()});
  const typ=ty.split(';')[0];return{blob:new Blob(teile,{type:typ}),typ,endung:typ.includes('mp4')?'mp4':'webm',dauer:R.plan.dauer,weg:'mediarecorder'}}
 finally{G.weg_()}};
// Für Tests/Standbilder: ein Bild zu Zeit t als Canvas (1080×1920)
RG.standbild=async function(o,zeiten){const R=o._R||await vorbereiten(o);const cv=document.createElement('canvas');cv.width=o.breite||1080;cv.height=o.hoehe||1920;const G=globusBauen(cv,R);
 const out=document.createElement('canvas');out.width=cv.width;out.height=cv.height;const g=out.getContext('2d'),ov=document.createElement('canvas');ov.width=cv.width;ov.height=cv.height;const g2=ov.getContext('2d');const L=[];
 try{for(const t of zeiten){await G.sichern(t-400,true);await G.sichern(t,true);for(const sl of G.slots)if(sl.bereit)sl.ab=-1e9;bildZeichnen(R,G,g2,t,false);g.drawImage(cv,0,0);g.drawImage(ov,0,0);L.push(out.toDataURL('image/jpeg',.9))}}finally{G.weg_()}return{bilder:L,dauer:R.plan.dauer,plan:R.plan.SC.map(s=>({k:s.k,a:s.a,d:s.d,i:s.i}))}};
RG._intern={aufbereiten,drehbuch,zustand,fensterFuer,invNE,projNE};
window.RecapGlobus=RG;
})();
