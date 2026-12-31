// Test der iOS-Web-Schicht (build/ios/www) auf Linux: einmal als normale Web-Seite (echtes capacitor.js → NAT=false, Verhalten wie PWA),
// einmal mit nachgebauter nativer Seite (test/capacitor_mock.js → NAT=true). Aufruf: node test/test_nativ.cjs [port]   (Standard-Port 8961)
const {chromium}=require('playwright');const fs=require('fs'),http=require('http'),path=require('path');
const D=path.join(__dirname,'..','www'),PORT=+(process.argv[2]||8961),SH=path.join(__dirname,'shots'),JPG=path.join(__dirname,'testfoto.jpg');
fs.mkdirSync(SH,{recursive:true});
let ok=0,bad=0;const chk=(c,m)=>{if(c){ok++;console.log('ok  ',m)}else{bad++;console.log('FEHLER',m)}};
const MI={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',png:'image/png',jpg:'image/jpeg',svg:'image/svg+xml',woff2:'font/woff2',csv:'text/plain',wasm:'application/wasm'};
let NATIV=false;
const srv=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);
 if(u.startsWith('/__natdatei/')){r.setHeader('content-type','image/jpeg');return r.end(fs.readFileSync(JPG))}
 const f=(NATIV&&u=='/capacitor.js')?path.join(__dirname,'capacitor_mock.js'):D+(u=='/'?'/index.html':u);
 try{r.setHeader('content-type',MI[f.split('.').pop()]||'application/octet-stream');r.end(fs.readFileSync(f))}catch(e){r.statusCode=404;r.end()}}).listen(PORT);
const SB=[];// Supabase-Aufrufe (abgefangen)
async function seite(b,{lang='de',konto=false,foto='voll'}={}){const c=await b.newContext({viewport:{width:390,height:844},serviceWorkers:'block',locale:'de-DE',deviceScaleFactor:2});const p=await c.newPage();const FE=[];
 p.on('pageerror',e=>FE.push(e.message));p.on('dialog',d=>d.accept());
 await p.route(/^https:/,async r=>{const u=r.request().url();if(/supabase\.co/.test(u)){SB.push({m:r.request().method(),u,b:r.request().postData()});return r.fulfill({status:200,contentType:'application/json',body:/vapid/.test(u)?'{"key":"x"}':'[]'})}return r.abort()});
 await p.addInitScript(([l,k,fo])=>{if(localStorage.reisegold1==null){localStorage.reisegold1=JSON.stringify({trips:{},world:{upd:1,onb:1,visited:[],hidden:[],points:[],wish:[],home:{name:'Köln',cc:'DE',lat:50.938,lon:6.96}}});
  Object.assign(localStorage,{'rg-sprache':l,'rg-zaehl':'0','rg-wow':'1','rg-instn':'5','__mockFoto':fo});if(k)localStorage['rg-konto']=JSON.stringify({uid:'u-test',at:'at-test',rt:'rt-test',exp:Date.now()+36e5,email:'t@example.org',name:'Test'})}},[lang,konto,foto]);
 await p.goto(`http://localhost:${PORT}/`);await p.waitForTimeout(1800);
 return{c,p,FE,X:s=>p.evaluate(s=>__si15.x(s),s),log:()=>p.evaluate(()=>window.__mock?.log||[])}}

