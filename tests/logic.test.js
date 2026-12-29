const L = require(require('path').join(__dirname,'..','logic.js'));
const assert = require('assert'); let n=0; const t=(name,fn)=>{fn(); n++; console.log('ok -',name);};
const PR=[['admin','Amministratore'],['presidente','Presidente'],['direttore','Direttore'],['vice_direttore','Vice direttore'],['head_road_captain','Head Road Captain'],['road_captain','Road Captain'],['officer','Officer'],['socio','Socio'],['c_seg_ab12','Segreteria'],['c_tes_cd34','Tesoriere']].map(([key,name])=>({key,name}));
t('ruoli predefiniti', ()=>{
  const c={'Presidente':'presidente','Direttore':'direttore','Vice Direttore':'vice_direttore','vice-direttore':'vice_direttore','Vicedirettore':'vice_direttore','Head Road Captain':'head_road_captain','HEAD RC':'head_road_captain','Road Captain':'road_captain','Road Capitain':'road_captain','RC':'road_captain','Road Captain (RC)':'road_captain','Officer':'officer','Socio':'socio','':'socio','   ':'socio','Vice Director':'vice_direttore','Amministratore':'admin','member':'socio'};
  for (const k in c) assert.strictEqual(L.resolveRole(k), c[k], k);
  assert.strictEqual(L.resolveRole(undefined),'socio'); assert.strictEqual(L.resolveRole(null),'socio');
  for (const k of ['boh','vice presidente','presidente onorario','socio fondatore']) assert.strictEqual(L.resolveRole(k), null, k);
});
t('ruoli con profili personalizzati', ()=>{
  assert.strictEqual(L.resolveRole('Segreteria',PR),'c_seg_ab12'); assert.strictEqual(L.resolveRole('  tesoriere ',PR),'c_tes_cd34'); assert.strictEqual(L.resolveRole('c seg ab12',PR),'c_seg_ab12');
  assert.strictEqual(L.resolveRole('presidente',PR),'presidente'); assert.strictEqual(L.resolveRole('RC',PR),'road_captain'); assert.strictEqual(L.resolveRole('',PR),'socio');
  assert.strictEqual(L.resolveRole('Capo cassa',PR),null);
  const limited=PR.filter(p=>['socio','c_seg_ab12'].includes(p.key));
  assert.strictEqual(L.resolveRole('Presidente',limited),null,'non assegnabile'); assert.strictEqual(L.resolveRole('RC',limited),null); assert.strictEqual(L.resolveRole('socio',limited),'socio');
});
t('permessi: dipendenze', ()=>{
  assert.deepStrictEqual(L.closePerms(['members_edit']),['members_view','phones_view','personal_view','members_edit']);
  assert.deepStrictEqual(L.closePerms([]),[]); assert.deepStrictEqual(L.closePerms(['runs_edit']),['route_view','runs_edit']);
  assert.deepStrictEqual(L.closePerms(L.PERMS),L.PERMS);
  assert.deepStrictEqual(L.setPerm(['members_view'],'members_edit',true),['members_view','phones_view','personal_view','members_edit']);
  const off=L.setPerm(L.PERMS,'members_view',false); ['members_view','phones_view','personal_view','members_edit','signups_manage','formation_edit','profiles_manage'].forEach(k=>assert(!off.includes(k),k));
  assert.deepStrictEqual(off,['route_view','formation_draft_view','runs_edit','photos_moderate','settings_edit']);
  assert.deepStrictEqual(L.setPerm(['members_view','phones_view'],'phones_view',false),['members_view']);
  assert.deepStrictEqual(L.setPerm(['route_view','runs_edit'],'route_view',false),[]);
  for (let i=0;i<50;i++){ let p=[]; for(let j=0;j<20;j++){ const k=L.PERMS[Math.floor(Math.random()*L.PERMS.length)]; p=L.setPerm(p,k,Math.random()<.6); assert.deepStrictEqual(L.closePerms(p),p); } }
});
t('import Google Maps', ()=>{
  const F=require('./fixtures/gmaps-links.json');
  const g1=L.parseGmaps(F.iphone_1.long); assert.strictEqual(g1.points.length,5); assert.strictEqual(g1.fromMyLocation,false); assert.deepStrictEqual(g1.avoid,[]);
  assert.deepStrictEqual(g1.points[0],Object.assign({},L.HD_STORE)); assert.strictEqual(g1.points[1].name,'IP'); assert.strictEqual(g1.points[1].addr,'IP, 58011 Capalbio GR'); assert.strictEqual(g1.points[1].lat,42.414902); assert.strictEqual(g1.points[1].lng,11.406913);
  assert.deepStrictEqual([g1.points[3].lat,g1.points[3].lng,g1.points[3].name],[43.6835978,10.9129227,'']); assert.strictEqual(g1.points[4].lat,43.834718);
  const g2=L.parseGmaps(F.iphone_2.long); assert.deepStrictEqual(g2.points.map(p=>p.name),['Viale Europa','MyChef • Riviera Nord','Ristorante Bagni di Sole']); assert(g2.points.every(p=>L.hasCoords(p)));
  // geocode: valori negativi e voce corta
  assert.deepStrictEqual(L.gmapsGeocode('FQ6PmgIdm4SmAA=='),{lat:43.683598,lng:10.912923}); assert.strictEqual(L.gmapsGeocode('xx'),null); assert.strictEqual(L.gmapsGeocode(''),null);
  const neg=Buffer.from([0x15,...new Uint8Array(new Int32Array([-33868820]).buffer),0x1d,...new Uint8Array(new Int32Array([-151209290]).buffer)]).toString('base64');
  assert.deepStrictEqual(L.gmapsGeocode(neg),{lat:-33.86882,lng:-151.20929});
  // geocode con numero di voci diverso dai punti: niente coordinate sbagliate
  const bad=L.parseGmaps('https://maps.google.com/maps?saddr=Roma&daddr=Napoli+to:Bari&geocode=FeWCfQIdV-u9AA%3D%3D'); assert.strictEqual(bad.points.length,3); assert(!bad.points.some(p=>L.hasCoords(p)));
  // formato /maps/dir con data, opzioni evita e coordinate a coppie
  const d=L.parseGmaps("https://www.google.com/maps/dir/Fungo+dell%27EUR,+Roma/41.9,12.5/Frascati/@41.8,12.6,11z/data=!4m14!4m13!1m5!1m1!1s0x1:0x2!2m2!1d12.462984!2d41.824428!1m0!1m5!1m1!1s0x3:0x4!2m2!1d12.68!2d41.81!2m3!1b1!2b1!3e0");
  assert.strictEqual(d.points[0].name,"Fungo dell'EUR"); assert.strictEqual(d.points[0].kind,'area'); assert.deepStrictEqual([d.points[1].lat,d.points[1].lng],[41.9,12.5]); assert.deepStrictEqual([d.points[2].name,d.points[2].lat],['Frascati',41.81]); assert.deepStrictEqual(d.avoid,['highways','tolls']);
  // api=1 e "La mia posizione"
  const a=L.parseGmaps('https://www.google.com/maps/dir/?api=1&origin=Roma&destination=Lucca&waypoints=Siena%7CPisa&avoid=tolls,bogus'); assert.deepStrictEqual(a.points.map(p=>p.name),['Roma','Siena','Pisa','Lucca']); assert.deepStrictEqual(a.avoid,['tolls']);
  const me=L.parseGmaps('https://maps.google.com/maps?saddr=La+mia+posizione&daddr=Siena+to:Lucca&dirflg=dh'); assert.strictEqual(me.fromMyLocation,true); assert.deepStrictEqual(me.points.map(p=>p.name),['Siena','Lucca']); assert.deepStrictEqual(me.avoid,['highways']);
  const rm=L.gmapsToRun(me); assert.strictEqual(rm.meeting,null); assert.deepStrictEqual(rm.stops.map(p=>p.name),['Siena']); assert.strictEqual(rm.dest.name,'Lucca');
  // non percorsi o domini estranei
  ['https://evil.com/maps?saddr=a&daddr=b','https://www.google.com/maps/place/Roma','https://www.google.com/search?q=x','nonunurl','https://www.google.com.evil.com/maps/dir/A/B'].forEach(u=>assert.strictEqual(L.parseGmaps(u),null,u));
  // ritrovo, tappe, arrivo e limite tappe
  const r1=L.gmapsToRun(g1); assert.strictEqual(r1.meeting.name,'H-D Store Roma'); assert.strictEqual(r1.stops.length,3); assert.strictEqual(r1.dest.name,'Viale Europa'); assert.strictEqual(r1.dropped,0);
  const r2=L.gmapsToRun(g1,2); assert.strictEqual(r2.stops.length,2); assert.strictEqual(r2.dropped,1);
  assert.deepStrictEqual(L.gmapsToRun({points:[{name:'X'}]}),{meeting:null,stops:[],dest:{name:'X'},dropped:0}); assert.strictEqual(L.gmapsToRun(null),null);
  // ricerca del link nel testo condiviso
  assert.strictEqual(L.gmapsFind('Indicazioni per Lucca: '+F.iphone_1.short+'.'),F.iphone_1.short); assert.strictEqual(L.gmapsFind('vedi (https://www.google.com/maps/dir/A/B)'),'https://www.google.com/maps/dir/A/B'); assert.strictEqual(L.gmapsFind('https://evil.com/maps'),null); assert.strictEqual(L.gmapsFind(null),null);
  assert(L.gmapsIsShort(F.iphone_2.short)); assert(!L.gmapsIsShort(F.iphone_2.long));
});
t('navigazione', ()=>{
  const run={meeting_point:'Piazzale Ostiense, Roma',stops:[{name:'Caffè',addr:'Via A 1, Grottaferrata'},{name:'Solo nome',addr:''},{name:'x',addr:'  via a 1 grottaferrata '},{name:'Pranzo',addr:'41.9,12.5'}],destination:'Frascati'};
  const p=L.navPoints(run); assert.deepStrictEqual(p,['Piazzale Ostiense, Roma','Via A 1, Grottaferrata','41.9,12.5','Frascati']);
  assert.deepStrictEqual(L.navPoints({}),[]); assert.deepStrictEqual(L.navPoints({destination:'Roma',stops:[{addr:'roma'}]}),['roma']);
  const g=L.googleNav(p); assert.strictEqual(g.length,1);
  const u=new URL(g[0]); assert.strictEqual(u.searchParams.get('origin'),p[0]); assert.strictEqual(u.searchParams.get('destination'),'Frascati'); assert.strictEqual(u.searchParams.get('waypoints'),'Via A 1, Grottaferrata|41.9,12.5'); assert.strictEqual(u.searchParams.get('travelmode'),'driving');
  assert.strictEqual(new URL(L.googleNav(['Roma'])[0]).searchParams.get('destination'),'Roma'); assert(!L.googleNav(['Roma'])[0].includes('origin'));
  assert.deepStrictEqual(L.googleNav([]),[]); assert.deepStrictEqual(L.googleNav(null),[]); assert.strictEqual(L.appleNav,undefined);
  const two=L.googleNav(['A','B']); assert.strictEqual(two.length,1); assert(!two[0].includes('waypoints'));
  // 11 punti = origine + 9 tappe + arrivo: una sola tratta; 12 punti: due tratte
  const P=n=>Array.from({length:n},(_,i)=>'P'+i), sp=x=>new URL(x).searchParams;
  assert.strictEqual(L.googleNav(P(11)).length,1); assert.strictEqual(sp(L.googleNav(P(11))[0]).get('waypoints').split('|').length,9);
  const l12=L.googleNav(P(12)); assert.strictEqual(l12.length,2); assert.strictEqual(sp(l12[0]).get('destination'),'P10'); assert.strictEqual(sp(l12[1]).get('origin'),'P10'); assert.strictEqual(sp(l12[1]).get('destination'),'P11'); assert(!l12[1].includes('waypoints'));
  // 25 punti: nessuna tappa persa, ogni tratta riparte dall'arrivo della precedente
  const l25=L.googleNav(P(25)), seen=[]; l25.forEach((x,i)=>{ const q=sp(x), pts=[q.get('origin')].concat(q.get('waypoints')?q.get('waypoints').split('|'):[],[q.get('destination')]); assert(pts.length<=11); if(i) assert.strictEqual(pts[0],seen[seen.length-1]); seen.push(...(i?pts.slice(1):pts)); });
  assert.deepStrictEqual(seen,P(25)); assert.strictEqual(l25.length,3);
  const tricky=L.googleNav(['A&B=1','C|D','E#F'])[0]; assert.strictEqual(sp(tricky).get('origin'),'A&B=1'); assert.strictEqual(sp(tricky).get('waypoints'),'C|D');
  assert.strictEqual(L.navTool('none'),'none'); ['apple','both','google',undefined,null,''].forEach(v=>assert.strictEqual(L.navTool(v),'google'));
  assert.strictEqual(L.placeQuery({lat:41.7799579,lng:12.4466032,name:'H-D'},'x'),'41.779958,12.446603'); assert.strictEqual(L.placeQuery({name:'Bar',addr:'Via A 1'},'x'),'Bar, Via A 1'); assert.strictEqual(L.placeQuery(null,' Ostia '),'Ostia'); assert.strictEqual(L.placeQuery(null,''),''); assert.strictEqual(L.placeQuery({lat:'',lng:''},'Roma'),'Roma');
  const em=new URL(L.mapEmbedUrl(L.HD_STORE,'','en')); assert.strictEqual(em.origin,'https://maps.google.com'); assert.strictEqual(em.searchParams.get('output'),'embed'); assert.strictEqual(em.searchParams.get('q'),'41.779958,12.446603'); assert.strictEqual(em.searchParams.get('hl'),'en');
  assert.strictEqual(new URL(L.mapEmbedUrl(null,'A&B #1')).searchParams.get('q'),'A&B #1'); assert.strictEqual(L.mapEmbedUrl(null,''),null);
  assert.strictEqual(L.HD_STORE.addr,'Via Pontina 583, 00128 Roma'); assert.strictEqual(L.HD_STORE.kind,'hd'); assert(Math.abs(L.HD_STORE.lat-41.78)<0.01&&Math.abs(L.HD_STORE.lng-12.447)<0.01);
});
t('date', ()=>{
  assert.strictEqual(L.parseDate(45000),'2023-03-15');
  assert.strictEqual(L.parseDate('15/03/2023'),'2023-03-15');
  assert.strictEqual(L.parseDate('5-3-23'),'2023-03-05');
  assert.strictEqual(L.parseDate('2023-03-15T10:00'),'2023-03-15');
  assert.strictEqual(L.parseDate('31/02/2023'),''); assert.strictEqual(L.parseDate('abc'),''); assert.strictEqual(L.parseDate(''),''); assert.strictEqual(L.parseDate(null),'');
  assert.strictEqual(L.parseDate('01/01/85'),'1985-01-01'); assert.strictEqual(L.parseDate(new Date(2020,4,1)),'2020-05-01'); assert.strictEqual(L.parseDate(-5),'');
});
t('intestazioni', ()=>{
  const m=L.mapHeaders(['Cognome','Nome','Cellulare','E-mail','N. Tessera','Moto','Ruolo','Iscritto dal','Data di nascita','Note','Altro']);
  assert.deepStrictEqual(m,{first_name:1,last_name:0,phone:2,email:3,tessera:4,bike:5,title:6,joined_on:7,birth_date:8,notes:9});
  const e=L.mapHeaders(['First name','Surname','Mobile','Email']); assert.deepStrictEqual(e,{first_name:0,last_name:1,phone:2,email:3});
  const f=L.mapHeaders(['Prénom','Nom','Courriel']); assert.deepStrictEqual(f,{});
});
t('import righe', ()=>{
  const r=L.rowsFromMatrix([[],['Nome','Cognome','Telefono','Email','Ruolo','Data iscrizione','Tessera'],
    ['Mario','Rossi',3331234567,'mario@x.it','Road Captain',44000,'A1'],
    ['Anna','Bianchi','','','', '', ''],
    ['','Verdi'],
    ['Luca','Neri','','nonmail'],
    ['Gigi','Data','','','','31/31/2020'],
    ['mario','rossi','','','','','A1'],
    ['', '', '', '']]);
  assert.strictEqual(r.total,6); assert.strictEqual(r.rows.length,2);
  assert.strictEqual(r.rows[0].phone,'3331234567'); assert.strictEqual(r.rows[0].title,'road_captain'); assert.strictEqual(r.rows[0].joined_on,'2020-06-18');
  assert.deepStrictEqual(r.invalid.map(x=>x.reason),['nome_mancante','email_non_valida','data_non_valida','doppione']);
  assert.strictEqual(r.invalid[0].row,5);
});
t('import senza colonne', ()=>{ assert.deepStrictEqual(L.rowsFromMatrix([['Telefono']]).missing,['first_name','last_name']); assert.deepStrictEqual(L.rowsFromMatrix([]).missing,['first_name','last_name']); assert.deepStrictEqual(L.rowsFromMatrix([[''],['']]).missing,['first_name','last_name']); });
t('tessera HOG e liberatoria', ()=>{
  assert.strictEqual(L.parseYear(2026),'2026'); assert.strictEqual(L.parseYear('2025'),'2025'); assert.strictEqual(L.parseYear('15/03/2026'),'2026'); assert.strictEqual(L.parseYear('si'),''); assert.strictEqual(L.parseYear(''),'');
  let d=L.memberDocs({hog_until:'2026-12-01',release_year:2026},'2026-12-10T07:30:00Z',true); assert.deepStrictEqual(d,{hog:'expired',release:'ok'});
  d=L.memberDocs({hog_until:'2027-01-31'},'2026-12-10',true); assert.deepStrictEqual(d,{hog:'ok',release:'missing'});
  d=L.memberDocs({},'2026-12-10',false); assert.deepStrictEqual(d,{hog:'',release:''});
  d=L.memberDocs({hog_until:'2026-12-10'},'2026-12-10',false); assert.strictEqual(d.hog,'ok');
  const o=L.rowsFromMatrix([['Nome','Cognome','Scadenza HOG','Liberatoria'],['Anna','Rossi','31/01/2027',2026],['Bea','Neri','boh','']],[]);
  assert.strictEqual(o.rows.length,1); assert.strictEqual(o.rows[0].hog_until,'2027-01-31'); assert.strictEqual(o.rows[0].release_year,'2026'); assert.strictEqual(o.invalid[0].reason,'data_non_valida');
  assert.strictEqual(L.resolveRole('Segretaria'),'segretario');
});
t('stato Prospect/Effettivo', ()=>{
  assert.strictEqual(L.parseStatus('Prospect'),'prospect'); assert.strictEqual(L.parseStatus(' EFFETTIVO '),'effettivo'); assert.strictEqual(L.parseStatus('Full member'),'effettivo');
  assert.strictEqual(L.parseStatus(''),''); assert.strictEqual(L.parseStatus(null),''); assert.strictEqual(L.parseStatus('boh'),null);
  const D={only_full:true}, R={only_full:false};
  assert.strictEqual(L.statusErr(R,'prospect','','','2026-12-17'),''); assert.strictEqual(L.statusErr(D,'prospect','','','2026-12-17'),'solo_effettivi');
  assert.strictEqual(L.statusErr(D,'effettivo','','','2026-12-17'),''); assert.strictEqual(L.statusErr(D,'effettivo','2026-12-18','','2026-12-17'),'data_effettivo_futura');
  assert.strictEqual(L.statusErr(R,'effettivo','2026-12-17','','2026-12-17'),''); assert.strictEqual(L.statusErr(R,'effettivo','2020-01-01','2021-01-01','2026-12-17'),'data_effettivo_prima');
  assert.strictEqual(L.statusErr(R,'x','','','2026-12-17'),'dati_non_validi'); assert.strictEqual(L.statusErr(null,'prospect','','','2026-12-17'),'');
  const o=L.rowsFromMatrix([['Nome','Cognome','Stato','Effettivo dal'],['Anna','Rossi','Prospect',''],['Bea','Neri','','01/03/2025'],['Cia','Bi','boh',''],['Dan','Vi','prospect','01/03/2025'],['Eva','Lu','',''],['Fra','Zu','Effettivo','31/02/2025']],[]);
  assert.deepStrictEqual(o.rows.map(r=>[r.status,r.effective_on]),[['prospect',''],['effettivo','2025-03-01'],['','']]);
  assert.deepStrictEqual(o.invalid.map(x=>x.reason),['stato_sconosciuto','stato_data','data_non_valida']);
  assert.strictEqual(L.presetChanged({builtin:true,perms:['b','a'],in_direttivo:false,only_full:true,preset:{perms:['a','b'],in_direttivo:false,only_full:true}}),false);
  assert.strictEqual(L.presetChanged({builtin:true,perms:['a'],preset:{perms:['a','b']}}),true);
  assert.strictEqual(L.presetChanged({builtin:true,perms:['a'],only_full:true,preset:{perms:['a']}}),true);
  assert.strictEqual(L.presetChanged({builtin:false,perms:['a'],preset:null}),false);
});
t('conteggi', ()=>{ const c=L.counts([{status:'si',passengers:1,checked_in:true},{status:'si',passengers:0},{status:'forse'},{status:'no'}]); assert.deepStrictEqual(c,{si:2,no:1,riders:2,pass:1,total:3,checked:1}); assert.strictEqual(L.counts().total,0); });
t('formazione', ()=>{
  const P=(id,title,j)=>({id,title,joined_on:j});
  let f=L.autoFormation([P('rc','road_captain','2015-01-01'),P('hrc','head_road_captain'),P('o1','officer'),P('o2','officer'),P('s1','socio','2020-01-01'),P('s2','socio','2024-01-01'),P('s3','socio','2018-01-01'),P('s4','socio','2022-01-01'),P('s5','socio','2010-01-01'),P('s6','socio','2023-06-01')]);
  assert.strictEqual(f[0].member_id,'hrc'); assert.strictEqual(f[0].kind,'road_captain');
  assert.strictEqual(f[f.length-1].kind,'scopa'); assert.strictEqual(f[f.length-1].member_id,'o2');
  const ids=f.map(x=>x.member_id).filter(Boolean); assert.strictEqual(new Set(ids).size,ids.length); assert.strictEqual(ids.length,10);
  assert.strictEqual(f.filter(x=>x.kind==='safety').length,2);
  assert.deepStrictEqual(f.filter(x=>x.kind==='socio').map(x=>x.member_id),['s2','s6','s4','s1','s3','s5']);
  f=L.autoFormation([]); assert.deepStrictEqual(f,[{kind:'road_captain',member_id:null},{kind:'scopa',member_id:null}]);
  f=L.autoFormation([P('a','socio')]); assert.deepStrictEqual(f.map(x=>x.kind),['road_captain','socio','scopa']);
  f=L.autoFormation([P('o','officer')]); assert.strictEqual(f[0].member_id,null); assert.strictEqual(f[f.length-1].member_id,'o');
  f=L.autoFormation([P('h','head_road_captain'),P('r','road_captain'),P('r2','road_captain'),P('x','socio')]); assert.strictEqual(f[f.length-1].member_id,'r2');
  f=L.autoFormation([P('h','head_road_captain'),P('r','road_captain'),P('o','officer')]); assert.strictEqual(f[f.length-1].member_id,'o');
  /* Safety Officer iscritti: sempre posti Safety, distribuiti nel gruppo; gli officer tornano soci se i safety bastano */
  f=L.autoFormation([P('r','road_captain'),P('sf1','safety'),P('sf2','safety'),P('sf3','safety'),P('o','officer'),P('o2','officer'),P('a','socio'),P('b','socio'),P('c','socio'),P('d','socio')]);
  assert.deepStrictEqual(f.filter(x=>x.kind==='safety').map(x=>x.member_id),['sf1','sf2','sf3']); assert.strictEqual(f[f.length-1].member_id,'o2'); assert.ok(f.some(x=>x.kind==='socio'&&x.member_id==='o'));
  assert.ok(f[1].kind!=='safety'&&f[f.length-2].kind!=='safety'); assert.strictEqual(new Set(f.filter(x=>x.member_id).map(x=>x.member_id)).size,10);
  f=L.autoFormation([P('r','road_captain'),P('sf','safety'),P('o1','officer'),P('o2','officer'),P('o3','officer'),P('a','socio')]);
  assert.deepStrictEqual(f.filter(x=>x.kind==='safety').map(x=>x.member_id),['sf','o1']); assert.strictEqual(f[f.length-1].member_id,'o3');
  f=L.autoFormation([P('sf','safety')]); assert.deepStrictEqual(f.map(x=>x.kind),['road_captain','safety','scopa']);
  f=L.autoFormation([P('r','road_captain'),P('x','socio')]); assert.strictEqual(f[0].member_id,'r'); assert.strictEqual(f[f.length-1].member_id,null);
});

