// ---- iOS-App (build/ios/web/nativ.js, Lead 25.12.): nur aktiv in der App-Store-App (Capacitor, NAT=true). Im Browser/PWA passiert hier NICHTS. ----
// Wird von build/ios/web/baue_www.py vor „// ---- Bedienung ----“ in die App-Closure eingefügt. NAT steht als var ganz oben in app.js.
// Inhalt: Plugins, Haptik (navigator.vibrate), Teilen (navigator.share → Share-Sheet), Speichern (a[download] → Fotos/Dateien),
// Mitteilungen über APNs statt Web-Push, Smart-Import mit vollem Fotozugriff (PhotoKit, ohne Auswahldialog), Randwisch-Zurück (s16-Stapel),
// Links nach außen zeigen auf die Web-Adresse (APPURL), App-Check (rutavia://check), Countdown-Widget (nächste Reise → App Group, rutavia://planen).
const NX=NAT?{rn:Capacitor.registerPlugin('RutaviaNative'),push:Capacitor.registerPlugin('PushNotifications'),teil:Capacitor.registerPlugin('Share'),
 hap:Capacitor.registerPlugin('Haptics'),sb:Capacitor.registerPlugin('StatusBar'),app:Capacitor.registerPlugin('App'),tok:null,perm:'default',tokW:[],begrenztOk:0}:null;
// Teilen-/Einladungslinks: in der App gibt es keine Web-Adresse (capacitor://localhost) → immer die öffentliche Adresse
const webBasis=()=>NAT?APPURL:location.origin+location.pathname;
const natNein=e=>/cancel|abgebrochen|canceled/i.test(String(e?.message||e||''));

// ===== Dateien an die native Seite geben (Base64 in Häppchen, 3·256 KB → ganze Base64-Blöcke) =====
const natB64=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]||'');r.onerror=()=>no(r.error);r.readAsDataURL(b)});
async function natDatei(blob,name){const nm=Date.now().toString(36)+'_'+String(name||'datei').replace(/[^\w.\-]+/g,'_').slice(-60),CH=786432;let pfad=null;
 for(let o=0;o==0||o<blob.size;o+=CH){pfad=(await NX.rn.dateiTeil({name:nm,b64:await natB64(blob.slice(o,o+CH)),neu:o==0})).pfad;if(!blob.size)break}
 return pfad}
async function natBild(f,max,q){const r=await NX.rn.fotoBild({id:f.id,max:Math.round(max||1600),q:q||.82});const b=await(await fetch(Capacitor.convertFileSrc(r.pfad))).blob();
 return new File([b],(f.video?'video':'foto')+'.jpg',{type:'image/jpeg',lastModified:f.lastModified||Date.now()})}

