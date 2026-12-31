// Test-Ersatz für capacitor.js: spielt die native iOS-Seite nach (Plugins RutaviaNative, PushNotifications, Share, Haptics, StatusBar, App).
// Nur für test_nativ.cjs. Alle Aufrufe landen in window.__mock.log, Zustand über window.__mock steuerbar.
(()=>{const M=window.__mock={log:[],teile:{},fotoStatus:localStorage.__mockFoto||'voll',push:'prompt',L:{}};
 const lg=(p,m,a)=>{M.log.push([p,m,JSON.parse(JSON.stringify(a??null))]);};
 const on=(p)=>(ev,fn)=>{(M.L[p+':'+ev]||=[]).push(fn);return Promise.resolve({remove(){}})};
 M.feuer=(p,ev,d)=>{for(const f of M.L[p+':'+ev]||[])f(d)};
 // Mediathek: Zuhause (Köln, Beispiel), Barcelona 2.–9.8.2025 (mit Videos), Rom 10.–14.4.2026 (5 ohne Ort)
 const bib=[];let n=0;const add=(t,lat,lon,video)=>{const o={id:'A'+(n++)+'/L0/001',t,video:!!video,w:4032,h:3024,groesse:4032*3024+n};if(lat!=null){o.lat=lat;o.lon=lon}if(video)o.dauer=12.4;bib.push(o)};
 for(let i=0;i<40;i++)add(Date.UTC(2025,0,5)+i*9*864e5+36e6,50.9375+i*1e-3,6.9603,0);
 for(let i=0;i<60;i++)add(Date.UTC(2025,7,2,8)+i*2.8*36e5,41.3874+(i%7)*2e-3,2.1686+(i%5)*2e-3,i%30==7);
 for(let i=0;i<40;i++){const oh=i%8==3;add(Date.UTC(2026,3,10,7)+i*2.6*36e5,oh?null:41.9028+(i%6)*1e-3,oh?null:12.4964,0)}
 bib.sort((a,b)=>a.t-b.t);M.bib=bib;
 const P={
  RutaviaNative:{fotoStatus:async()=>({status:M.fotoStatus}),fotoErlaubnis:async()=>{if(M.fotoStatus=='offen')M.fotoStatus='voll';return{status:M.fotoStatus}},
   fotoAuswahlAendern:async()=>({anzahl:3}),
   fotoListe:async o=>{if(!['voll','begrenzt'].includes(M.fotoStatus))throw Object.assign(new Error('keine Erlaubnis'),{code:'ERLAUBNIS'});const L=M.fotoStatus=='begrenzt'?bib.slice(40,100):bib;return{gesamt:L.length,ab:o.ab||0,liste:L.slice(o.ab||0,(o.ab||0)+(o.max||3000))}},
   fotoBild:async o=>({pfad:'file:///tmp/rutavia/'+encodeURIComponent(o.id)+'.jpg',w:1600,h:1200}),
   cacheLeeren:async()=>({}),
   dateiTeil:async o=>{const k=o.name;if(o.neu)M.teile[k]=[];(M.teile[k]||=[]).push(o.b64.length);return{pfad:'file:///tmp/rutavia/'+k}},
   inFotosSichern:async o=>({ok:true}),einstellungen:async()=>({ok:true}),randZurueck:async o=>({an:o.an}),
   setWidgetData:async o=>{const neu=M.widget!==o.json;M.widget=o.json;return{neu}}},
  PushNotifications:{checkPermissions:async()=>({receive:M.push}),requestPermissions:async()=>{M.push='granted';return{receive:'granted'}},
   register:async()=>{setTimeout(()=>M.feuer('PushNotifications','registration',{value:'apns-test-token-abc'}),30)},unregister:async()=>({})},
  Share:{share:async o=>({activityType:'com.apple.UIKit.activity.SaveToCameraRoll'})},
  Haptics:{impact:async()=>({}),notification:async()=>({}),selectionChanged:async()=>({})},
  StatusBar:{setStyle:async()=>({})},
  App:{getLaunchUrl:async()=>({})}};
 const reg=name=>new Proxy({},{get(_,m){if(m==='addListener')return on(name);if(m==='then')return undefined;return async a=>{lg(name,m,a);const f=P[name]?.[m];return f?f(a||{}):{}}}});
 window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>'ios',registerPlugin:reg,convertFileSrc:p=>p.replace('file:///tmp/rutavia/','/__natdatei/'),Plugins:{}};
})();