t('distanze e 500 km', ()=>{
  const roma={lat:41.9028,lng:12.4964}, mi={lat:45.4642,lng:9.19}, d=L.haversine(roma,mi);
  assert.ok(d>470&&d<485,'Roma-Milano '+d); assert.strictEqual(L.haversine(roma,roma),0);
  assert.strictEqual(L.kmWarn(500),true); assert.strictEqual(L.kmWarn(499),false); assert.strictEqual(L.kmWarn(null),false); assert.strictEqual(L.kmWarn(undefined),false);
  const run={days:1,meeting:{name:'Fungo',lat:41.824428,lng:12.462984},dest:{name:'Milano',lat:45.4642,lng:9.19}};
  const km=L.dayKm(run); assert.ok(km>=595&&km<=610,'km '+km); assert.ok(L.kmWarn(km));
  assert.strictEqual(L.dayKm({meeting:{lat:1,lng:1},dest:{addr:'x'}}),null); assert.strictEqual(L.dayKm({meeting:{lat:1,lng:1}}),null); assert.strictEqual(L.dayKm({}),null);
  /* km totali del Run: somma dei tratti di tutti i giorni; su strada dove noti; null se un giorno non si calcola */
  const A={name:'A',lat:41.9,lng:12.5}, B={name:'B',lat:42.0,lng:12.5}, C={name:'C',lat:42.1,lng:12.5};
  const one={days:1,meeting:A,dest:C,stops:[B]}; assert.strictEqual(L.runKm(one), L.dayKm(one)); assert.strictEqual(L.runKm(one,{1:30}),30);
  assert.strictEqual(L.runKm({days:1,meeting:A,dest:C,stops:[]}), L.runKm(one), 'tappa in linea retta: stessa somma');
  const two={days:2,meeting:A,dest:A,stops:[B,{...C,day:1,end:true}]}; const k1=L.dayKm(two,1), k2=L.dayKm(two,2);
  assert.ok(k1>0&&k2>0); assert.strictEqual(L.runKm(two), k1+k2); assert.strictEqual(L.runKm(two,{2:50}), k1+50);
  assert.strictEqual(L.runKm({days:2,meeting:A,dest:C,stops:[]}),null,'manca il pernottamento del giorno 1');
  assert.strictEqual(L.runKm({days:1,meeting:A,dest:{addr:'Frascati'}}),null); assert.strictEqual(L.runKm({days:1,meeting:A}),null); assert.strictEqual(L.runKm({}),null);
  assert.strictEqual(L.hasCoords({lat:'41.8',lng:'12.4'}),true); assert.strictEqual(L.hasCoords({lat:null,lng:1}),false); assert.strictEqual(L.hasCoords({lat:'',lng:''}),false);
});
t('giorni e punti di navigazione', ()=>{
  const run={days:3,meeting:{name:'A',addr:'Via A',lat:41,lng:12},dest:{name:'Z',addr:'Via Z',lat:43,lng:11},
    stops:[{day:1,addr:'S1',lat:41.5,lng:12},{day:1,end:true,name:'Hotel1',addr:'H1',lat:42,lng:12},{day:2,addr:'S2'},{day:2,end:true,name:'Hotel2',addr:'H2',lat:42.5,lng:11.5}]};
  assert.strictEqual(L.runDays(run),3); assert.strictEqual(L.runDays({}),1); assert.strictEqual(L.runDays({days:99}),1);
  assert.deepStrictEqual(L.navPoints(run,1),['41.000000,12.000000','41.500000,12.000000','42.000000,12.000000']);
  assert.deepStrictEqual(L.navPoints(run,2),['42.000000,12.000000','S2','42.500000,11.500000']);
  assert.deepStrictEqual(L.navPoints(run,3),['42.500000,11.500000','43.000000,11.000000']);
  assert.strictEqual(L.dayKm(run,2),null); assert.ok(L.dayKm(run,3)>0);
  /* giorno singolo: tutte le tappe, gli arrivi "end" ignorati; vecchi Run solo testo */
  assert.deepStrictEqual(L.navPoints({meeting_point:'Roma',destination:'Frascati',stops:[{addr:'Grottaferrata'},{name:'solo nome'}]}),['Roma','Grottaferrata','Frascati']);
  assert.deepStrictEqual(L.navPoints({}),[]); assert.deepStrictEqual(L.navPoints({days:2,meeting_point:'Roma'},2),['Roma']);
  assert.ok(L.googleNav(L.navPoints(run,1))[0].includes('waypoints=41.500000%2C12.000000'));
});
t('ricerca luoghi OSM', ()=>{
  const n=L.parseNominatim([{lat:'41.9',lon:'12.5',name:'Colosseo',display_name:'Colosseo, Roma, Lazio',address:{road:'Piazza del Colosseo',house_number:'1',city:'Roma'}},{lat:'x',lon:'1'}]); assert.strictEqual(n.length,1); assert.strictEqual(n[0].addr,'Piazza del Colosseo 1, Roma');
  assert.deepStrictEqual(L.parseNominatim(null),[]); assert.strictEqual(L.parseReverse({error:'x'},41.1234567,12.1).lat,41.123457); assert.strictEqual(L.parseReverse({display_name:'A, B, C, D'},1,2).addr,'A, B, C');
  /* Photon: GeoJSON -> {name, addr, lat, lng}; indirizzo da street+housenumber, città; dedup per coordinate; scartati i punti senza coordinate */
  const ph=L.parsePhoton({features:[
    {geometry:{coordinates:[12.4924,41.8902]},properties:{name:'Colosseo',street:'Piazza del Colosseo',housenumber:'1',city:'Roma',state:'Lazio',country:'Italia'}},
    {geometry:{coordinates:[12.4924,41.8902]},properties:{name:'Colosseo'}},
    {geometry:{coordinates:[12.68,41.8084]},properties:{name:'Bar Centrale',city:'Frascati'}},
    {geometry:{coordinates:[null,41.9]},properties:{name:'senza coord'}},
    {geometry:{coordinates:[12.5,41.9]},properties:{}}]});
  assert.strictEqual(ph.length,2); assert.strictEqual(ph[0].name,'Colosseo'); assert.strictEqual(ph[0].addr,'Piazza del Colosseo 1, Roma'); assert.strictEqual(ph[0].lat,41.8902); assert.strictEqual(ph[1].addr,'Frascati');
  const pc=L.parsePhoton({features:[{geometry:{coordinates:[12.5,41.9]},properties:{name:'',state:'Lazio',country:'Italia'}}]}); assert.strictEqual(pc[0].addr,'Lazio, Italia');
  assert.deepStrictEqual(L.parsePhoton(null),[]); assert.deepStrictEqual(L.parsePhoton({}),[]);
  /* ricerca per tipo e zona: etichetta OSM e confini conservati; riquadro limitato; solo il tipo giusto, in zona, senza doppioni, dal più vicino */
  const pt=L.parsePhoton({features:[{geometry:{coordinates:[12.08,41.95]},properties:{name:'Ladispoli',osm_key:'place',osm_value:'town',extent:[12.04,41.98,12.12,41.93]}}]});
  assert.strictEqual(pt[0].tag,'place:town'); assert.deepStrictEqual(pt[0].ext,[12.04,41.93,12.12,41.98]);
  const nt=L.parseNominatim([{lat:'41.95',lon:'12.08',name:'Da Mario',category:'amenity',type:'restaurant',boundingbox:['41.94','41.96','12.07','12.09'],address:{city:'Ladispoli'}}]);
  assert.strictEqual(nt[0].tag,'amenity:restaurant'); assert.deepStrictEqual(nt[0].ext,[12.07,41.94,12.09,41.96]);
  assert.ok(L.isCategory('ristorante') && !L.isCategory('altro') && !L.isCategory(undefined)); assert.ok(L.kindMatch('bar','amenity:cafe') && !L.kindMatch('bar','amenity:restaurant') && !L.kindMatch('altro','amenity:cafe') && !L.kindMatch('bar',undefined));
  L.PLACE_KINDS.filter(k=>k!=='altro').forEach(k=>{ assert.ok(L.KIND_TAGS[k].length && L.KIND_WORDS[k].length===2, 'tipo '+k); });
  const c={lat:41.95,lng:12.08}, sb=L.searchBox(c,[12.07,41.94,12.09,41.96]);
  assert.ok(sb[0]<=12.02 && sb[2]>=12.14 && sb[1]<=41.89 && sb[3]>=42.01, 'zona piccola allargata ad almeno ~6 km '+sb);
  const big=L.searchBox(c,[10,40,14,44]); assert.ok(Math.abs(big[0]-(12.08-0.35))<1e-6 && Math.abs(big[3]-(41.95+0.35))<1e-6, 'zona enorme limitata '+big);
  const nob=L.searchBox(c); assert.deepStrictEqual(nob,[12,41.87,12.16,42.03]);
  assert.ok(L.inBox({lat:41.95,lng:12.08},sb) && !L.inBox({lat:45,lng:9},sb) && !L.inBox({addr:'x'},sb));
  const r=L.nearRank([[
    {name:'Lontano',lat:41.99,lng:12.12,tag:'amenity:restaurant',addr:'Via A'},
    {name:'Vicino',lat:41.951,lng:12.081,tag:'amenity:restaurant',addr:'Via B'},
    {name:'Bar sbagliato',lat:41.95,lng:12.08,tag:'amenity:cafe'},
    {name:'Fuori zona',lat:45.46,lng:9.19,tag:'amenity:restaurant'},
    {name:'Senza tipo',lat:41.95,lng:12.08}],[
    {name:'vicino',lat:41.9512,lng:12.0812,tag:'amenity:restaurant'},
    {name:'Stesso punto',lat:41.99001,lng:12.12001,tag:'amenity:restaurant'}]],'ristorante',c,sb);
  assert.deepStrictEqual(r.map(x=>x.name),['Vicino','Lontano'],'filtro tipo/zona, doppioni e ordine: '+JSON.stringify(r)); assert.ok(r[0].km<r[1].km && r[0].km>=0 && r[0].addr==='Via B');
  const hd=L.nearRank([[{name:'Moto Rossi',lat:41.951,lng:12.081,tag:'shop:motorcycle'},{name:'Harley-Davidson Roma',lat:41.97,lng:12.1,tag:'shop:motorcycle'}]],'hd',c,sb);
  assert.strictEqual(hd[0].name,'Harley-Davidson Roma','i concessionari Harley prima');
  assert.deepStrictEqual(L.nearRank(null,'bar',c,sb),[]); assert.deepStrictEqual(L.nearRank([[{name:'x',lat:41.95,lng:12.08,tag:'amenity:cafe'}]],'altro',c,sb),[]);
  const many=[]; for(let i=0;i<30;i++) many.push({name:'R'+i,lat:41.95+i*0.001,lng:12.08,tag:'amenity:restaurant'}); assert.strictEqual(L.nearRank([many],'ristorante',c,sb).length,15,'massimo 15 risultati');
  assert.strictEqual(L.parseOsrm({code:'Ok',routes:[{distance:123456}]}),123); assert.strictEqual(L.parseOsrm({code:'NoRoute'}),null); assert.strictEqual(L.parseOsrm(null),null);
  assert.ok(L.osrmUrl([{lat:1,lng:2},{lat:3,lng:4}]).includes('2.000000,1.000000;4.000000,3.000000')); assert.strictEqual(L.osrmUrl([{lat:1,lng:2},{addr:'x'}]),null);
  assert.ok(L.FUNGO.lat>41.8&&L.HD_STORE.kind==='hd');
});