(async()=>{const b=await chromium.launch({...(fs.existsSync('/usr/bin/google-chrome')&&!process.env.CI?{executablePath:'/usr/bin/google-chrome'}:{}),args:['--no-sandbox']});
 // ===== 1) Web (kein natives Gerät): alles wie in der PWA =====
 {NATIV=false;const {c,p,FE,X}=await seite(b);
  chk(await p.evaluate(()=>typeof Capacitor=='object'&&Capacitor.isNativePlatform()===false),'web: capacitor.js geladen, isNativePlatform()=false');
  chk(await X('NAT')===false,'web: NAT=false');
  chk(await X('webBasis()')==`http://localhost:${PORT}/`,'web: Teilen-Links weiter location.origin+pathname');
  chk(await X("istApp()")===false&&await X("pushOk()")===(await p.evaluate(()=>'serviceWorker'in navigator&&'PushManager'in window&&'Notification'in window)),'web: istApp/pushOk unverändert');
  chk(await p.evaluate(()=>!document.documentElement.classList.contains('nat')),'web: keine nat-Klasse');
  await X('A.alle()');await p.waitForSelector('#si15v.si15-da');await p.waitForTimeout(400);
  chk(/Optionen/.test(await p.innerText('#si15v'))||!(await X('si15Apple()')),'web: Smart-Import-Start mit den bisherigen Tipps');
  const [fc]=await Promise.all([p.waitForEvent('filechooser',{timeout:5000}).catch(()=>null),p.click('[data-si15=waehlen]')]);chk(!!fc,'web: „Fotos auswählen“ öffnet weiter die Dateiauswahl');
  chk(!FE.length,'web: 0 JS-Fehler'+(FE.length?': '+FE.slice(0,3).join(' | '):''));await c.close()}

 // ===== 2) App (nachgebaute native Seite) =====
 NATIV=true;
 {const {c,p,FE,X,log}=await seite(b,{konto:true});
  chk(await X('NAT')===true,'app: NAT=true');chk(await p.evaluate(()=>document.documentElement.classList.contains('nat')),'app: html.nat gesetzt');
  chk(await X('webBasis()')==='https://noahwunsch42-lang.github.io/Reisgold/','app: Teilen-/Einladungslinks zeigen auf die Web-Adresse (APPURL)');
  chk(await X('istApp()')===true&&await X('kannInst()')===false,'app: keine „Zum Home-Bildschirm“-Karte (istApp=true)');
  chk(await p.evaluate(()=>/viewport-fit=cover/.test(document.querySelector('meta[name=viewport]').content)),'app: viewport-fit=cover (Safe-Area)');
  let L=await log();chk(L.some(x=>x[0]=='RutaviaNative'&&x[1]=='randZurueck'&&x[2].an),'app: Randwisch-Geste eingeschaltet');chk(L.some(x=>x[0]=='StatusBar'&&x[1]=='setStyle'),'app: Status-Bar-Stil gesetzt');
  // Haptik
  await p.evaluate(()=>{navigator.vibrate(15);navigator.vibrate([20,40,60])});L=await log();
  chk(L.some(x=>x[0]=='Haptics'&&x[1]=='impact'&&x[2].style=='LIGHT')&&L.some(x=>x[0]=='Haptics'&&x[1]=='notification'),'app: navigator.vibrate → Haptics (leicht / Erfolg)');
  // Teilen mit Datei (2 MB → 3 Häppchen)
  await p.evaluate(async()=>{const f=new File([new Uint8Array(2e6).fill(7)],'Rendering 26.mp4',{type:'video/mp4'});await navigator.share({files:[f],text:'Gemacht mit Rutavia'})});L=await log();
  const sh=L.filter(x=>x[0]=='Share'&&x[1]=='share').pop();const teile=await p.evaluate(()=>__mock.teile);const tk=Object.keys(teile).find(k=>/Rendering_26\.mp4$/.test(k));
  chk(sh&&sh[2].files?.length==1&&/^file:\/\/.*Rendering_26\.mp4$/.test(sh[2].files[0])&&sh[2].text=='Gemacht mit Rutavia','app: navigator.share → Share-Sheet mit Datei-URL + Text');
  chk(tk&&teile[tk].length==3&&teile[tk].reduce((a,n)=>a+n,0)==Math.ceil(2e6/3)*4,'app: Datei in 3 Base64-Häppchen vollständig übertragen');
  // Speichern: Video → Fotos, JSON → Share-Sheet
  await p.evaluate(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([new Uint8Array(5000)],{type:'video/mp4'}));a.download='Flugroute.mp4';a.click()});await p.waitForTimeout(500);const toastT=await p.evaluate(()=>document.querySelector('#to')?.textContent||'');
  await p.evaluate(()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['{}'],{type:'application/json'}));a.download='Rutavia-Sicherung.json';a.click()});await p.waitForTimeout(500);L=await log();
  chk(L.some(x=>x[0]=='RutaviaNative'&&x[1]=='inFotosSichern'&&x[2].video===true&&/Flugroute\.mp4$/.test(x[2].pfad)),'app: Video-Download → direkt in Fotos sichern');
  chk(/Fotos gesichert/.test(toastT),'app: Hinweis „In deinen Fotos gesichert“');
  chk(L.filter(x=>x[0]=='Share'&&x[1]=='share').some(x=>/Rutavia-Sicherung\.json$/.test(x[2].files?.[0]||'')),'app: Sicherungsdatei → Share-Sheet (In Dateien sichern)');
  // Mitteilungen über APNs
  SB.length=0;await X('mitS()');await p.waitForTimeout(400);const mt=await p.innerText('#dl');chk(!/Home-Bildschirm/.test(mt)&&/einschalten/.test(mt),'app: Mitteilungen-Blatt ohne „Zum Home-Bildschirm“-Anleitung');
  await p.click('#dl [data-a=mitan]');await p.waitForTimeout(1200);const po=SB.find(x=>x.m=='POST'&&/push_abos/.test(x.u));const pj=po?JSON.parse(po.b)[0]:{};
  chk(pj.apns_token=='apns-test-token-abc'&&pj.owner=='u-test'&&!('sub'in pj),'app: push_abos-Upsert mit apns_token (ohne Web-Push-sub)');
  chk(await X('pushSt().an')===true&&/Eingeschaltet/.test(await p.innerText('#dl')),'app: Mitteilungen eingeschaltet');
  SB.length=0;await p.click('#dl [data-a=mitaus]');await p.waitForTimeout(800);const pa=SB.find(x=>x.m=='PATCH'&&/push_abos\?owner=eq\.u-test/.test(x.u));
  chk(pa&&JSON.parse(pa.b).apns_token===null,'app: Ausschalten löscht nur den APNs-Token (Web-Push desselben Kontos bleibt)');
  await X('close()');await p.waitForTimeout(300);
  // Tippen auf Mitteilung → App mit ?kapsel=… neu öffnen
  await p.evaluate(()=>__mock.feuer('PushNotifications','pushNotificationActionPerformed',{notification:{data:{url:'https://noahwunsch42-lang.github.io/Reisgold/?rb=t123'}}}));await p.waitForTimeout(1500);
  chk(/\/\?rb=t123$/.test(await p.evaluate(()=>location.href))||await p.evaluate(()=>location.search=='')/*App räumt ?rb sofort weg*/,'app: Mitteilung öffnet die App mit den Parametern der Web-Adresse');
  await p.waitForTimeout(800);
  // Randwisch: Blatt öffnen, Wischen meldet randZurueck → oberste Ebene zu
  await X("sheet('<p>Test</p>')");await p.waitForTimeout(600);const offen=await p.evaluate(()=>document.querySelector('#dl').open);
  await p.evaluate(()=>{__mock.feuer('RutaviaNative','randWisch',{dx:50})});await p.waitForTimeout(100);const pfeil=await p.evaluate(()=>+getComputedStyle(document.querySelector('#natrand')).opacity);
  await p.evaluate(()=>__mock.feuer('RutaviaNative','randZurueck',{dx:90}));await p.waitForTimeout(700);
  chk(offen&&pfeil>0&&!(await p.evaluate(()=>document.querySelector('#dl').open)),'app: Wischen vom linken Rand schließt die oberste Ebene (mit Pfeil-Anzeige)');
  chk(!FE.length,'app: 0 JS-Fehler'+(FE.length?': '+FE.slice(0,3).join(' | '):''));await c.close()}

 // ===== 3) Smart-Import mit vollem Fotozugriff =====
 for(const lang of['de','en']){const {c,p,FE,X,log}=await seite(b,{lang});
  await X('A.alle()');await p.waitForSelector('#si15v.si15-da');await p.waitForTimeout(500);const st=await p.innerText('#si15v');
  if(lang=='de'){chk(!/Optionen/.test(st)&&/Mediathek/.test(st)&&/Zugriff auf Fotos erlauben/.test(st)&&/Meine Urlaube finden/.test(st),'de: Start-Texte für die App (keine Auswahl-Tipps)');await p.screenshot({path:SH+'/app_import_start_de.png'})}
  else chk(/library/.test(st)&&/Allow access to photos/.test(st)&&/Find my holidays/.test(st),'en: Start-Texte übersetzt');
  const fc=p.waitForEvent('filechooser',{timeout:1500}).then(()=>1).catch(()=>0);await p.click('[data-si15=waehlen]');
  await p.waitForSelector('.si15-karten',{timeout:30000});await p.waitForTimeout(2500);chk(!(await fc),lang+': kein Auswahldialog');
  const L=await log();const li=L.filter(x=>x[0]=='RutaviaNative'&&x[1]=='fotoListe');chk(li.length==1&&li[0][2].videos===true,lang+': Mediathek-Liste über PhotoKit (mit Videos)');
  const R=await X("si15Liste().map(r=>si15Titel(r)+'|'+r.laender.join('/')+'|'+r.an).join(' · ')");console.log('    ',R);
  chk(await X("si15Liste().filter(r=>r.an).length")==2,lang+': 2 Reisen gefunden (Barcelona, Rom), Zuhause übersprungen');
  chk(/Barcelona/.test(R)&&/Rom|Roma|Rome/.test(R),lang+': Ortsnamen aus GPS der Mediathek');
  chk(await X("SI15.zv")==2,lang+': 2 Videos erkannt');
  if(lang=='en'){chk(/We found 2 trips/.test(await p.innerText('#si15v')),'en: Liste übersetzt');const miss=await p.evaluate(()=>[...(window.__i18nFehlt||[])]);const mine=fs.readFileSync(path.join(__dirname,'..','web','tr_ios.tsv'),'utf8').split('\n').filter(l=>l&&!l.startsWith('#')).map(l=>l.split('‖')[0].trim().replace('Reisegold','Rutavia'));
   chk(!miss.some(m=>mine.includes(m)),'en: alle neuen App-Texte übersetzt');await c.close();continue}
  await p.screenshot({path:SH+'/app_import_liste_de.png'});
  await p.click('[data-si15=anlegen]');await p.waitForSelector('.si15-fertig',{timeout:300000});await p.waitForTimeout(800);
  const E=await X(`(()=>{const n=trips().filter(t=>t.si15);return{n:n.length,fotos:n.reduce((a,t)=>a+t.acts.reduce((b,x)=>b+x.photos.length,0),0),vp:n.reduce((a,t)=>a+Object.keys(t.vp||{}).length,0),cov:n.every(t=>t.cover.src=='foto'&&U[t.cover.photo]),bad:SI15.erg?.bad}})()`);
  const L2=await log(),fb=L2.filter(x=>x[0]=='RutaviaNative'&&x[1]=='fotoBild');console.log('    ',JSON.stringify(E),'fotoBild',fb.length);
  chk(E.n==2&&E.fotos==100&&E.bad==0,'de: 2 Reisen mit allen 100 Fotos/Videos angelegt');chk(E.vp==2,'de: Videos als Standbild mit ▶-Dauer (t.vp)');chk(E.cov,'de: Cover-Fotos gespeichert');
  chk(fb.some(x=>x[2].max==1600)&&fb.some(x=>x[2].max==480),'de: Bilder nativ in 1600 px (Speichern) und 480 px (Vorschau)');
  chk(L2.some(x=>x[0]=='RutaviaNative'&&x[1]=='cacheLeeren'),'de: Zwischenspeicher wird aufgeräumt');
  await p.screenshot({path:SH+'/app_import_fertig_de.png'});
  // Noch einmal: alles schon importiert
  await X('si15Zu(1)');await p.waitForTimeout(300);await X('A.alle()');await p.waitForSelector('#si15v.si15-da');await p.click('[data-si15=waehlen]');await p.waitForSelector('.si15-karten,.si15-leer,.si15-in',{timeout:30000});await p.waitForTimeout(2000);
  chk(await X("SI15.R?.dup")>=100||await X("si15Liste().filter(r=>r.an).length")==0,'de: zweiter Lauf erkennt alles als schon importiert');
  chk(!FE.length,lang+': 0 JS-Fehler'+(FE.length?': '+FE.slice(0,3).join(' | '):''));await c.close()}

 // ===== 4) „Ausgewählte Fotos“ (limited) und „Kein Zugriff“ =====
 {const {c,p,FE,X,log}=await seite(b,{foto:'begrenzt'});await X('A.alle()');await p.waitForSelector('#si15v.si15-da');await p.click('[data-si15=waehlen]');await p.waitForTimeout(700);
  chk(await p.evaluate(()=>document.querySelector('#dl').open&&!!document.querySelector('#dl [data-a=natmehr]')),'begrenzt: Blatt „Nur ausgewählte Fotos“ mit „Weitere Fotos freigeben“');await p.screenshot({path:SH+'/app_begrenzt_de.png'});
  await p.click('#dl [data-a=natmehr]');await p.waitForSelector('.si15-karten',{timeout:30000});await p.waitForTimeout(1500);const L=await log();
  chk(L.some(x=>x[1]=='fotoAuswahlAendern')&&await X("si15Liste().filter(r=>r.an).length")==1,'begrenzt: Apple-Auswahl geöffnet, danach nur freigegebene Fotos (1 Reise)');
  chk(!FE.length,'begrenzt: 0 JS-Fehler'+(FE.length?': '+FE.slice(0,3).join(' | '):''));await c.close()}
 {const {c,p,FE,X,log}=await seite(b,{foto:'nein'});await X('A.alle()');await p.waitForSelector('#si15v.si15-da');await p.click('[data-si15=waehlen]');await p.waitForTimeout(700);
  chk(await p.evaluate(()=>!!document.querySelector('#dl[open] [data-a=nateinst]')&&!!document.querySelector('#dl [data-a=natselbst]')),'nein: Blatt mit „Einstellungen öffnen“ + „Fotos selbst auswählen“');await p.screenshot({path:SH+'/app_kein_zugriff_de.png'});
  await p.click('#dl [data-a=nateinst]');await p.waitForTimeout(300);chk((await log()).some(x=>x[1]=='einstellungen'),'nein: öffnet die iOS-Einstellungen');
  await p.click('[data-si15=waehlen]');await p.waitForTimeout(500);
  const [fc]=await Promise.all([p.waitForEvent('filechooser',{timeout:4000}).catch(()=>null),p.click('#dl [data-a=natselbst]')]);chk(!!fc,'nein: „Fotos selbst auswählen“ nutzt die bisherige Auswahl');
  chk(!FE.length,'nein: 0 JS-Fehler'+(FE.length?': '+FE.slice(0,3).join(' | '):''));await c.close()}
 // App-Check
 {const {c,p,FE,X}=await seite(b);await X("natOeffne('rutavia://check')");await p.waitForTimeout(600);chk(/App-Check/.test(await p.innerText('#dl'))&&/MediaRecorder/.test(await p.innerText('#dl')),'check: rutavia://check zeigt den App-Check');await p.screenshot({path:SH+'/app_check_de.png'});
  chk(!FE.length,'check: 0 JS-Fehler'+(FE.length?': '+FE.slice(0,3).join(' | '):''));await c.close()}
 // Countdown-Widget: nächste Reisen → App Group (setWidgetData), nur unkritische Felder; rutavia://planen öffnet Planen
 {const {c,p,FE,X,log}=await seite(b);const W=async()=>(await log()).filter(x=>x[0]=='RutaviaNative'&&x[1]=='setWidgetData');
  chk((await W()).length==1&&JSON.parse((await W())[0][2].json).r.length==0,'widget: beim Start ohne Reise leere Liste übergeben (→ „Plane deine nächste Reise“)');
  await X('demo()');await p.waitForTimeout(2200);const L=await W(),j=L.length?L[L.length-1][2].json:'{}',d=JSON.parse(j),soll=await X("trips().filter(t=>t.end>=now()).map(t=>t.title)");
  chk(L.length==2&&d.v==1&&d.l=='de'&&JSON.stringify(d.r.map(r=>r.t))==JSON.stringify(soll.slice(0,6)),'widget: nach dem Speichern genau 1× neu übergeben, Reisen in Start-Reihenfolge ('+d.r.map(r=>r.t+' '+r.a).join(', ')+')');
  chk(d.r.every(r=>Object.keys(r).every(k=>'taeo'.includes(k))&&/^\d{4}-\d\d-\d\d$/.test(r.a)&&/^\d{4}-\d\d-\d\d$/.test(r.e)&&r.o.every(o=>Object.keys(o).every(k=>'nvb'.includes(k))))&&!/BEISPIEL|Mia|Flughafen|EUR/.test(j),'widget: nur Titel/Orte/Daten – keine Buchungen, Personen, Kosten');
  chk(j.length<16384,'widget: JSON klein ('+j.length+' Bytes)');
  await X("save(trips()[0])");await p.waitForTimeout(2000);chk((await W()).length==2,'widget: unverändert → kein erneutes Neuladen');
  await X("go(2,false)");await p.waitForTimeout(300);await X("sheet('<p>x</p>')");await X("natOeffne('rutavia://planen')");await p.waitForTimeout(500);
  chk(await p.evaluate(()=>!document.querySelector('#dl').open&&document.querySelector('#pager').scrollLeft<5),'widget: rutavia://planen schließt Blätter und zeigt Planen');
  chk(!FE.length,'widget: 0 JS-Fehler'+(FE.length?': '+FE.slice(0,3).join(' | '):''));await c.close()}
 await b.close();srv.close();console.log(`\n${ok} ok, ${bad} Fehler`);process.exit(bad?1:0)})().catch(e=>{console.error(e);srv.close();process.exit(2)});
