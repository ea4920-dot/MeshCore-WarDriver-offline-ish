const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const html=readFileSync(new URL('../index.html',`file://${__filename}`),'utf8');
const css=html.match(/<style>([\s\S]*?)<\/style>/)?.[1]||'';
const originalIds=["statePill", "rxCount", "rssi", "snr", "gpsAcc", "bleStatus", "gpsStatus", "connect", "mapView", "map", "syncBadge", "mapFilterRow", "mapSelectedRepeater", "clearSelectedRepeater", "evidenceMode", "mapSelectionSummary", "mapEvidenceNote", "recordBtn", "follow", "savedPackets", "savedTrack", "coords", "sessionStatus", "repeatersView", "repeaterSearch", "clearRepeaterSearch", "repeatersCount", "repeaterResultsNote", "repeaterResults", "heardPanel", "nodeCount", "heardList", "heardNote", "settingsView", "repeaterSettingsPanel", "repeaterDirectorySummary", "repeaterSaved", "repeaterSyncStatus", "repeaterSyncLast", "repeaterSyncNow", "repeaterAutoSync", "toggleRepeaters", "clearRepeaters", "repeaterInfo", "repeaterImport", "serverSettingsPanel", "serverUrl", "uploadToken", "rememberUploadToken", "tokenStorageStatus", "setToken", "forgetSavedToken", "retrySync", "syncStatus", "pendingCount", "sessionActionsPanel", "csv", "trackCsv", "geo", "newSession", "sessionManagerPanel", "sessionManagerToggle", "sessionManagerCount", "refreshSessions", "verifyAllSessions", "sessionManagerStatus", "sessionList", "bluetoothSettingsPanel", "reconnect", "disconnectNode", "bleCount", "noGps", "dbStatus", "likelyEvidenceCount", "ambiguousEvidenceCount", "unknownEvidenceCount", "packetDiagnostics", "packetRows", "debug"];
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
test('all baseline DOM IDs are retained exactly once',()=>{
  assert.equal(ids.length,new Set(ids).size,'duplicate HTML ID');
  for(const id of originalIds)assert.ok(ids.includes(id),`missing ${id}`);
});
test('viewport GIS layout and mobile split are bounded',()=>{
  assert.match(css,/100dvh/);
  assert.match(css,/#mapView\.active\{display:grid;grid-template-columns:minmax\(0,1fr\) var\(--inspector\)/);
  assert.match(css,/@media\(max-width:900px\)/);
  // Portrait phones stack map over inspector; the exact split is a design choice.
  assert.match(css,/grid-template-rows:minmax\(0,\d+fr\) minmax\(0,\d+fr\)/);
  assert.match(css,/orientation:landscape/);
  assert.match(css,/\.inspector-scroll\{[^}]*overflow-y:auto/);
  assert.match(css,/html,body\{[^}]*overflow:hidden/);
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
  const section=html.match(/<section class="inspector-section" aria-label="Packet evidence">([\s\S]*?)<\/section>/)?.[1]||'';
  const box=section.match(/<div id="packetEvidenceScroll"[^>]*tabindex="0"[^>]*>([\s\S]*?)<div class="evidence-counts"/)?.[1]||'';
  assert.ok(box.includes('id="liveLastHop"')&&box.includes('id="livePacketList"'));
  assert.match(css,/#packetEvidenceScroll\{[^}]*max-height:\d+px[^}]*overflow-y:auto/);
  assert.doesNotMatch(html,/Recent receptions|live notifications/i);
});