t('meteo: categorie e rischi per moto', ()=>{
  assert.strictEqual(L.wxKind(0),'clear'); assert.strictEqual(L.wxKind(3),'cloud'); assert.strictEqual(L.wxKind(45),'fog'); assert.strictEqual(L.wxKind(61),'rain'); assert.strictEqual(L.wxKind(95),'thunder'); assert.strictEqual(L.wxKind(75),'snow'); assert.strictEqual(L.wxKind(66),'freezing'); assert.strictEqual(L.wxKind(null),'unknown'); assert.strictEqual(L.wxKind(),'unknown');
  const base={temp:18,pop:0,precip:0,code:1,wind:10,gust:20,vis:20000};
  assert.deepStrictEqual(L.wxFlags(base),{level:0,flags:[]}); assert.deepStrictEqual(L.wxFlags(null),{level:0,flags:[]});
  assert.deepStrictEqual(L.wxFlags({...base,pop:60}),{level:1,flags:['rain']});
  assert.deepStrictEqual(L.wxFlags({...base,precip:0.3}),{level:1,flags:['rain']});
  assert.strictEqual(L.wxFlags({...base,precip:5,code:65}).level,2); assert.ok(L.wxFlags({...base,precip:5}).flags.includes('heavy'));
  assert.ok(L.wxFlags({...base,code:96}).flags.includes('thunder')); assert.strictEqual(L.wxFlags({...base,code:96}).level,2);
  assert.deepStrictEqual(L.wxFlags({...base,temp:2,precip:0.2}).flags.filter(x=>x!=='rain'),['ice']); assert.strictEqual(L.wxFlags({...base,temp:2,precip:0.2}).level,2);
  assert.deepStrictEqual(L.wxFlags({...base,temp:4}),{level:1,flags:['cold']}); assert.deepStrictEqual(L.wxFlags({...base,temp:34}),{level:1,flags:['heat']}); assert.strictEqual(L.wxFlags({...base,temp:39}).level,2);
  assert.strictEqual(L.wxFlags({...base,gust:46}).level,1); assert.strictEqual(L.wxFlags({...base,gust:60}).level,2); assert.strictEqual(L.wxFlags({...base,wind:31}).level,1);
  assert.strictEqual(L.wxFlags({...base,vis:400}).level,2); assert.strictEqual(L.wxFlags({...base,vis:1500}).level,1);
  assert.strictEqual(L.wxFlags({temp:null,pop:null,precip:null,code:null,wind:null,gust:null,vis:null}).level,0);
});
t('meteo: ore, arrivi e sintesi lungo il percorso', ()=>{
  const start=Date.UTC(2026,10,15,8,0); /* 09:00 ora di Roma */
  assert.strictEqual(L.romeKey(start),'2026-11-15T09:00'); assert.strictEqual(L.romeKey(Date.UTC(2026,6,15,8,20)),'2026-07-15T10:00'); assert.strictEqual(L.romeKey(Date.UTC(2026,6,15,8,40)),'2026-07-15T11:00');
  const times=[]; for(let h=0;h<24;h++) times.push('2026-11-15T'+String(h).padStart(2,'0')+':00');
  const mk=(f)=>({time:times,temperature_2m:times.map((_,h)=>f.t?f.t(h):15),apparent_temperature:times.map(()=>14),precipitation_probability:times.map((_,h)=>f.pop?f.pop(h):0),precipitation:times.map((_,h)=>f.pr?f.pr(h):0),weather_code:times.map(()=>1),wind_speed_10m:times.map(()=>10),wind_gusts_10m:times.map(()=>20),visibility:times.map(()=>20000)});
  const daily={time:['2026-11-15'],sunrise:['2026-11-15T06:55'],sunset:['2026-11-15T16:50']};
  const W={fetched_at:new Date(Date.now()-2*3600000).toISOString(),points:[
    {role:'meeting',label:'Fungo',day:1,lat:41.824,lng:12.463,hourly:mk({}),daily},
    {role:'stop',label:'Sosta',day:1,lat:42.2,lng:12.5,hourly:mk({pop:h=>h>=10?80:0,pr:h=>h>=10?1:0}),daily},
    {role:'dest',label:'Viterbo',day:1,lat:42.42,lng:12.1,hourly:mk({}),daily}]};
  const run={run_date:new Date(start).toISOString(),days:1,km:120};
  { const J={code:'Ok',routes:[{legs:[{duration:3000},{duration:1800}]}]}; assert.deepStrictEqual(L.parseOsrmLegs(J),[50,30]); assert.strictEqual(L.parseOsrmLegs({code:'Ok',routes:[{legs:[{}]}]}),null); assert.strictEqual(L.parseOsrmLegs(null),null);
    const pl=[{},{},{}]; assert.ok(L.applyTimes(pl,[50,30],1)); assert.deepStrictEqual(pl.map(x=>x.tm),[0,50,100]); assert.strictEqual(L.applyTimes([{},{}],[1,2],1),false);
    const p2=[{},{}]; L.applyTimes(p2,[40],2); assert.strictEqual(p2[0].tm,undefined); assert.strictEqual(p2[1].tm,40); }
  const e=L.wxEtas(run,W); assert.strictEqual(e[0].eta,start); assert.ok(e[1].eta>start+30*60000&&e[1].eta<start+90*60000); assert.ok(e[2].eta>e[1].eta+L.WX_DWELL*60000);
  const S=L.wxSummary(run,W,Date.now()); assert.strictEqual(S.pts.length,3); assert.strictEqual(S.pts[0].level,0); assert.strictEqual(S.level,1); assert.strictEqual(S.firstRain.label,'Sosta'); assert.strictEqual(S.stale,false); assert.ok(S.covered); assert.strictEqual(S.alerts.length,0);
  const W2=JSON.parse(JSON.stringify(W)); W2.fetched_at=new Date(Date.now()-5*3600000).toISOString(); W2.points[2].hourly=mk({t:()=>1,pr:()=>0.2}); const S2=L.wxSummary(run,W2,Date.now()); assert.strictEqual(S2.stale,true); assert.strictEqual(S2.level,2); assert.strictEqual(S2.alerts[0].label,'Viterbo'); assert.ok(S2.alerts[0].flags.includes('ice'));
  /* dati che non coprono l'orario: nessun rischio inventato */
  const S3=L.wxSummary({...run,run_date:new Date(Date.UTC(2026,11,20,8)).toISOString()},W,Date.now()); assert.strictEqual(S3.covered,false); assert.strictEqual(S3.level,0);
  assert.strictEqual(L.wxSummary(run,null),null); assert.strictEqual(L.wxSummary(run,{points:[]}),null);
  /* buio all'arrivo: Run di 9h → arrivo dopo il tramonto */
  const late={...run,run_date:new Date(Date.UTC(2026,10,15,14,30)).toISOString(),km:200}; const W3=JSON.parse(JSON.stringify(W)); W3.points.forEach((p,i)=>p.hourly=mk({})); const S4=L.wxSummary(late,W3,Date.now()); assert.ok(S4.dark&&S4.dark.role==='dest');
  /* socio: solo ritrovo e destinazione, senza coordinate */
  const Wm={fetched_at:W.fetched_at,points:[{role:'meeting',label:'Fungo',day:1,hourly:mk({}),daily},{role:'dest',label:'Viterbo',day:1,hourly:mk({}),daily}]}; const E=L.wxEtas(run,Wm); assert.strictEqual(E[0].eta,start); assert.strictEqual(E[1].eta,start+120/65*3600000);
  const w=L.wxWindow(run,start-86400000); assert.ok(w.before&&!w.during); assert.ok(L.wxWindow(run,start+3600000).during); assert.ok(L.wxWindow(run,start+20*3600000).after);
});
t('quote per Run', ()=>{
  const r={id:'r',fee:'12.50'}, free={id:'f'}, bad={id:'x',fee:'abc'}, neg={id:'n',fee:-4};
  assert.strictEqual(L.runFee(r),12.5); assert.strictEqual(L.runFee(free),0); assert.strictEqual(L.runFee(bad),0); assert.strictEqual(L.runFee(neg),0); assert.strictEqual(L.runFee(null),0);
  const s0={run_id:'r',member_id:'a',status:'si',passengers:0}, s2={run_id:'r',member_id:'b',status:'si',passengers:2};
  assert.strictEqual(L.dueOf(r,s0),12.5); assert.strictEqual(L.dueOf(r,s2),37.5); assert.strictEqual(L.dueOf(free,s2),0);
  assert.strictEqual(L.causale('Quota {run} - {cognome} {nome} {rata}',{run:'Bolsena',cognome:'Rossi',nome:'Mario',rata:'rata 1/2'}),'Quota Bolsena - Rossi Mario rata 1/2');
  assert.strictEqual(L.causale('Quota {run} {rata}',{run:'X'}),'Quota X'); assert.strictEqual(L.causale('',{}),''); assert.strictEqual(L.causale(null,null),''); assert.strictEqual(L.causale('{zz} {run}',{run:'A'}),'{zz} A');
});
t('sistemazioni, extra e rate', ()=>{
  const r={id:'r',fee:'10',rooms:[{id:'s',name:'Singola',price:120},{id:'d',name:'Doppia',price:90}],extras:[{id:'c',name:'Cena',price:25},{id:'m',name:'Maglia',price:15.5}],installments:[{due_on:'2026-12-01',pct:30},{due_on:'2027-01-10',pct:70}]};
  const A={run_id:'r',member_id:'a',status:'si',passengers:0,room:'s'}, B={run_id:'r',member_id:'b',status:'si',passengers:1,room:'d',extras:{c:2,m:1}}, C={run_id:'r',member_id:'c',status:'si',passengers:0}, X={run_id:'r',member_id:'x',status:'si',passengers:0,room:'gone',extras:{zz:3,c:0,m:-2}};
  assert.strictEqual(L.dueOf(r,A),120); assert.strictEqual(L.dueOf(r,B),90*2+50+15.5); assert.strictEqual(L.dueOf(r,C),10); assert.strictEqual(L.dueOf(r,X),10);
  assert.strictEqual(L.hasFee({rooms:[{id:'a',name:'x',price:5}]}),true); assert.strictEqual(L.hasFee({extras:[{id:'a',name:'x',price:5}]}),true); assert.strictEqual(L.hasFee({rooms:[{id:'a',name:'x',price:0}]}),false); assert.strictEqual(L.hasFee({}),false);
  assert.deepStrictEqual(L.plan(r,100).map(x=>x.amount),[30,70]); assert.deepStrictEqual(L.plan(r,0),[{due_on:null,amount:0,cum:0}]); assert.deepStrictEqual(L.plan({},50).map(x=>x.amount),[50]);
  assert.deepStrictEqual(L.plan({installments:[{due_on:'2026-12-01',pct:33.33},{due_on:'2027-01-01',pct:33.33},{due_on:'2027-02-01',pct:33.34}]},100).map(x=>x.amount),[33.33,33.33,33.34]);
  let sc=L.schedule(r,A); assert.strictEqual(sc.due,120); assert.deepStrictEqual(sc.rows.map(x=>[x.due_on,x.amount]),[['2026-12-01',36],['2027-01-10',84]]);
  sc=L.schedule({...r,installments:[]},B); assert.deepStrictEqual(sc.rows.map(x=>x.amount),[sc.due]); assert.strictEqual(sc.rows[0].due_on,null); assert.strictEqual(L.schedule({id:'z'},{}).due,0);
  assert.strictEqual(L.extrasOf(r,{extras:{c:1.9}}),25);
});
t('scena meteo e consigli moto', ()=>{
  const base={temp:18,feels:18,pop:0,precip:0,code:1,wind:5,gust:10,vis:20000,uv:null};
  assert.strictEqual(L.wxScene({...base},false).sky,'clear'); assert.strictEqual(L.wxScene({...base},true).sky,'night');
  assert.strictEqual(L.wxScene({...base,temp:31},false).sun,2); assert.strictEqual(L.wxScene({...base,uv:9},false).sun,3); assert.strictEqual(L.wxScene({...base,temp:31},false).sky,'sun'); assert.strictEqual(L.wxScene({...base,temp:31},true).sun,0);
  let sc=L.wxScene({...base,code:63,precip:2.5,wind:25},false); assert.strictEqual(sc.sky,'rain'); assert.strictEqual(sc.rain,2); assert.strictEqual(sc.wind,1); assert.strictEqual(sc.sun,0);
  assert.strictEqual(L.wxScene({...base,code:63,precip:6},false).rain,3); assert.strictEqual(L.wxScene({...base,code:95,precip:0},false).sky,'storm'); assert.ok(L.wxScene({...base,code:95},false).rain>=2);
  assert.strictEqual(L.wxScene({...base,wind:40,gust:62},false).sky,'wind'); assert.strictEqual(L.wxScene({...base,wind:40,gust:62},false).wind,3); assert.strictEqual(L.wxScene({...base,code:73},false).sky,'snow'); assert.strictEqual(L.wxScene({...base,code:45,vis:300},false).sky,'fog');
  assert.strictEqual(L.wxScene(null,false).sky,'cloud'); assert.strictEqual(L.wxScene({...base,code:null},false).sky,'clear');
  const mk=(h,over)=>{const rec={...base,...over}; const f=L.wxFlags(rec); return {ms:Date.UTC(2026,10,10,h),rec,level:f.level,flags:f.flags};};
  let rd=L.wxRide([mk(8,{}),mk(9,{}),mk(10,{}),mk(11,{code:63,precip:1,pop:80}),mk(12,{}),mk(13,{})]);
  assert.strictEqual(rd.level,1); assert.deepStrictEqual(rd.best,{from:Date.UTC(2026,10,10,8),to:Date.UTC(2026,10,10,10)}); assert.ok(rd.tips.includes('rain')); assert.strictEqual(rd.dress,3);
  rd=L.wxRide([mk(8,{code:95,precip:3}),mk(9,{temp:3,feels:0,code:1})]); assert.strictEqual(rd.level,2); assert.strictEqual(rd.best,null); assert.strictEqual(rd.tips[0],'thunder'); assert.strictEqual(rd.dress,3);
  rd=L.wxRide([mk(8,{temp:35,feels:36})]); assert.strictEqual(rd.level,1); assert.ok(rd.tips.includes('heat')&&rd.tips.includes('sun')); assert.strictEqual(rd.dress,5);
  const ptn={daily:{time:['2026-11-10'],sunrise:['2026-11-10T06:45'],sunset:['2026-11-10T16:55']}}; rd=L.wxRide([mk(14,{}),mk(15,{}),mk(16,{}),mk(17,{}),mk(18,{})],ptn); assert.ok(rd.best&&rd.best.to<=Date.UTC(2026,10,10,15),'la finestra non include la notte'); 
  rd=L.wxRide([]); assert.strictEqual(rd.level,0); assert.strictEqual(rd.best,null); assert.strictEqual(rd.dress,null); assert.deepStrictEqual(rd.tips,[]);
  /* sole e notte da alba/tramonto */
  const pt={daily:{time:['2026-11-10'],sunrise:['2026-11-10T06:45'],sunset:['2026-11-10T16:55']}}; assert.strictEqual(L.wxIsNight(pt,Date.UTC(2026,10,10,12)),false); assert.strictEqual(L.wxIsNight(pt,Date.UTC(2026,10,10,20)),true); assert.strictEqual(L.wxIsNight({},Date.UTC(2026,10,10,20)),false);
});
t('dashboard e report', ()=>{
  const R=L.report, y=new Date().getFullYear(), d=(m,dd)=>new Date(Date.UTC(y,m,dd,8)).toISOString();
  const runs=[{id:'a',title:'Uno',run_date:d(0,10),km:100,status:'concluso',max_participants:10,days:1},{id:'b',title:'Due',run_date:d(1,10),km:50,status:'concluso',days:1},{id:'c',title:'Annullato',run_date:d(2,10),km:999,status:'annullato'},{id:'z',title:'Prossimo',run_date:new Date(Math.min(Date.now()+5*86400000,Date.UTC(y,11,31,22,59))).toISOString(),km:80,status:'programmato'},{id:'old',title:'Vecchio',run_date:new Date(Date.UTC(y-1,5,1)).toISOString(),km:10,status:'concluso'}];
  const members=[{id:'m1',first_name:'Ada',last_name:'Blu',title:'socio',active:true,phone:'1'},{id:'m2',first_name:'Bo',last_name:'Rossi',title:'officer',active:true},{id:'m3',first_name:'Cy',last_name:'Neri',title:'socio',active:false}];
  const signups=[{run_id:'a',member_id:'m1',status:'si',passengers:1,checked_in:true},{run_id:'a',member_id:'m2',status:'si',passengers:0,checked_in:false},{run_id:'a',member_id:'m3',status:'forse'},{run_id:'b',member_id:'m1',status:'si',passengers:0,checked_in:true}];
  const ctx={runs,signups,members,titleName:k=>k.toUpperCase()};
  const D=R.dashboard(ctx,Date.now()); assert.strictEqual(D.runs,2); assert.strictEqual(D.km,150); assert.strictEqual(D.members,2); assert.strictEqual(D.avg,2); assert.strictEqual(D.next.id,'z'); assert.strictEqual(D.cancelled,1); assert.strictEqual(D.top[0].id,'m1'); assert.ok(D.series.length>=3&&D.series.every(s=>typeof s.value==='number'));
  assert.strictEqual(R.dashboard({runs:[],signups:[],members:[]},Date.now()).runs,0);
  const rr=R.rows(ctx,{ds:'run',filters:{year:String(y)},sort:{key:'date',dir:'asc'}}); assert.deepStrictEqual(rr.map(r=>r.title),['Uno','Due','Annullato','Prossimo']); assert.strictEqual(rr[0].total,3); assert.strictEqual(rr[0].fill,30); assert.strictEqual(rr[0].checked,1); assert.strictEqual(rr[0].fee,null);
  assert.strictEqual(R.rows(ctx,{ds:'run',filters:{status:'annullato'}}).length,1); assert.strictEqual(R.rows(ctx,{ds:'run',filters:{year:String(y-1)}}).length,1);
  const so=R.rows(ctx,{ds:'socio',filters:{year:String(y),active:'yes'},sort:{key:'attended',dir:'desc'}}); assert.deepStrictEqual(so.map(s=>[s.last_name,s.attended,s.signed]),[['Blu',2,2],['Rossi',0,1]]); assert.strictEqual(so[0].title,'SOCIO');
  assert.strictEqual(R.rows(ctx,{ds:'socio',filters:{role:'officer'}}).length,1); assert.strictEqual(R.rows(ctx,{ds:'socio',filters:{active:'no'}}).length,1);
  assert.strictEqual(R.rows(ctx,{ds:'presenza',filters:{year:String(y)}}).length,4); assert.strictEqual(R.rows(ctx,{ds:'presenza',filters:{}})[0].member.includes('Blu'),true);
  assert.deepStrictEqual(R.totals('run',['km','total','days','fill','title'],rr),{km:1229,total:4});
  assert.strictEqual(R.cleanDef({ds:'nope',cols:['a']}),null); assert.strictEqual(R.cleanDef({ds:'run',cols:['zz']}),null); assert.strictEqual(R.cleanDef(null),null);
  const cd=R.cleanDef({ds:'run',cols:['km','km','x','title'],filters:{year:'2025',status:'concluso',evil:'1'},sort:{key:'km',dir:'desc'}}); assert.deepStrictEqual(cd,{ds:'run',cols:['km','title'],filters:{year:'2025',status:'concluso'},sort:{key:'km',dir:'desc'}}); assert.strictEqual(R.cleanDef({ds:'run',cols:['km'],filters:{year:'20x5'}}).filters.year,undefined);
  assert.ok(!R.cols('socio',['members_view']).some(c=>c.k==='phone'||c.k==='email')); assert.ok(R.cols('socio',['phones_view','personal_view']).some(c=>c.k==='email'));
  assert.ok(R.STANDARD.every(s=>R.cleanDef(s.def))); assert.deepStrictEqual(L.yearsOf([{run_date:'2024-05-01T00:00:00Z'}])[0]>=y,true);
});