if(NAT){
 // ---- Haptik: die App ruft navigator.vibrate?.(…) – auf dem iPhone gibt es das im Browser nicht, in der App wird es zu Taptic-Feedback ----
 try{Object.defineProperty(navigator,'vibrate',{configurable:true,value:p=>{const L=Array.isArray(p)?p:[p],s=L.reduce((a,b,i)=>i%2?a:a+(+b||0),0);
  (L.length>=3?NX.hap.notification({type:'SUCCESS'}):NX.hap.impact({style:s>=60?'HEAVY':s>=25?'MEDIUM':'LIGHT'})).catch(()=>{});return true}})}catch(e){}
 // ---- Teilen: navigator.share({files,text,title,url}) → natives Share-Sheet (dort auch „Video sichern“, AirDrop, Instagram …) ----
 try{Object.defineProperty(navigator,'share',{configurable:true,value:async(d={})=>{const files=[];for(const f of d.files||[])files.push(await natDatei(f,f.name));
  const o={};if(d.title)o.title=d.title;if(d.text)o.text=d.text;if(d.url)o.url=d.url;if(files.length)o.files=files;
  try{await NX.teil.share(o)}catch(e){if(natNein(e))throw new DOMException('Abgebrochen','AbortError');throw e}}});
  Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true})}catch(e){}
 // ---- Speichern: <a download> mit blob:/data: (Videos, Bilder, Sicherung, Tickets) → Video/Bild direkt in Fotos, alles andere übers Share-Sheet („In Dateien sichern“) ----
 const klick=HTMLAnchorElement.prototype.click;
 HTMLAnchorElement.prototype.click=function(){if(/^(blob:|data:)/.test(this.href||'')&&(this.hasAttribute('download')||this.target=='_blank')){natLaden(this.href,this.getAttribute('download')||'');return}return klick.call(this)};
 document.addEventListener('click',e=>{const a=e.target?.closest?.('a[href]');if(a&&/^(blob:|data:)/.test(a.href)&&(a.hasAttribute('download')||a.target=='_blank')){e.preventDefault();e.stopPropagation();natLaden(a.href,a.getAttribute('download')||'')}},true);
 // ---- Mitteilungen: Notification gibt es im WebView nicht → kleiner Ersatz, der die native Erlaubnis spiegelt (mitS liest Notification.permission) ----
 try{Object.defineProperty(window,'Notification',{configurable:true,value:{get permission(){return NX.perm},requestPermission:async()=>{const r=await NX.push.requestPermissions();NX.perm=natPerm(r.receive);return NX.perm}}})}catch(e){}
}
const natPerm=r=>r=='granted'?'granted':r=='denied'?'denied':'default';
async function natLaden(href,name){try{const b=await(await fetch(href)).blob(),t=b.type||'',pfad=await natDatei(b,name||('Rutavia.'+((t.split('/')[1]||'bin').split(';')[0])));
  if(/^(video|image)\//.test(t)&&!/svg/.test(t)){try{await NX.rn.inFotosSichern({pfad,video:t.startsWith('video/')});NX.hap.notification({type:'SUCCESS'}).catch(()=>{});toast(tr('In deinen Fotos gesichert'));return}
   catch(e){if(String(e?.code||e?.message||'').includes('ERLAUBNIS')){toast(tr('Sichern in Fotos ist nicht erlaubt. Du kannst es in den Einstellungen ändern.'));return}}}
  await NX.teil.share({files:[pfad]})}catch(e){if(!natNein(e))toast(tr('Das hat nicht geklappt.'))}}

// ===== Mitteilungen über APNs (statt Web-Push). Gespeichert in push_abos.apns_token (Spalte: build/ios/backend/apns.sql) =====
function natToken(ms=12e3){if(NX.tok)return Promise.resolve(NX.tok);return new Promise(ok=>{const t=setTimeout(()=>ok(null),ms);NX.tokW.push(v=>{clearTimeout(t);ok(v)});NX.push.register().catch(()=>ok(null))})}
async function natPushAn(b){if(b)b.disabled=true;try{await flugDaten();const q=await Notification.requestPermission();if(q!='granted'){mitS();toast('Ohne Erlaubnis geht es leider nicht');return}
  const tok=await natToken();if(!tok)throw 0;const p=pushSt();pushSet({...p,an:true,uid:KO.uid,flug:$('#mi_f')?.checked??p.flug,jt:$('#mi_j')?.checked??p.jt});await natPushSync(1);mitS();toast('Mitteilungen sind an')}
 catch(e){if(b)b.disabled=false;toast('Das hat nicht geklappt. Prüf deine Verbindung.')}}
async function natPushSync(laut){const p=pushSt();if(!p.an||!KO||p.uid!=KO.uid)return;try{const tok=NX.tok||await natToken(6e3);if(!tok)return;const c=flCfg();
  await sbf('/rest/v1/push_abos',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},json:[{owner:KO.uid,apns_token:tok,ab:c.ab,ziele:flZiele().map(z=>({cc:z.cc,iata:z.iata,name:z.name,max:z.max})),flug:FLUG_AN&&p.flug,jt:p.jt}]})}catch(e){if(laut)throw e}}
async function natPushAus(){try{await NX.push.unregister().catch(()=>{});NX.tok=null;if(KO)await sbf('/rest/v1/push_abos?owner=eq.'+KO.uid,{method:'PATCH',json:{apns_token:null}})}catch(e){}
 const p=pushSt();pushSet({...p,an:false});mitS();toast('Mitteilungen sind aus')}
