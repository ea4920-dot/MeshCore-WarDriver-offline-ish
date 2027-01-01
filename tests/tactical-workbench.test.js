const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const html=readFileSync(new URL('../index.html',`file://${__filename}`),'utf8');
const css=html.match(/<style>([\s\S]*?)<\/style>/)?.[1]||'';
const originalIds=["statePill", "rxCount", "rssi", "snr", "gpsAcc", "bleStatus", "gpsStatus", "connect", "mapView", "map", "syncBadge", "mapFilterRow", "mapSelectedRepeater", "clearSelectedRepeater", "mapSelectionSummary", "mapEvidenceNote", "recordBtn", "follow", "savedPackets", "savedTrack", "coords", "sessionStatus", "repeatersView", "repeaterSearch", "clearRepeaterSearch", "repeatersCount", "repeaterResultsNote", "repeaterResults", "heardPanel", "nodeCount", "heardList", "heardNote", "settingsView", "repeaterSettingsPanel", "repeaterDirectorySummary", "repeaterSaved", "repeaterSyncStatus", "repeaterSyncLast", "repeaterSyncNow", "repeaterAutoSync", "toggleRepeaters", "clearRepeaters", "repeaterInfo", "repeaterImport", "serverSettingsPanel", "serverUrl", "uploadToken", "rememberUploadToken", "tokenStorageStatus", "setToken", "forgetSavedToken", "retrySync", "syncStatus", "pendingCount", "sessionActionsPanel", "csv", "trackCsv", "geo", "newSession", "sessionManagerPanel", "sessionManagerToggle", "sessionManagerCount", "refreshSessions", "verifyAllSessions", "sessionManagerStatus", "sessionList", "bluetoothSettingsPanel", "reconnect", "disconnectNode", "bleCount", "noGps", "dbStatus", "likelyEvidenceCount", "ambiguousEvidenceCount", "unknownEvidenceCount", "packetDiagnostics", "packetRows", "debug"];
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
test('all baseline DOM IDs are retained exactly once',()=>{
  assert.equal(ids.length,new Set(ids).size,'duplicate HTML ID');
  for(const id of originalIds)assert.ok(ids.includes(id),`missing ${id}`);
});
const page=id=>html.slice(html.indexOf(`<section id="${id}"`),html.indexOf('</section>',html.indexOf(`<section id="${id}"`)));
test('the map page is one screen: map, then only what is glanced at while driving',()=>{
  assert.match(css,/100dvh/);
  assert.match(css,/html,body\{[^}]*overflow:hidden/);
  assert.match(css,/#mapView\.active\{display:grid;grid-template-columns:minmax\(0,1fr\);grid-template-rows:minmax\(0,1fr\) auto\}/);
  assert.match(css,/orientation:landscape/);
  const map=page('mapView');
  for(const id of ['map','rxCount','activeCount','snr','gpsAcc','lastHeardName','rssi','activeStatus','recordBtn','activeBtn','follow'])assert.ok(map.includes(`id="${id}"`),id);
  assert.ok(map.indexOf('id="recordBtn"')>map.indexOf('id="activeStatus"'),'buttons are at the bottom');
  for(const id of ['packetEvidenceScroll','packetDiagnostics','savedPackets','bleStatus','syncBadge'])assert.ok(!map.includes(`id="${id}"`),id);
});
test('nothing taken off the map page is lost',()=>{
  for(const id of ['packetEvidenceScroll','activeChecks','repeaterResults','mapSelectionSummary'])assert.ok(page('repeatersView').includes(`id="${id}"`),id);
  for(const id of ['packetDiagnostics','savedPackets','coords','bleStatus','gpsStatus','syncBadge','liveSurveyId'])assert.ok(page('settingsView').includes(`id="${id}"`),id);
});
test('the line over the map only appears when something needs doing',()=>{
  const start=html.indexOf('function attentionMessage('),end=html.indexOf('\nfunction showAttention(',start);
  const attention=require('node:vm').runInNewContext(`(${html.slice(start,end)})`);
  const say=o=>attention({recording:false,radioConnected:true,gpsFresh:true,upload:'All synced',pending:0,...o})?.text;
  assert.equal(say({}),undefined);
  assert.equal(say({radioConnected:false,gpsFresh:false}),undefined,'not recording');
  assert.equal(say({upload:'Server not configured'}),undefined);
  assert.equal(say({recording:true,radioConnected:false}),'Radio disconnected');
  assert.equal(say({recording:true,gpsFresh:false}),'No GPS, recording paused');
  assert.equal(say({recording:true,upload:'Upload failed',pending:3}),undefined,'no signal on a drive is normal');
  assert.equal(say({upload:'Pending upload',pending:1}),'1 recording waiting to upload');
  assert.equal(say({upload:'Uploading',pending:2}),undefined);
  assert.equal(say({upload:'Upload failed',pending:2}),'Upload failed, 2 recordings waiting to upload');
  assert.equal(say({recording:true,upload:'Storage unavailable'}),"This phone's storage is unavailable");
});
test('recording, BLE, GPS and upload controls remain available',()=>{
  for(const id of ['recordBtn','connect','follow','bleStatus','gpsStatus','syncBadge','sessionStatus','savedPackets','savedTrack','coords','gpsAcc'])assert.ok(ids.includes(id));
  assert.match(html,/const DB_NAME = "meshcore-wardriver-v03"/);
  assert.match(html,/const MAX_SESSION_PACKETS = 500/);
  assert.match(html,/function updateButtons\(\)/);
});
test('last-hop telemetry is passive and distinguishes saved evidence from notifications',()=>{
  for(const id of ['liveLastHop','lastHopEvidence','lastHopValue','lastHopMeta','livePacketList','liveLikely','liveAmbiguous','liveUnknown','liveSurveyId','liveSegmentIndex','packetRows'])assert.ok(ids.includes(id));
  assert.match(html,/The list can include packets that were not saved/);
  assert.match(html,/A likely flood last-hop is a routing estimate/);
  assert.match(html,/new MutationObserver\(redraw\)\.observe\(rows,\{childList:true\}\)/);
  assert.match(html,/latest\.dataset\.evidence = category/);
});
test('kingnode palette replaces old teal surfaces and pink pins',()=>{
  for(const old of ['#101820','#172631','#1c2b36','#ec4899','#ff617f'])assert.ok(!css.includes(old),old);
  // kingnode.uk palette: background, gradient stops, accent, status green/amber.
  for(const c of ['#0b0c12','#8b5cf6','#e2489c','#ff7a3d','#c084fc','#4ade80','#fbbf24'])assert.ok(css.includes(c),c);
});
test('version is set in one place and shown in the header',()=>{
  const version=html.match(/const APP_VERSION = "(v[^"]+)"/)?.[1];
  assert.ok(version,'APP_VERSION missing');
  assert.match(html,new RegExp(`<small id="appVersion">${version.replace(/\./g,'\\.')}</small>`));
  assert.match(html,new RegExp(`<title>kingnode wardriver ${version.replace(/\./g,'\\.')}</title>`));
});
test('packet evidence is one scrolling list, with no separate live notifications',()=>{
  const box=page('repeatersView').match(/<div id="packetEvidenceScroll" class="hops-list" tabindex="0"[^>]*>([\s\S]*?)<div id="hopsChecks"/)?.[1]||'';
  assert.ok(box.includes('id="liveLastHop"')&&box.includes('id="livePacketList"'));
  assert.match(css,/\.hops-list\{[^}]*overflow-y:auto/);
  assert.doesNotMatch(html,/Recent receptions|live notifications/i);
});
test('full screen keeps the numbers, works without browser support, and any way out restores the buttons',()=>{
  const start=html.indexOf('function setFullMap('),end=html.indexOf('\n/* Dark and light */',start);
  const elements={},listeners={},calls=[],awake=[];
  const document={body:{dataset:{}},documentElement:{},fullscreenElement:null,addEventListener:(k,f)=>{listeners[k]=f;},
    exitFullscreen:async()=>{calls.push('exit');document.fullscreenElement=null;}};
  const $=id=>elements[id]||={attributes:{},setAttribute(k,v){this.attributes[k]=v;}};
  require('node:vm').runInNewContext(html.slice(start,end),{document,$,String,updateWakeLock:()=>awake.push(document.body.dataset.full)});
  const tap=()=>elements.fullMap.onclick(),full=()=>document.body.dataset.full;
  tap();assert.equal(full(),'true','no browser support, as on an iPhone');
  tap();assert.equal(full(),'false');assert.deepEqual(calls,[]);
  document.documentElement.requestFullscreen=async()=>{document.fullscreenElement={};};
  tap();assert.equal(full(),'true');
  document.fullscreenElement=null;listeners.fullscreenchange();
  assert.equal(full(),'false','back gesture');
  assert.deepEqual(awake,['true','false','true','false'],'keep-awake is checked on every way in and out');
  tap();tap();assert.equal(full(),'false');assert.deepEqual(calls,['exit']);
  assert.match(css,/body\[data-full='true'\] :is\(header,\.glance,\.record-actions\)\{display:none\}/);
});
test('the screen is kept on in full screen or while recording, and asked for again if the phone drops it',async()=>{
  const start=html.indexOf('function wakeLockWanted('),end=html.indexOf('\n// Phones can drop it',start);
  const document={body:{dataset:{}},visibilityState:'visible'},locks=[];
  const navigator={wakeLock:{request:async()=>{const lock={on:true,addEventListener:(k,f)=>{lock.drop=()=>{lock.on=false;f();};},release:async()=>lock.drop()};locks.push(lock);return lock;}}};
  const app=require('node:vm').runInNewContext(`let recording=false,recordingStartPending=false,wakeLock=null,wakeLockRequest=null;${html.slice(start,end)};({check:updateWakeLock,record:on=>{recording=on;}})`,{document,navigator,$:()=>null,log(){}});
  const check=async()=>{await app.check();await new Promise(setImmediate);return locks.filter(l=>l.on).length;};
  assert.equal(await check(),0);
  document.body.dataset.full='true';assert.equal(await check(),1,'full screen, not recording');
  locks[0].drop();assert.equal(await check(),1,'asked for again');
  app.record(true);document.body.dataset.full='false';assert.equal(await check(),1,'still recording');
  app.record(false);assert.equal(await check(),0);
});