t('secondo livello: date Excel, import Run, presenze', () => {
  const d1 = L.parseDateCell('15/03/2027', '08:30'); assert.strictEqual(d1.getHours(), 8); assert.strictEqual(d1.getDate(), 15);
  assert.strictEqual(L.parseDateCell('31/02/2027'), null); assert.strictEqual(L.parseDateCell('abc'), null); assert.strictEqual(L.parseDateCell('2027-03-15 07:05').getMinutes(), 5);
  assert.strictEqual(L.parseDateCell(46000).getFullYear(), 2025); assert.strictEqual(L.parseDateCell('15/03/2027', '25:00'), null); assert.strictEqual(L.parseDateCell('15/03/1999'), null);
  const mem = [{ id: 'm1', first_name: 'Mario', last_name: 'Rossi' }, { id: 'm2', first_name: 'Anna', last_name: 'Conti' }];
  const rows = [['Titolo', 'Data', 'Ora', 'Giorni', 'Km', 'Difficoltà', 'Quota'], ['Giro A', '15/03/2030', '8:30', 1, '120', 'Facile', '10,5'], ['Giro A', '15/03/2030'], ['', 'x'], ['Weekend', '10/05/2024', '09:00', 40, '9999'], ['Vecchio', '10/05/2024', '09:00', 2, 300, 'impegnativa', ''], ['', '', '', '', '']];
  const att = [['Titolo Run', 'Cognome', 'Nome', 'Presente'], ['Vecchio', 'Rossi', 'Mario', 'si'], ['Vecchio', 'Conti', 'Anna', 'no'], ['Vecchio', 'Zeta', 'Zeno', 'x'], ['Inesistente', 'Rossi', 'Mario', 'si'], ['vecchio', 'Anna', 'Conti', '1']];
  const r = L.parseRunRows(rows, att, [], mem, Date.UTC(2026, 10, 8));
  assert.strictEqual(r.items.length, 5); assert.ok(r.items[0].ok && r.items[0].run.status === 'programmato' && r.items[0].run.fee === '10.5' && r.items[0].run.difficulty === 'facile');
  assert.ok(r.items[1].dup && !r.items[1].ok); assert.ok(r.items[2].errors.includes('titolo_mancante'));
  const w = r.items.find(i => i.title === 'Weekend'); assert.ok(w.errors.includes('giorni_non_validi') && w.errors.includes('km_non_validi'));
  const v = r.items.find(i => i.title === 'Vecchio'); assert.strictEqual(v.run.status, 'concluso'); assert.strictEqual(r.att.length, 2); assert.strictEqual(r.attErrors.length, 2);
  const again = L.parseRunRows(rows, null, [{ title: 'Giro A', run_date: r.items[0].run.run_date }], mem); assert.ok(again.items[0].dup);
  assert.strictEqual(L.parseRunRows([], null, [], mem).items.length, 0); assert.strictEqual(L.parseRunRows([['x']], null, [], mem).items.length, 0);
});
t('secondo livello: calendario .ics', () => {
  const s = L.ics({ id: 'u1', title: 'Giro, dei; Castelli', run_date: '2030-03-15T07:30:00Z', meeting_point: 'Ostia', days: 1, km: 100, description: 'riga1\nriga2' }, 'Roma Chapter', 0);
  assert.ok(s.startsWith('BEGIN:VCALENDAR\r\n') && s.endsWith('END:VCALENDAR\r\n')); assert.ok(s.includes('SUMMARY:Roma Chapter · Giro\\, dei\\; Castelli')); assert.ok(s.includes('DTSTART:20300315T073000Z') && s.includes('DTEND:20300315T153000Z'));
  assert.ok(s.includes('DESCRIPTION:100 km\\nriga1\\nriga2')); s.split('\r\n').forEach(l => assert.ok(l.length <= 75, 'riga lunga'));
  const m = L.ics({ id: 'u2', title: 'Weekend', run_date: '2030-03-15T07:30:00Z', days: 3, status: 'annullato' }, '', 0); assert.ok(m.includes('DTEND:20300318T073000Z') && m.includes('STATUS:CANCELLED'));
  assert.ok(L.ics({ id: 'u3', title: 'x'.repeat(200), run_date: '2030-03-15T07:30:00Z' }, '', 0).split('\r\n').every(l => l.length <= 75));
});
t('secondo livello: GPX, QR, statistiche', () => {
  const g = L.parseGpx('<gpx><wpt lat="41.9" lon="12.5"><name>Bar &amp; Caffè</name></wpt><wpt lat="42" lon="12.6"/></gpx>'); assert.strictEqual(g.stops.length, 2); assert.strictEqual(g.stops[0].name, 'Bar & Caffè'); assert.strictEqual(g.stops[1].name, 'Tappa 2');
  const t2 = L.parseGpx('<gpx><trk><trkseg><trkpt lat="41.9" lon="12.5"/><trkpt lat="42.5" lon="12.9"/><trkpt lat="43" lon="13"/></trkseg></trk></gpx>'); assert.strictEqual(t2.stops[0].name, 'Partenza'); assert.strictEqual(t2.stops[t2.stops.length - 1].name, 'Arrivo'); assert.ok(t2.km > 100 && t2.km < 160);
  assert.strictEqual(L.parseGpx('<html>no</html>'), null); assert.ok(L.parseGpx('<gpx></gpx>').empty); assert.strictEqual(L.parseGpx('<gpx><wpt lat="999" lon="1"/></gpx>').empty, true);
  const id = '0a1b2c3d-0000-4000-8000-000000000001'; assert.strictEqual(L.parseQr(L.qrPayload(id)), id); assert.strictEqual(L.parseQr('RBK1:xx'), null); assert.strictEqual(L.parseQr('http://evil'), null); assert.strictEqual(L.parseQr(null), null);
  const runs = [{ id: 'r1', run_date: '2026-01-10T08:00:00Z', km: 100, days: 1, status: 'concluso' }, { id: 'r2', run_date: '2026-02-10T08:00:00Z', km: 300, days: 3, status: 'concluso' }, { id: 'r3', run_date: '2026-03-10T08:00:00Z', km: 50, days: 1, status: 'annullato' }, { id: 'r4', run_date: '2099-03-10T08:00:00Z', km: 50, days: 1, status: 'programmato' }];
  const su = [{ run_id: 'r1', member_id: 'a', status: 'si', checked_in: true }, { run_id: 'r2', member_id: 'a', status: 'si', checked_in: true }, { run_id: 'r2', member_id: 'b', status: 'si', checked_in: true }, { run_id: 'r3', member_id: 'a', status: 'si', checked_in: true }, { run_id: 'r1', member_id: 'b', status: 'no', checked_in: false }];
  const sa = L.statsMember(runs, su, 'a', Date.UTC(2026, 5, 1)); assert.deepStrictEqual([sa.done, sa.attended, sa.km, sa.nights, sa.rate], [2, 2, 400, 2, 100]);
  const sb = L.statsMember(runs, su, 'b', Date.UTC(2026, 5, 1)); assert.deepStrictEqual([sb.attended, sb.rate], [1, 50]); assert.strictEqual(L.statsMember(runs, su, 'zz', Date.UTC(2026, 5, 1)).attended, 0);
  const c = L.statsChapter(runs, su, [{ id: 'a', first_name: 'A' }, { id: 'b', first_name: 'B' }], Date.UTC(2026, 5, 1)); assert.strictEqual(c.runs, 2); assert.strictEqual(c.avg, 1.5); assert.strictEqual(c.top[0].id, 'a'); assert.strictEqual(c.active, 2);
});
t('partenza del Run: chi, quando, avviso', () => {
  const H = 3600000, T = Date.UTC(2030, 4, 5, 8, 0), r = { id: 'r1', run_date: new Date(T).toISOString(), status: 'programmato', starter_id: 'inc' };
  assert.ok(L.canStart({ id: 'd', title: 'direttore' }, r)); assert.ok(L.canStart({ id: 'v', title: 'vice_direttore' }, r)); assert.ok(L.canStart({ id: 'a', title: 'admin' }, r));
  assert.ok(L.canStart({ id: 'inc', title: 'socio' }, r)); assert.ok(!L.canStart({ id: 'x', title: 'socio' }, r)); assert.ok(L.canStart({ id: 'p', title: 'presidente' }, r)); assert.ok(!L.canStart({ id: 'x', title: 'head_road_captain' }, r));
  assert.ok(!L.canStart({ id: 'd', title: 'direttore', active: false }, r)); assert.ok(!L.canStart(null, r)); assert.ok(!L.canStart({ id: 'x', title: 'socio' }, { starter_id: null }));
  assert.strictEqual(L.startPhase(r, T - 3 * H), null); assert.strictEqual(L.startPhase(r, T - 2 * H), 'early'); assert.strictEqual(L.startPhase(r, T - H / 2 - 1), 'early');
  assert.strictEqual(L.startPhase(r, T - H / 2), 'banner'); assert.strictEqual(L.startPhase(r, T + 12 * H), 'banner'); assert.strictEqual(L.startPhase(r, T + 12 * H + 1), null);
  assert.strictEqual(L.startPhase(Object.assign({}, r, { started_at: new Date(T).toISOString() }), T), null); assert.strictEqual(L.startPhase(Object.assign({}, r, { status: 'annullato' }), T), null);
  assert.strictEqual(L.startPhase({ status: 'programmato', run_date: 'boh' }, T), null); assert.strictEqual(L.startPhase(null, T), null);
  const s = Object.assign({}, r, { started_at: new Date(T).toISOString(), started_by: 'd' }), s2 = { id: 'r2', status: 'programmato', started_at: new Date(T + H).toISOString(), started_by: 'd' };
  assert.strictEqual(L.startAlertRun([s, s2], { id: 'me' }, [], T + 2 * H).id, 'r2'); assert.strictEqual(L.startAlertRun([s, s2], { id: 'me' }, ['r2:1'], T + 2 * H).id, 'r1');
  assert.strictEqual(L.startAlertRun([s], { id: 'd' }, [], T + H), null, 'chi ha fatto partire'); assert.strictEqual(L.startAlertRun([s], { id: 'me' }, ['r1:1'], T + H), null); assert.strictEqual(L.startAlertRun([s], { id: 'me' }, ['r1'], T + H).id, 'r1', 'chiave senza giorno');
  assert.strictEqual(L.startAlertRun([s], { id: 'me' }, [], T + 12 * H), null, 'scaduto'); assert.strictEqual(L.startAlertRun([Object.assign({}, s, { status: 'annullato' })], { id: 'me' }, [], T + H), null);
  assert.strictEqual(L.startAlertRun([r], { id: 'me' }, null, T), null); assert.strictEqual(L.startAlertRun(null, { id: 'me' }, null, T), null);
});
t('Run di più giorni: partenza per giorno, archivio', () => {
  const H = 3600000, b = new Date(2030, 4, 5, 8, 0), T = b.getTime(), D = 24 * H;
  const r = { id: 'm', run_date: b.toISOString(), days: 3, status: 'programmato', day_starts: { '2': '09:30', '3': '25:00', '7': '07:00' } };
  assert.strictEqual(L.dayStart(r, 1), T); assert.strictEqual(L.dayStart(r, 2), new Date(2030, 4, 6, 9, 30).getTime()); assert.strictEqual(L.dayStart(r, 3), new Date(2030, 4, 7, 8, 0).getTime(), 'orario non valido = stessa ora');
  assert.strictEqual(L.dayStartTime(r, 2), '09:30'); assert.strictEqual(L.dayStartTime(r, 3), null); assert.strictEqual(L.dayStartTime(r, 1), null);
  assert.strictEqual(L.nextStartDay(r, T), 1); assert.strictEqual(L.nextStartDay(r, T + 5 * H), 1);
  const s1 = Object.assign({}, r, { started_at: b.toISOString(), started_day: 1 });
  assert.strictEqual(L.nextStartDay(s1, T + 5 * H), null, 'giorno 2 ancora lontano'); assert.strictEqual(L.nextStartDay(s1, L.dayStart(r, 2) - 2 * H), 2);
  assert.strictEqual(L.startPhase(s1, L.dayStart(r, 2) - H), 'early'); assert.strictEqual(L.startPhase(s1, L.dayStart(r, 2) - 10 * 60000), 'banner');
  assert.strictEqual(L.nextStartDay(r, L.dayStart(r, 2)), 2, 'giorno 1 mai partito: si parte dal 2');
  const s2 = Object.assign({}, r, { started_at: b.toISOString(), started_day: 2 }); assert.strictEqual(L.nextStartDay(s2, L.dayStart(r, 3)), 3);
  const s3 = Object.assign({}, r, { started_at: b.toISOString(), started_day: 3 }); assert.strictEqual(L.nextStartDay(s3, L.dayStart(r, 3) + H), null);
  assert.strictEqual(L.nextStartDay(Object.assign({}, r, { day_starts: null }), T + D), 2); assert.strictEqual(L.dayStart({ run_date: 'x' }, 2) !== L.dayStart({ run_date: 'x' }, 2), true, 'NaN');
  assert.ok(!L.isPast(r, T + 2 * D), 'Run di 3 giorni non va in archivio il giorno 2'); assert.ok(L.isPast(r, T + 2 * D + 7 * H)); assert.ok(L.isPast({ run_date: b.toISOString(), status: 'programmato' }, T + 7 * H)); assert.ok(!L.isPast({ run_date: b.toISOString(), status: 'programmato' }, T + 5 * H)); assert.ok(L.isPast({ run_date: b.toISOString(), status: 'concluso' }, T));
  assert.strictEqual(L.ackKey({ id: 'x' }), 'x:1'); assert.strictEqual(L.ackKey({ id: 'x', started_day: 2 }), 'x:2');
  const a2 = L.startAlertRun([Object.assign({}, s2, { started_at: new Date(T + D).toISOString(), started_by: 'd' })], { id: 'me' }, ['m:1'], T + D + H); assert.strictEqual(a2 && a2.id, 'm', 'giorno 2: nuovo avviso anche se visto il giorno 1');
});
t('soste: rilevamento e ripartenza dal GPS', () => {
  const P = (lat, lng, t, kmh) => ({ lat, lng, t, kmh }), S = 1000, M = 60000;
  let st = L.haltNew(), ev = [];
  const run = (arr) => arr.map(x => L.haltStep(st, x)).filter(Boolean);
  ev = run([P(41.9, 12.5, 0, 60), P(41.91, 12.5, 30 * S, 0), P(41.91, 12.5, 90 * S, 0), P(41.91, 12.5, 2 * M, 2)]); assert.deepStrictEqual(ev, [], 'semaforo di 90 s: nessuna sosta');
  ev = run([P(41.91, 12.5, 2 * M + 10 * S, 40), P(41.91, 12.5, 3 * M, 0), P(41.91, 12.5, 5 * M, 3), P(41.91, 12.5, 6 * M + 1 * S, 1)]); assert.deepStrictEqual(ev, ['stop']); assert.strictEqual(st.mode, 'halt');
  ev = run([P(41.9105, 12.5, 7 * M, 25), P(41.911, 12.5, 7 * M + 40 * S, 25)]); assert.deepStrictEqual(ev, [], 'entro 200 m (spostare la moto) non riparte');
  ev = run([P(41.92, 12.5, 8 * M, 6), P(41.921, 12.5, 8 * M + 40 * S, 6)]); assert.deepStrictEqual(ev, [], 'a piedi lontano non riparte');
  ev = run([P(41.93, 12.5, 9 * M, 50), P(41.935, 12.5, 9 * M + 20 * S, 50)]); assert.deepStrictEqual(ev, [], 'meno di 30 s');
  ev = run([P(41.94, 12.5, 9 * M + 31 * S, 50)]); assert.deepStrictEqual(ev, ['go']); assert.strictEqual(st.mode, 'move');
  st = L.haltNew(); L.haltStep(st, P(41.9, 12.5, 0, null)); ev = run([P(41.95, 12.5, 60 * S, null)]); assert.strictEqual(st.slowSince, null, 'velocità calcolata dalla distanza');
  assert.strictEqual(L.haltTick(st, 60 * S + 20 * S), null); assert.strictEqual(L.haltTick(st, 60 * S + 2 * M), null); assert.strictEqual(L.haltTick(st, 60 * S + 3 * M), 'stop', 'nessun aggiornamento = fermo');
  assert.strictEqual(L.haltTick(st, 60 * S + 10 * M), null, 'già in sosta'); assert.strictEqual(L.haltNew(true, { lat: 1, lng: 2 }).mode, 'halt');
});
t('iscrizioni: scadenza e posti', () => {
  const T = Date.UTC(2030, 4, 5, 8, 0);
  assert.strictEqual(L.signupClosed({ signup_until: new Date(T).toISOString() }, T - 1), false); assert.strictEqual(L.signupClosed({ signup_until: new Date(T).toISOString() }, T + 1), true);
  assert.strictEqual(L.signupClosed({ signup_until: null }, T), false); assert.strictEqual(L.signupClosed({ signup_until: 'boh' }, T), false); assert.strictEqual(L.signupClosed(null, T), false);
  const su = [{ status: 'si', member_id: 'a', passengers: 1 }, { status: 'si', member_id: 'b' }, { status: 'no', member_id: 'c' }, { status: 'forse', member_id: 'd', pending: 'join' }];
  assert.strictEqual(L.isFull({ max_participants: 4 }, su, 'me', 0), false); assert.strictEqual(L.isFull({ max_participants: 4 }, su, 'me', 1), true, 'col passeggero non ci sta');
  assert.strictEqual(L.isFull({ max_participants: 3 }, su, 'b', 0), false, 'il mio posto non conta'); assert.strictEqual(L.isFull({ max_participants: null }, su, 'me', 1), false); assert.strictEqual(L.isFull(null, su, 'me', 0), false);
});
t('mi sono perso: sosta proposta, ora stimata, navigazione, chi aiuta', () => {
  const P = [{ name: 'A', lat: 41.9, lng: 12.5 }, { name: 'B', lat: 41.8, lng: 12.7 }, { name: 'C', addr: 'Via senza coordinate' }, { name: 'D', lat: 41.7, lng: 12.9 }];
  assert.strictEqual(L.nextStop(P, { lat: 41.85, lng: 12.6 }), 1, 'tra A e B: B');
  assert.strictEqual(L.nextStop(P, { lat: 41.75, lng: 12.8 }), 3, 'tra B e D (C senza coordinate saltata): D');
  assert.strictEqual(L.nextStop(P, { lat: 41.78, lng: 12.74 }), 3, 'appena passata B: D');
  assert.strictEqual(L.nextStop(P, null, { lat: 41.8004, lng: 12.7003 }), 1, 'gruppo fermo vicino a B: B');
  assert.strictEqual(L.nextStop(P, { lat: 41.85, lng: 12.6 }, { lat: 41.86, lng: 12.6 }), 1, 'sosta lontana dalle tappe: tratto più vicino');
  assert.strictEqual(L.nextStop(P, null, null), 1, 'senza posizione: la prima tappa dopo la partenza');
  assert.strictEqual(L.nextStop([{ addr: 'x' }], { lat: 1, lng: 1 }), -1, 'nessuna coordinata');
  assert.strictEqual(L.nextStop([{ lat: 41, lng: 12 }], { lat: 40, lng: 12 }), 0, 'una sola tappa');
  assert.strictEqual(L.nextStop(null, null), -1);
  assert.strictEqual(L.etaMin({ lat: 41.9, lng: 12.5 }, { lat: 41.8, lng: 12.7 }), 30, '~19.8 km × 1.25 a 50 km/h');
  assert.strictEqual(L.etaMin({ lat: 41.9, lng: 12.5 }, { lat: 41.9, lng: 12.5 }), 1, 'almeno 1 minuto');
  assert.strictEqual(L.etaMin({ lat: 41.9, lng: 12.5 }, { addr: 'x' }), null);
  assert.strictEqual(L.lostNavUrl({ lat: 41.8, lng: 12.7 }), 'https://www.google.com/maps/dir/?api=1&travelmode=driving&dir_action=navigate&destination=41.800000%2C12.700000');
  assert.ok(/destination=Bar%20X%2C%20Roma$/.test(L.lostNavUrl({ name: 'Bar X', addr: 'Bar X, Roma' })), 'indirizzo');
  assert.strictEqual(L.lostNavUrl({ name: '', addr: ' ' }), null); assert.strictEqual(L.lostNavUrl(null), null);
  const r = { starter_id: 's', formation: [{ kind: 'scopa', member_id: 'sc' }, { kind: 'socio', member_id: 'so' }, { kind: 'road_captain', member_id: 'rc' }, { kind: 'safety', member_id: 'sf' }] };
  assert.ok(L.lostActor({ id: 's', title: 'socio' }, r), 'chi fa partire'); assert.ok(L.lostActor({ id: 'rc', title: 'socio' }, r), 'road captain'); assert.ok(L.lostActor({ id: 'sf', title: 'socio' }, r), 'safety');
  assert.ok(L.lostActor({ id: 'h', title: 'head_road_captain' }, r), 'Head Road Captain');
  assert.ok(!L.lostActor({ id: 'sc', title: 'socio' }, r), 'scopa no'); assert.ok(!L.lostActor({ id: 'd', title: 'direttore' }, r), 'direttore non agisce'); assert.ok(!L.lostActor({ id: 'x', title: 'socio', perms: ['runs_edit'] }, r));
  assert.ok(L.lostGuide({ id: 'd', title: 'direttore' }, r) && L.lostGuide({ id: 'v', title: 'vice_direttore' }, r), 'direttore e vice informati'); assert.ok(L.lostGuide({ id: 'sf', title: 'socio' }, r));
  assert.ok(!L.lostGuide({ id: 'so', title: 'socio' }, r), 'socio in formazione no'); assert.ok(!L.lostGuide({ id: 'sf', title: 'socio', active: false }, r), 'non attivo');
  assert.ok(!L.lostGuide({ id: 'sf', title: 'socio' }, { formation: 'boh' })); assert.ok(!L.lostGuide(null, r)); assert.ok(!L.lostGuide({ id: 'presidente', title: 'presidente' }, r));
  assert.ok(L.lostActive({ status: 'open' }) && L.lostActive({ status: 'sent' }) && !L.lostActive({ status: 'arrived' }) && !L.lostActive(null));
});
t('programma incollato: messaggio WhatsApp', ()=>{
  const fs=require('fs'), P=f=>fs.readFileSync(require('path').join(__dirname,'fixtures',f),'utf8'), now=new Date(2026,11,7,10).getTime();
  const a=L.parseProgram(P('programma-whatsapp.txt'),now);
  assert.strictEqual(a.title,'RUN DEL 15 DICEMBRE – Lago di Bracciano'); assert.strictEqual(a.date,'2026-12-15'); assert.strictEqual(a.time,'09:00');
  assert.deepStrictEqual(a.meeting,{q:'H-D Store Roma, Via Pontina 583',kind:'hd',time:'08:30'}); assert.strictEqual(a.dest,null);
  assert.deepStrictEqual(a.stops.map(s=>[s.q,s.kind,s.time]),[['Bar Sport, Cerveteri','bar','10:15'],['Trattoria Da Mario, Trevignano Romano','ristorante','13:00']]);
  assert.deepStrictEqual([a.km,a.fee,a.max,a.until,a.difficulty,a.url],['180','25','30','2026-12-12T23:59','facile','https://maps.app.goo.gl/abc123']);
  assert.ok(a.notes.includes('Rientro previsto') && a.notes.includes('pranzo incluso') && a.notes.includes('puntualità')); assert.ok(!a.notes.includes('Posti'));
  const b=L.parseProgram(P('programma-2giorni.txt'),now);
  assert.deepStrictEqual([b.title,b.date,b.days,b.time],['Weekend in Umbria','2027-03-14',2,'08:30']);
  assert.strictEqual(b.meeting.q,"Fungo dell'EUR"); assert.strictEqual(b.dest.q,'Roma');
  assert.deepStrictEqual(b.stops.map(s=>[s.day,!!s.end,s.kind]),[[1,false,'area'],[1,false,'agri'],[1,true,'hotel'],[2,false,'ristorante']]);
  assert.deepStrictEqual([b.fee,b.max,b.until],['180','20','2027-02-28T23:59']);
  assert.strictEqual(L.parseProgram('Giro\n20 dicembre 2030\nIscrizioni entro il 12/12',now).until,'2030-12-12T23:59'); assert.strictEqual(L.parseProgram('Giro\n5 gennaio 2031\nIscrizioni entro il 28/12',now).until,'2030-12-28T23:59');
});
t('programma incollato: casi limite', ()=>{
  const now=new Date(2026,11,7,10).getTime(), p=x=>L.parseProgram(x,now);
  const e=p(''); assert.deepStrictEqual(e.found,[]); assert.strictEqual(e.title,''); assert.deepStrictEqual(p('   \n\n  ').found,[]);
  assert.strictEqual(p('Ciao a tutti, ci vediamo presto').found.join(),'title');
  /* niente dati inventati: date impossibili, anno passato, orari non validi */
  assert.strictEqual(p('Titolo: x\n31/02').date,''); assert.strictEqual(p('Titolo: x\n30 febbraio').date,'');
  assert.strictEqual(p('Titolo: x\n3 dicembre').date,'2027-12-03','data già passata: anno dopo'); assert.strictEqual(p('Titolo: x\n7 dicembre').date,'2026-12-07','oggi vale');
  assert.strictEqual(p('Titolo: x\n15/12/2026').date,'2026-12-15'); assert.strictEqual(p('Titolo: x\n15.12.26').date,'2026-12-15'); assert.strictEqual(p('Titolo: x\n15-12').date,'2026-12-15');
  assert.strictEqual(L.progTime('ore 25:00'),null); assert.strictEqual(L.progTime('alle 9'),'09:00'); assert.strictEqual(L.progTime('ore 8,30'),'08:30'); assert.strictEqual(L.progTime('versione 2.5'),null);
  assert.strictEqual(L.progTime('Km 180'),null);
  /* scadenza iscrizioni non è la data del Run */
  const u=p('Iscrizioni entro il 10/12 ore 20:00\nDomenica 14 dicembre giro'); assert.strictEqual(u.date,'2026-12-14'); assert.strictEqual(u.until,'2026-12-10T20:00');
  /* intervalli di giorni e date in inglese */
  assert.deepStrictEqual([p('Dal 3 al 5 aprile tour').date,p('Dal 3 al 5 aprile tour').days],['2027-04-03',3]);
  assert.strictEqual(p('Ride on 20 december').date,'2026-12-20');
  /* ritrovo dalla riga di partenza se manca, testo pulito, emoji e grassetto WhatsApp */
  const m=p('*Giro*\n🚀 Partenza ore 9 da Piazza del Popolo, Roma'); assert.deepStrictEqual([m.meeting.q,m.time],['Piazza del Popolo, Roma','09:00']);
  assert.strictEqual(p('Giro\n➡️ Ritrovo: ore 8:30').meeting,null,'ritrovo senza luogo resta vuoto');
  /* «arrivo» a metà giro diventa tappa, «destinazione» vince */
  const d=p('Giro\nore 11 arrivo a Bracciano\nDestinazione: Lago di Vico'); assert.strictEqual(d.dest.q,'Lago di Vico'); assert.deepStrictEqual(d.stops.map(s=>s.q),['Bracciano']);
  /* quota e posti */
  assert.strictEqual(p('Giro\nQuota: gratuita').fee,''); assert.strictEqual(p('Giro\nMax 15 moto').max,'15'); assert.strictEqual(p('Giro\n12 posti disponibili').max,'12');
  /* limiti: 40 soste, note entro 1500 caratteri, titolo entro 80 */
  const many=p('Giro\n'+Array.from({length:60},(_,i)=>'Sosta: Paese '+i).join('\n')); assert.strictEqual(many.stops.length,40);
  assert.ok(p('Giro\n'+'parole a caso '.repeat(300)).notes.length<=1500); assert.ok(p('x'.repeat(200)).title.length<=80);
  /* righe Windows (\r\n) */
  assert.strictEqual(p('Giro\r\nRitrovo: Bar Roma, Ostia\r\n').meeting.q,'Bar Roma, Ostia');
});
t('programma da file Excel e Word', ()=>{
  const rows=[['Titolo','Giro dei laghi'],['Data',new Date(2027,0,10)],['Ritrovo','H-D Store Roma',new Date(1899,11,30,8,30)],['',''],['Km',160]];
  assert.strictEqual(L.rowsToProgram(rows),'Titolo: Giro dei laghi\nData: 10 gennaio 2027\nRitrovo: H-D Store Roma ore 08:30\nKm: 160');
  assert.strictEqual(L.rowsToProgram(null),''); assert.strictEqual(L.rowsToProgram([[],['solo una cella']]),'solo una cella');
  const xml='<w:document><w:body><w:p><w:r><w:t>Run &amp; pranzo</w:t></w:r></w:p><w:p><w:r><w:t>Ritrovo:</w:t><w:tab/><w:t>Fungo</w:t></w:r></w:p><w:p></w:p></w:body></w:document>';
  assert.strictEqual(L.docxText(xml),'Run & pranzo\nRitrovo: Fungo');
  const X=require('xlsx'), fs=require('fs'), path=require('path');
  const z=X.CFB.read(new Uint8Array(fs.readFileSync(path.join(__dirname,'fixtures','programma.docx'))),{type:'array'}), f=X.CFB.find(z,'/word/document.xml');
  const w=L.parseProgram(L.docxText(new TextDecoder().decode(f.content)),new Date(2026,11,7).getTime());
  assert.deepStrictEqual([w.title,w.date,w.meeting.q,w.stops.length,w.fee,w.until],['Run di Natale – Castelli Romani','2026-12-20',"Fungo dell'EUR",2,'35','2026-12-17T23:59']);
  const wb=X.read(new Uint8Array(fs.readFileSync(path.join(__dirname,'fixtures','programma.xlsx'))),{type:'array',cellDates:true});
  const x=L.parseProgram(L.rowsToProgram(X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:true,defval:''})),new Date(2026,11,7).getTime());
  assert.deepStrictEqual([x.title,x.date,x.time,x.meeting.q,x.km,x.fee,x.max],['Giro dei laghi','2027-01-10','09:00','H-D Store Roma, Via Pontina 583','160','20','25']);
});
t('Run in bozza: cosa manca per pubblicare', ()=>{
  assert.deepStrictEqual(L.runMissing({title:'',run_date:'',meeting:null}),['title','date','meeting']);
  assert.deepStrictEqual(L.runMissing({title:'Giro',run_date:'2026-12-20T09:00',meeting:{name:'Fungo'}}),[]);
  assert.deepStrictEqual(L.runMissing({title:'Giro',run_date:'x',meeting:null,meeting_point:'Bar'}),[]);
  assert.deepStrictEqual(L.runMissing({title:'  ',run_date:'x',meeting:{name:' ',addr:''}}),['title','meeting']);
  assert.deepStrictEqual(L.runAdvice({dest:null}),['dest']); assert.deepStrictEqual(L.runAdvice({dest:{addr:'Roma'}}),[]); assert.deepStrictEqual(L.runAdvice({destination:'Ostia'}),[]);
  assert.strictEqual(L.statsMember([{id:'r1',status:'bozza',run_date:'2020-01-01'},{id:'r2',status:'concluso',run_date:'2020-02-01'}],[{run_id:'r2',member_id:'a',status:'si',checked_in:true}],'a',Date.UTC(2026,0,1)).rate,100,'bozza passata non conta');
});
t('Soste in ordine cronologico', ()=>{
  const S=(n,day,time,end)=>({name:n,day,time:time||'',end:!!end});
  const ord=L.sortStops([S('c',2,'10:00'),S('h1',1,'',true),S('b',1,'15:00'),S('x',1,''),S('a',1,'09:00'),S('d',2,'08:00')]).map(s=>s.name);
  assert.deepStrictEqual(ord,['a','x','b','h1','d','c']);
  assert.deepStrictEqual(L.sortStops([]),[]); assert.deepStrictEqual(L.sortStops(null),[]);
  assert.deepStrictEqual(L.sortStops([{name:'z'},{name:'y',day:'1',time:'07:00'}]).map(s=>s.name),['z','y'],'giorno mancante = 1, senza ora resta al suo posto');
});
t('6.13.0 quote associative e report', () => {
  const dues=[{member_id:'a',year:2026,amount:50,paid_at:'2026-02-01',method:'bonifico'},{member_id:'b',year:2026,amount:50,paid_at:null},{member_id:'b',year:2025,amount:45,paid_at:null},{member_id:'c',year:2025,amount:45,paid_at:'2025-03-01'},{member_id:'c',year:2027,amount:0,paid_at:null}];
  assert.deepStrictEqual(L.duesSummary(dues,2026),{n:2,paidN:1,paidAmt:50,unpaidN:1,unpaidAmt:50});
  assert.deepStrictEqual(L.duesSummary(dues,2030),{n:0,paidN:0,paidAmt:0,unpaidN:0,unpaidAmt:0},'anno senza quote');
  assert.deepStrictEqual(L.duesSummary(null,2026).n,0,'nessun dato');
  const ar=L.duesArrears(dues,2026); assert.strictEqual(ar.length,1); assert.deepStrictEqual([ar[0].member_id,ar[0].years,ar[0].amount],['b',[2025,2026],95]);
  assert.strictEqual(L.duesArrears(dues,2025)[0].amount,45,'gli anni dopo non contano'); assert.strictEqual(L.duesArrears(dues,2027).length,1,'quota a 0 non è un arretrato');
  assert.strictEqual(L.dueFor(dues,'a','2026').amount,50); assert.strictEqual(L.dueFor(dues,'a',2025),null);
  const runs=[{id:'r1',run_date:'2026-03-10T08:00:00Z',km:200,days:2,status:'concluso',fee:30,rooms:[{id:'d',name:'Doppia',price:80}],extras:[{id:'c',name:'Cena',price:25}]},
    {id:'r2',run_date:'2026-05-10T08:00:00Z',km:100,days:1,status:'concluso',fee:15},
    {id:'r3',run_date:'2026-06-10T08:00:00Z',km:90,days:1,status:'annullato',fee:40},
    {id:'r4',run_date:'2025-06-10T08:00:00Z',km:150,days:1,status:'concluso',fee:20},
    {id:'r5',run_date:'2026-07-10T08:00:00Z',km:80,days:1,status:'bozza',fee:99}];
  const su=[{run_id:'r1',member_id:'a',status:'si',checked_in:true,room:'d',passengers:1,extras:{c:2}},{run_id:'r2',member_id:'a',status:'si',checked_in:false},{run_id:'r3',member_id:'a',status:'si'},{run_id:'r4',member_id:'a',status:'si',checked_in:true},{run_id:'r5',member_id:'a',status:'si'},{run_id:'r1',member_id:'b',status:'si',checked_in:true},{run_id:'r2',member_id:'b',status:'no'}];
  const now=Date.UTC(2026,11,18);
  const m=L.memberReport(runs,su,dues,'a',2026,now);
  assert.deepStrictEqual([m.attended,m.km,m.nights],[1,200,1]);
  assert.deepStrictEqual(m.spend,{dues:50,rooms:160,runs:65,total:275},'doppia x2 persone + 2 cene + quota r2; annullato e bozza fuori');
  const all=L.memberReport(runs,su,dues,'a',null,now); assert.strictEqual(all.attended,2); assert.strictEqual(all.spend.runs,85); assert.strictEqual(all.spend.total,295);
  assert.deepStrictEqual(L.memberReport(runs,su,dues,'zz',2026,now).spend,{dues:0,rooms:0,runs:0,total:0},'socio senza dati');
  assert.deepStrictEqual(L.reportYears(runs,su,dues,'a'),[2026,2025]); assert.deepStrictEqual(L.reportYears(runs,null,dues,null),[2027,2026,2025]);
  const ms=[{id:'a',active:true,status:'effettivo',joined_on:'2020-01-01'},{id:'b',active:true,status:'prospect',joined_on:'2026-04-01'},{id:'c',active:false,status:'effettivo'}];
  const c=L.chapterReport(runs,su,ms,dues,2026,now);
  assert.deepStrictEqual(c.composition,{active:2,effettivi:1,prospect:1,joined:1});
  assert.deepStrictEqual(c.runs.map(x=>[x.run.id,x.signed,x.present]),[['r1',2,2],['r2',1,0]],'annullati e bozze fuori, in ordine di data');
  assert.strictEqual(c.dues.paidN,1); assert.strictEqual(c.arrears[0].member_id,'b');
  assert.strictEqual(L.yearOf('nonsense'),null);
});
t('8.0.0 Modalità Giro: durata, chi la apre, tappa raggiunta, km e navigazione', () => {
  const now = Date.UTC(2026, 11, 27, 12), at = h => new Date(now - h * 3600000).toISOString(), r = { id: 'r', status: 'programmato', started_at: at(1), started_day: 1, run_date: at(1) };
  assert(L.rideOn(r, now)); assert(L.rideOn({ ...r, started_at: at(11.9) }, now)); assert(!L.rideOn({ ...r, started_at: at(12.1) }, now));
  assert(!L.rideOn({ ...r, status: 'concluso' }, now)); assert(!L.rideOn({ ...r, status: 'annullato' }, now)); assert(!L.rideOn({ ...r, started_at: null }, now)); assert(!L.rideOn(null, now));
  const me = { id: 'a', title: 'road_captain' }, si = [{ member_id: 'a', status: 'si' }];
  assert(L.rideMember(me, r, si)); assert(!L.rideMember(me, r, [{ member_id: 'a', status: 'forse' }])); assert(!L.rideMember(me, r, [{ member_id: 'b', status: 'si' }])); assert(!L.rideMember(null, r, si));
  assert(L.rideMember(me, { ...r, starter_id: 'a' }, [])); assert(L.rideMember(me, { ...r, formation: [{ kind: 'scopa', member_id: 'a' }] }, []));
  const soc = { id: 'a', title: 'socio' }; assert(!L.rideMember(soc, { ...r, starter_id: 'a' }, si), 'socio semplice escluso'); assert(!L.rideGuide(soc, { ...r, starter_id: 'a' })); assert(!L.rideMember({ ...me, active: false }, r, si));
  assert(L.rideGuide({ id: 'x', title: 'presidente' }, r)); assert(L.rideGuide({ id: 'x', title: 'head_road_captain' }, r)); assert(!L.rideGuide(me, r)); assert(!L.rideGuide({ id: 'x', title: 'head_road_captain', active: false }, r));
  /* giro ad anello: partenza e arrivo coincidono */
  const A = { name: 'A', lat: 41.8, lng: 12.4 }, B = { name: 'B', lat: 41.9, lng: 12.6 }, C = { name: 'C', lat: 42.1, lng: 12.8 }, loop = [A, B, C, { ...A, name: 'Fine' }], near = p => ({ lat: p.lat + 0.002, lng: p.lng });
  const halt = (p, h) => ({ lat: p.lat, lng: p.lng, started_at: at(h) });
  assert.strictEqual(L.rideDone(loop, 0, { pos: near(A) }), 0, 'alla partenza non si è già arrivati');
  assert.strictEqual(L.rideDone(loop, 0, { pos: near(B) }), 1); assert.strictEqual(L.rideDone(loop, 0, { pos: near(C) }), 2, 'tappa saltata');
  assert.strictEqual(L.rideDone(loop, 2, { pos: near(A) }), 3, 'arrivo dell\'anello'); assert.strictEqual(L.rideDone(loop, 2, { pos: near(B) }), 2, 'non si torna indietro');
  assert.strictEqual(L.rideDone(loop, 0, { halts: [halt(C, 1), halt(B, 2)] }), 2, 'soste in ordine di ora'); assert.strictEqual(L.rideDone(loop, 0, { halts: [{ lat: null, lng: null, started_at: at(1) }] }), 0);
  assert.strictEqual(L.rideDone(loop, 0, { halts: [halt(B, 2)], since: now - 3600000 }), 0, 'scelta a mano dopo la sosta');
  assert.strictEqual(L.rideDone([], 0, { pos: A }), 0); assert.strictEqual(L.rideDone([A], 5, {}), 0); assert.strictEqual(L.rideDone(loop, 0), 0);
  const km = L.rideKm(loop, 1); assert.strictEqual(km.length, 3); assert(km[0] > 0 && km[1] > km[0] && km[2] > km[1]);
  assert(Math.abs(L.rideKm(loop, 1, B)[0]) < 1e-9, 'da dove sono'); assert.deepStrictEqual(L.rideKm([A, { addr: 'Frascati' }, C], 1), [null, null]); assert.deepStrictEqual(L.rideKm([A], 1), []);
  assert.strictEqual(L.rideNav(loop, 4), null);
  assert.strictEqual(L.rideNav(loop, 3), 'https://www.google.com/maps/dir/?api=1&travelmode=driving&dir_action=navigate&destination=41.800000%2C12.400000');
  assert(/destination=41\.800000%2C12\.400000&waypoints=41\.900000%2C12\.600000%7C42\.100000%2C12\.800000$/.test(L.rideNav(loop, 1)));
  assert(/destination=Bar%20%26%20Co$/.test(L.rideNav([A, { name: 'Bar & Co' }], 1)));
  const many = Array.from({ length: 15 }, (_, i) => ({ lat: 41 + i / 10, lng: 12 })); assert.strictEqual(L.rideNav(many, 1).split('waypoints=')[1].split('%7C').length, 9);
});
t('6.16.0 automazioni del Run', () => {
  const P=(id,title,j)=>({id,title,joined_on:j||''});
  /* formazione tipo: chi è iscritto resta al suo posto, chi manca lascia fare alle regole solite */
  const ppl=[P('r','road_captain'),P('h','head_road_captain'),P('sf','safety'),P('o','officer'),P('a','socio','2020-01-01'),P('b','socio','2024-01-01'),P('w','socio')];
  let f=L.autoFormation(ppl,{rc:'h',side:'w',scopa:'a',safety:['b']});
  assert.deepStrictEqual(f.slice(0,2),[{kind:'road_captain',member_id:'h'},{kind:'affianco',member_id:'w'}]);
  assert.deepStrictEqual(f[f.length-1],{kind:'scopa',member_id:'a'});
  assert.deepStrictEqual(f.filter(x=>x.kind==='safety').map(x=>x.member_id).sort(),['b','sf'],'safety del tipo + Safety Officer');
  assert.strictEqual(new Set(f.map(x=>x.member_id)).size,f.length,'nessuno due volte');
  assert.deepStrictEqual(f.map(x=>x.member_id).sort(),['a','b','h','o','r','sf','w'],'tutti gli iscritti in formazione');
  f=L.autoFormation([P('r','road_captain'),P('x','socio')],{rc:'assente',side:'assente2',scopa:'assente3'});
  assert.deepStrictEqual(f.map(x=>[x.kind,x.member_id]),[['road_captain','r'],['affianco',null],['socio','x'],['scopa',null]],'non iscritti: capogruppo dalle regole, affianco vuoto');
  assert.deepStrictEqual(L.autoFormation(ppl,{}),L.autoFormation(ppl),'senza formazione tipo come prima');
  assert.deepStrictEqual(L.autoFormation(ppl,null),L.autoFormation(ppl));
  /* scadenza iscrizioni: senza data chiudono all'ora di ritrovo */
  const T=Date.UTC(2027,4,9,7,0), run={run_date:new Date(T).toISOString(),days:1};
  assert.strictEqual(L.signupDeadline(run),T); assert.strictEqual(L.signupClosed(run,T-1),false); assert.strictEqual(L.signupClosed(run,T+1),true);
  assert.strictEqual(L.signupClosed(Object.assign({signup_until:new Date(T-86400000).toISOString()},run),T-3600000),true,'la data scelta vince');
  assert.strictEqual(L.signupClosed(Object.assign({signup_until:new Date(T+3600000).toISOString()},run),T+60000),false,'anche dopo il ritrovo se scelta così');
  /* conto alla rovescia */
  assert.strictEqual(L.countdown(new Date(T+125000).toISOString(),T),'2:05');
  assert.strictEqual(L.countdown(T+3600000+61000,T),'1:01:01');
  assert.strictEqual(L.countdown(T+400,T),'0:01','arrotonda per eccesso');
  assert.strictEqual(L.countdown(T,T),null); assert.strictEqual(L.countdown(T-5000,T),null); assert.strictEqual(L.countdown('boh',T),null);
  /* «Alle ore…» */
  const now=new Date(2027,4,9,10,20,30).getTime();
  assert.strictEqual(L.restartAt('10:45',now),new Date(2027,4,9,10,45).getTime());
  assert.strictEqual(L.restartAt('10:20',now),new Date(2027,4,9,10,20).getTime(),'il minuto in corso vale ora');
  assert.strictEqual(L.restartAt('13:21',now),null,'oltre 3 ore'); assert.strictEqual(L.restartAt('9:00',now),null,'passato = domani, oltre 3 ore');
  const late=new Date(2027,4,9,23,40).getTime(); assert.strictEqual(L.restartAt('00:10',late),new Date(2027,4,10,0,10).getTime(),'dopo mezzanotte');
  ['','25:00','10:61','abc',null].forEach(v=>assert.strictEqual(L.restartAt(v,now),null,String(v)));
});
t('8.2.0 Intercom: chi sente cosa, partecipanti, Run in corso', () => {
  assert.deepStrictEqual(L.icHears('socio'),['all']); assert.deepStrictEqual(L.icHears(undefined),['all']);
  assert.deepStrictEqual(L.icHears('presidente'),['all','pres']); assert.deepStrictEqual(L.icHears('safety'),['all','safety']); assert.deepStrictEqual(L.icHears('head_road_captain'),['all','hrc']);
  const now=Date.UTC(2027,4,9,10,0), R=(id,min,o)=>Object.assign({id,status:'programmato',started_at:new Date(now-min*60000).toISOString(),formation:[]},o);
  const su={a:[{member_id:'x',status:'si'},{member_id:'y',status:'no'}],b:[{member_id:'x',status:'si'}]}, of=id=>su[id]||[];
  assert.deepStrictEqual(L.icMembers(R('a',5,{starter_id:'w',formation:[{member_id:'x'},{member_id:null},{member_id:'z'}]}),su.a),['x','w','z'],'iscritti, incaricato e formazione, senza doppioni');
  assert.deepStrictEqual(L.icMembers({},null),[]);
  const M=id=>({id,title:'officer'});
  assert.strictEqual(L.icRun({id:'x',title:'socio'},[R('a',5)],of,now),null,'il semplice socio');
  assert.strictEqual(L.icRun(M('x'),[R('a',60),R('b',5)],of,now).id,'b','il più recente'); assert.strictEqual(L.icRun(M('y'),[R('a',5)],of,now),null,'chi ha detto no');
  assert.strictEqual(L.icRun(M('x'),[R('a',L.RIDE.hours*60+1)],of,now),null,'Run finito'); assert.strictEqual(L.icRun(M('x'),[R('a',5,{started_at:null})],of,now),null,'non partito');
  assert.strictEqual(L.icRun(null,[R('a',5)],of,now),null);
});
console.log(n+' test passati');