// Tippen auf eine Mitteilung / Link rutavia://…: gleiche Parameter wie die Web-Adresse (?kapsel=, ?rb=, ?flug=1, ?beitrag=, ?freunde=, ?f=, ?kc=) → App neu mit diesen Parametern starten
function natOeffne(u){try{const x=new URL(u),ziel=x.protocol=='rutavia:'?(x.host||x.pathname.replace(/\//g,'')):'';if(ziel=='check'){natCheck();return}
 if(ziel=='planen'){natPlanen();return}const q=x.search;if(!q||q.length<3)return;location.href=location.origin+location.pathname+q}catch(e){}}

// ===== Smart-Import mit vollem Fotozugriff (s15): Liste aller Fotos/Videos mit echtem Ort und Datum direkt aus der Mediathek =====
// Ersetzt NUR in der App die Dateiauswahl. Lesen von EXIF entfällt: Ort/Datum liefert PhotoKit. Bilder werden erst beim Anlegen (1600 px) bzw. für Vorschaubilder (480 px) geholt.
async function natFotosWaehlen(){let st='nein';try{st=(await NX.rn.fotoStatus()).status;if(st=='offen')st=(await NX.rn.fotoErlaubnis()).status}catch(e){}
 if(st=='nein'||st=='gesperrt'){natFotoNein(st);return}
 if(st=='begrenzt'&&!NX.begrenztOk){natFotoBegrenzt();return}
 await natFotosLesen(st)}
function natFotoNein(st){sheet(`<div class="nat-blatt"><h2>Kein Zugriff auf deine Fotos</h2><p>${st=='gesperrt'?'Der Zugriff auf Fotos ist auf diesem iPhone eingeschränkt (z. B. Bildschirmzeit).':`Damit ${APPNAME} deine Urlaube findet, braucht die App Zugriff auf deine Fotos. Du kannst das jederzeit in den Einstellungen ändern.`}</p>
 ${st=='gesperrt'?'':`<button type="button" class="btn g" style="width:100%;margin-top:14px" data-a="nateinst">Einstellungen öffnen</button>`}<button type="button" class="btn s" style="width:100%;margin-top:8px" data-a="natselbst">Fotos selbst auswählen</button></div>`)}
function natFotoBegrenzt(){sheet(`<div class="nat-blatt"><h2>Nur ausgewählte Fotos</h2><p>Du hast ${APPNAME} nur einen Teil deiner Fotos freigegeben. Wir suchen deine Urlaube nur in diesen Fotos.</p>
 <button type="button" class="btn g" style="width:100%;margin-top:14px" data-a="natmehr">Weitere Fotos freigeben</button><button type="button" class="btn s" style="width:100%;margin-top:8px" data-a="natweiter">Mit dieser Auswahl weiter</button></div>`)}
async function natFotosLesen(st){if(!SI15)si15Auf();const s=SI15;s.F=[];s.X=[];s.gelesen=0;s.zg=0;s.zv=0;s.lz={};s.schritt='lesen';s.det=null;s.mz=null;s.nat=st||'voll';si15Mal();if(typeof wach=='function')wach(1);
 try{NX.rn.cacheLeeren().catch(()=>{});const L=[];let ab=0,ges=1;
  while(ab<ges){const r=await NX.rn.fotoListe({ab,max:3000,videos:true});ges=r.gesamt;L.push(...r.liste);ab+=3000;if(SI15!==s||s.stop)return}
  if(!L.length){s.schritt='start';si15Mal();toast(tr('Keine Fotos gefunden'));return}
  if(!SI15K.W){try{SI15K.welt(await(await fetch(new URL(SI15_WELT,location.href))).json())}catch(e){}}
  s.F=L.map(a=>({nat:1,id:a.id,video:!!a.video,name:a.video?'video.mov':'foto.jpg',type:a.video?'video/quicktime':'image/jpeg',size:a.groesse||1,lastModified:a.t||0}));s.X=new Array(L.length);
  for(let i=0;i<L.length;i+=400){if(SI15!==s||s.stop)return;const T=[];for(let k=i;k<Math.min(L.length,i+400);k++){const a=L[k],o={};
    if(a.t!=null){const d=new Date(a.t);o.t=SI15K.wand(d.getFullYear(),d.getMonth()+1,d.getDate(),d.getHours(),d.getMinutes());o.q='foto'}
    if(a.lat!=null){o.lat=a.lat;o.lon=a.lon;o.cc=SI15K.land(a.lat,a.lon)||''}if(a.video){o.video=1;o.dauer=Math.max(1,Math.round(a.dauer||0))}T.push([k,o])}
   si15Teil(T);await new Promise(r=>setTimeout(r,0))}
 }catch(e){if(!SI15)return;si15Fehler(e);return}if(!SI15||s.stop||SI15!==s)return;si15Gruppieren()}
if(NAT){
 const w0=si15Waehlen;si15Waehlen=function(){if(NX.selbst){NX.selbst=0;return w0.apply(this,arguments)}return natFotosWaehlen()};
 const k0=si15Klein,p0=si15Poster,pp=putPhoto;
 si15Klein=function(f,w,q){return f?.nat?natBild(f,w||480,q):k0.apply(this,arguments)};
 si15Poster=function(f,w){return f?.nat?natBild(f,w||1600):p0.apply(this,arguments)};
 putPhoto=async function(f,...a){if(f?.nat)f=await natBild(f,1600,.9);return pp.call(this,f,...a)};
 // Texte des Smart-Imports: in der App gibt es keine Auswahl mit „Optionen › Standort“ mehr
 const ms0=si15MalStart;si15MalStart=function(){let h=ms0.apply(this,arguments);
  h=h.replace(/<p class="si15-tx">[\s\S]*?<\/p>/,`<p class="si15-tx">${si15t('Wir schauen deine Fotos und Videos durch, finden, wo und wann du verreist warst, und legen jede Reise mit Cover an. Alles bleibt auf deinem iPhone.')}</p>`)
   .replace(/<ol class="si15-schritte">[\s\S]*?<\/ol>/,`<ol class="si15-schritte"><li><b>1</b><span>${si15t('Zugriff auf Fotos erlauben')}</span></li><li><b>2</b><span>${si15t('Wir finden deine Reisen')}</span></li><li><b>3</b><span>${si15t('Abhaken, fertig')}</span></li></ol>`)
   .replace(/(data-si15="waehlen">(?:<svg[\s\S]*?<\/svg>)?)[^<]*(<\/button>)/,(m,a,b)=>a+si15t('Meine Urlaube finden')+b)
   .replace(/<div class="si15-tipp">[\s\S]*?<\/ol><\/div>/,`<div class="si15-tipp"><p class="si15-lbl">${si15t('Gut zu wissen')}</p><ol><li>${si15t('Ort und Datum kommen direkt aus deiner Mediathek. Du musst nichts auswählen.')}</li><li>${si15t('Screenshots lassen wir weg. Fotos ohne Ort bekommen den Ort des nächsten Fotos.')}</li><li>${si15t('Liegen Fotos nur in iCloud, lädt das iPhone sie beim Anlegen kurz herunter.')}</li></ol></div>`);return h};
 const ml0=si15MalListe;si15MalListe=function(){let h=ml0.apply(this,arguments);
  return h.replace(/(<div class="si15-warn"><b>[\s\S]*?<\/b><p>)[\s\S]*?(<\/p>)/,(m,a,b)=>a+si15t('Diese Fotos haben keinen gespeicherten Ort (z. B. Standort in der Kamera aus). Wir haben nach Datum sortiert. Wähle unten bei jeder Reise das Land.')+b)};
 addEventListener('si15fertig',()=>NX.rn.cacheLeeren().catch(()=>{}));
}

// ===== Countdown-Widget (WidgetKit, Target RutaviaWidget): nächste/laufende Reisen in die App Group =====
// Nur Titel, Orte mit Tagen und Start/Ende – keine Buchungen, Tickets, Dokumente oder Personen. Das Widget rechnet Countdown/Reisetag selbst.
function natWidgetDaten(){const h=now(),R=trips().filter(t=>t.start&&t.end&&t.end>=h).slice(0,6);
 return{v:1,l:typeof LANG!='undefined'?LANG:'de',r:R.map(t=>({t:String(t.title||'').slice(0,40),a:t.start,e:t.end,
  o:(t.places||[]).filter(p=>!p.x&&p.name).slice(0,30).map(p=>({n:String(p.name).slice(0,40),v:p.from||t.start,b:p.to||p.from||t.end}))}))}}
let natWT=0,natWJ='';
function natWidget(sofort){if(!NAT)return;clearTimeout(natWT);natWT=setTimeout(()=>{try{const j=JSON.stringify(natWidgetDaten());if(j==natWJ)return;natWJ=j;
  NX.rn.setWidgetData({json:j}).catch(()=>{natWJ=''})}catch(e){}},sofort?0:1500)}
// Tippen aufs Widget (rutavia://planen): Blatt schließen, Planen zeigen (dort steht die nächste bzw. laufende Reise oben)
function natPlanen(){try{close()}catch(e){}try{go(0,false)}catch(e){}try{if(typeof pzMal=='function')pzMal()}catch(e){}}
if(NAT){const sv0=save;save=function(){const r=sv0.apply(this,arguments);natWidget();return r};
 document.addEventListener('visibilitychange',()=>natWidget(1))}

// ===== Randwisch-Zurück (vom linken Rand wischen) → oberste Ebene des s16-Stapels schließen =====
function natRand(dx){let r=$('#natrand');if(!r){r=document.createElement('div');r.id='natrand';r.className='nat-rand eb-nicht';r.setAttribute('aria-hidden','true');r.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';document.body.append(r)}
 const da=typeof EB!='undefined'&&EB&&EB.L.some(x=>!x.tot),v=da?Math.min(1,dx/70):0;r.style.opacity=String(v);r.style.transform=`translate(${Math.min(dx,90)*.45-30}px,-50%) scale(${.7+v*.3})`}

// ===== App-Check (rutavia://check in Safari eingeben): zeigt, was das Gerät kann – für TestFlight ohne Mac =====
async function natCheck(){const mr=typeof MediaRecorder!='undefined',T=['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp9','video/webm'].filter(t=>mr&&MediaRecorder.isTypeSupported?.(t));
 let foto='?',push='?';try{foto=(await NX.rn.fotoStatus()).status}catch(e){}try{push=(await NX.push.checkPermissions()).receive}catch(e){}
 const cs=!!document.createElement('canvas').captureStream,ve=typeof VideoEncoder!='undefined',idb=typeof indexedDB!='undefined';let pers='?';try{pers=String(await navigator.storage?.persisted?.())}catch(e){}
 const z=[['MediaRecorder',mr?'ja':'nein'],['Video-Formate',T.join(', ')||'keine'],['Canvas-Stream',cs?'ja':'nein'],['VideoEncoder',ve?'ja':'nein'],['Fotos',foto],['Mitteilungen',push],['APNs-Token',NX.tok?'da':'fehlt'],['IndexedDB',idb?'ja':'nein'],['Speicher dauerhaft',pers],['Sprache',typeof LANG!='undefined'?LANG:'?']];
 sheet(`<div class="nat-blatt"><h2>App-Check</h2><table class="nat-check">${z.map(([a,b])=>`<tr><td>${esc(a)}</td><td><b>${esc(b)}</b></td></tr>`).join('')}</table><button type="button" class="btn s" style="width:100%;margin-top:12px" data-a="close">Schließen</button></div>`)}

// ===== Start in der App =====
function natStart(){if(!NAT)return;document.documentElement.classList.add('nat');
 Object.assign(A,{nateinst:()=>{close();NX.rn.einstellungen().catch(()=>{})},natselbst:()=>{close();NX.selbst=1;si15Waehlen()},
  natmehr:async()=>{close();try{await NX.rn.fotoAuswahlAendern()}catch(e){}NX.begrenztOk=1;natFotosLesen('begrenzt')},natweiter:()=>{close();NX.begrenztOk=1;natFotosLesen('begrenzt')}});
 NX.sb.setStyle({style:'DARK'}).catch(()=>{});
 NX.push.checkPermissions().then(r=>{NX.perm=natPerm(r.receive);if(NX.perm=='granted'&&pushSt().an)NX.push.register().catch(()=>{})}).catch(()=>{});
 NX.push.addListener('registration',t=>{const neu=t.value!=NX.tok;NX.tok=t.value;for(const f of NX.tokW.splice(0))f(t.value);if(neu)natPushSync()});
 NX.push.addListener('registrationError',()=>{for(const f of NX.tokW.splice(0))f(null)});
 NX.push.addListener('pushNotificationActionPerformed',a=>{const u=a?.notification?.data?.url;if(u)natOeffne(u)});
 NX.app.addListener('appUrlOpen',e=>{if(e?.url)natOeffne(e.url)});
 NX.app.getLaunchUrl?.().then(r=>{if(r?.url&&/^rutavia:/.test(r.url))natOeffne(r.url)}).catch(()=>{});
 NX.rn.randZurueck({an:true}).catch(()=>{});
 NX.rn.addListener('randWisch',e=>natRand(+e?.dx||0));
 NX.rn.addListener('randZurueck',()=>{natRand(0);try{if(typeof EB!='undefined'&&EB&&EB.L.some(x=>!x.tot))ebZurueck()}catch(e){}});
 NX.rn.cacheLeeren().catch(()=>{});
 natWidget(1);
 if(navigator.webdriver)window.__nat={x:s=>eval(s)}}
setTimeout(natStart,0);
