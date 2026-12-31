"use strict";

const {readFileSync} = require("node:fs");
const {runInNewContext} = require("node:vm");
const {test} = require("node:test");
const assert = require("node:assert/strict");

const html = readFileSync(new URL("../index.html", `file://${__filename}`), "utf8");

function extract(startText, endText) {
  const start = html.indexOf(startText);
  const end = html.indexOf(endText, start);
  assert.notEqual(start, -1, `Missing source: ${startText}`);
  assert.notEqual(end, -1, `Missing source boundary: ${endText}`);
  return html.slice(start, end);
}

const sessionHelpers = extract(
  "function receiverSessionPrefix(",
  "\nfunction cancelRecordingStart("
);
const saveTrackPointFunction = extract(
  "async function saveTrackPoint(",
  "\nasync function savePacket("
);
const recordingStart = extract(
  "function startRecord()",
  "\nasync function beginRecordingWithGPS("
);
const rotationFunctions = extract(
  "function trackWrite(",
  "\nasync function stopAndSync("
);
const activeSessionFunction = extract(
  "function activeSession(id)",
  "\nfunction usableServerBase("
);
const stopAndSyncFunction = extract(
  "async function stopAndSync()",
  "\n/* Export */"
);
const pendingSync = extract(
  "async function syncPending()",
  "\n/* One-button connection and recording controls */"
);
const postSession = extract(
  "async function postSession(",
  "\nasync function finishPostWithVerification("
);

function makeRotationHarness(options = {}) {
  const writes = [];
  const completed = [];
  const pending = [];
  const labels = new Map();
  const surveyRecords = new Map();
  const dates = options.dates||[
    "2026-11-27T10:00:00.000Z",
    "2026-11-27T10:01:00.000Z",
    "2026-11-27T10:02:00.000Z"
  ];
  class FixedDate extends Date {
    constructor(...args) {
      super(...(args.length ? args : [dates.shift() || "2026-11-27T10:03:00.000Z"]));
    }
  }
  const context = {
    Date: FixedDate,
    TextEncoder,
    setTimeout,
    MAX_SESSION_PACKETS: 500,
    MAX_SESSION_UPLOAD_BYTES: 5 * 1024 * 1024,
    SESSION_UPLOAD_SAFETY_BYTES: options.byteLimit ??
      Math.floor(5 * 1024 * 1024 * 0.9),
    writeJobs: new Set(),
    waitForRecordingQualityWrites: async () => {},
    recording: true,
    recordingStartPending: false,
    recordingStartBusy: false,
    recordingStopBusy: false,
    gpsStopPromise: null,
    managerUploadingId: null,
    managerUploadAutomatic: false,
    syncBusy: false,
    syncQueued: false,
    sessionRotationPending: false,
    sessionRotationPromise: null,
    rotationObservationBuffer: [],
    recordingWriteFailures: new Map(),
    lastRecordingSessionTimestamp: 0,
    completedSession: false,
    sessionId: "Receiver-RX_2026-11-27T09:00:00.000Z",
    surveyId: "Receiver-RX_2026-11-27T09:00:00.000Z",
    surveySegmentIndex: 0,
    recordingReceiverName: "Receiver RX",
    sessionPacketEstimateCount: 0,
    sessionUploadEstimatedBytes: 100,
    packetCount: 0,
    trackCount: 0,
    noGps: 0,
    rxCount: 0,
    currentSessionPackets: [],
    packetLayer: null,
    trackLine: null,
    device: null,
    db: {},
    uploadPayload: (id, packets, track) => ({session_id: id, packets, track}),
    savePacket: async point => {
      if (options.savePacket) await options.savePacket(point);
      writes.push({kind: "packet", ...point});
    },
    dbPut: async (store, value) => {
      if(store==="track") {
        if(options.saveTrackPoint) await options.saveTrackPoint(value);
        writes.push({kind:"track",...value});
        return writes.length;
      }
      if(store==="meta"&&value.key==="current"&&options.saveCurrentSession) {
        await options.saveCurrentSession(value.value);
      }
      if (store === "meta" && value.key.startsWith("pending:")) {
        pending.push(value.value);
        context.pendingMarkers.add(value.value);
      }
      if (store === "meta" && value.key.startsWith("survey:")) {
        surveyRecords.set(value.key.slice(7), value.value);
      }
      if (store === "meta" && value.key === "current") {
        labels.set(value.value, context.recordingReceiverName);
      }
    },
    pendingMarkers: new Set(),
    refreshPending: async () => [...context.pendingMarkers],
    refreshSessionManager: async () => {},
    updateCounts: () => {},
    drawTrack: () => {},
    updateButtons: () => {},
    rebuildObservationCounts: () => {},
    drawTrack: () => {},
    $: id => ({textContent: ""}),
    log: message => { context.lastLog = message; },
    stopRecord: () => { context.recording=false; },
    stopGPSAfterWrites: async () => {},
    startGPS: () => true,
    updateRecordingGPSStatus: () => {},
    syncPending: () => { context.syncCalls = (context.syncCalls || 0) + 1; },
    serverListLoaded: true,
    syncUrl: "https://map.example",
    uploadToken: "token",
    pendingIds: async () => [...context.pendingMarkers],
    serverBase: () => "https://map.example",
    fetchServerSessions: async () => [],
    activeSession: () => false,
    syncState: () => {},
    dbCountFor: async () => 1,
    dbGet: async () => null,
    serverEntryFor: () => null,
    recordVerification: async () => {},
    markSessionVerified: async () => {},
    setSessionVerificationUnavailable: async () => {},
    attemptSessionUpload: async () => ({status: "Verified"})
  };
  const api = runInNewContext(
    `${sessionHelpers}\n${saveTrackPointFunction}\n${recordingStart}\n${rotationFunctions}\n` +
    `${activeSessionFunction}\n` +
    `${options.integratedSync?pendingSync:""}\n` +
    `${options.integratedSync?stopAndSyncFunction:""}\n` +
    `({enqueueRecordingObservation,startRecord,scheduleSessionRotation,activeSession,saveTrackPoint,createRecordingSession,` +
    `${options.integratedSync?"syncPending,stopAndSync,":""}`+
    `estimatedUploadRowBytes,uploadTrackRecord,` +
    `get:()=>({sessionId,surveyId,surveySegmentIndex,recording,sessionRotationPending,sessionRotationPromise,` +
    `sessionPacketEstimateCount,sessionUploadEstimatedBytes,rotationObservationBuffer,trackCount,` +
    `managerUploadAutomatic,recordingStartPending,pendingWrites:writeJobs.size,` +
    `syncQueued,syncBusy,recordingStopBusy,completedSession}),` +
    `set:(values)=>Object.assign(globalThis,values)})`,
    context
  );
  return {api, context, writes, completed, pending, labels, surveyRecords};
}

async function waitForRotation(api) {
  const rotation = api.get().sessionRotationPromise;
  if (rotation) await rotation;
}

test("the 500th packet completes its session and continues with receiver identity", async () => {
  const {api, writes, pending, labels} = makeRotationHarness();
  api.set({
    sessionPacketEstimateCount: 499,
    sessionUploadEstimatedBytes: 100,
    recordingReceiverName: "Receiver RX"
  });
  await api.enqueueRecordingObservation("packet", {timestamp: "one"});
  await waitForRotation(api);

  assert.equal(writes.length, 1);
  assert.equal(writes[0].session, "Receiver-RX_2026-11-27T09:00:00.000Z");
  assert.deepEqual(pending, ["Receiver-RX_2026-11-27T09:00:00.000Z"]);
  assert.match(api.get().sessionId, /^Receiver-RX_2026-11-27T10:00:00\.000Z$/);
  assert.equal(labels.get(api.get().sessionId), "Receiver RX");
  assert.equal(api.get().recording, true);
});

test("the 5 MB safety threshold rotates GPS-only sessions below the hard limit", async () => {
  const {api, writes, pending} = makeRotationHarness();
  const safeThreshold=Math.floor(5*1024*1024*0.9);
  const point = {timestamp: "gps-only", lat: 1, lon: 2};
  const rowBytes = api.estimatedUploadRowBytes(api.uploadTrackRecord(point));
  api.set({
    sessionPacketEstimateCount: 0,
    sessionUploadEstimatedBytes: safeThreshold-rowBytes
  });

  await api.enqueueRecordingObservation("track", point);
  await waitForRotation(api);

  assert.equal(writes[0].kind, "track");
  assert.equal(writes[0].session, "Receiver-RX_2026-11-27T09:00:00.000Z");
  assert.deepEqual(pending, ["Receiver-RX_2026-11-27T09:00:00.000Z"]);
  assert.equal(api.get().sessionPacketEstimateCount, 0);
  assert.ok(api.get().sessionUploadEstimatedBytes < 5*1024*1024);
});

test("GPS track observations use the real IndexedDB writer and count only successful writes", async () => {
  const {api,writes,context}=makeRotationHarness();
  const point={timestamp:"gps-track",lat:43.1,lon:-79.2};
  await api.enqueueRecordingObservation("track",point);

  assert.equal(writes.length,1);
  assert.equal(writes[0].kind,"track");
  assert.equal(writes[0].session,"Receiver-RX_2026-11-27T09:00:00.000Z");
  assert.equal(context.trackCount,1);

  const failed=makeRotationHarness({
    byteLimit:1,
    saveTrackPoint:async()=>{throw new Error("IndexedDB write failed");}
  });
  await failed.api.enqueueRecordingObservation("track",point);
  await waitForRotation(failed.api);
  assert.equal(failed.context.trackCount,0);
  assert.deepEqual(failed.pending,[],"failed GPS writes do not complete or queue the session");
});

test("observations arriving during session creation drain into the new session before stop completes", async () => {
  let releaseSessionCreation;
  let createdSession;
  let api;
  const {writes,pending,context,...rest}=makeRotationHarness({
    saveCurrentSession:async id=>{
      if(id==="Receiver-RX_2026-11-27T10:00:00.000Z") {
        createdSession=id;
        await new Promise(resolve=>{releaseSessionCreation=resolve;});
      }
    }
  });
  api=rest.api;
  api.set({sessionPacketEstimateCount:499});
  await api.enqueueRecordingObservation("packet",{timestamp:"threshold"});
  for(let i=0;i<20&&!releaseSessionCreation;i++) {
    await new Promise(resolve=>setImmediate(resolve));
  }
  assert.equal(typeof releaseSessionCreation,"function");
  api.enqueueRecordingObservation("track",{timestamp:"queued-gps"});
  api.enqueueRecordingObservation("packet",{timestamp:"queued-ble"});
  api.set({recording:false});
  releaseSessionCreation();
  await waitForRotation(api);

  assert.equal(createdSession,"Receiver-RX_2026-11-27T10:00:00.000Z");
  assert.deepEqual(writes.map(row=>[row.kind,row.timestamp,row.session]),[
    ["packet","threshold","Receiver-RX_2026-11-27T09:00:00.000Z"],
    ["track","queued-gps",createdSession],
    ["packet","queued-ble",createdSession]
  ]);
  assert.deepEqual(pending,[
    "Receiver-RX_2026-11-27T09:00:00.000Z",
    createdSession
  ]);
  assert.equal(context.rotationObservationBuffer.length,0);
});

test("session IDs remain unique when consecutive rotations use the same millisecond", async () => {
  const {api}=makeRotationHarness({dates:[
    "2026-11-27T10:00:00.000Z",
    "2026-11-27T10:00:00.000Z"
  ]});
  const first=await api.createRecordingSession("Receiver RX");
  const second=await api.createRecordingSession("Receiver RX");
  assert.notEqual(first,second);
  assert.equal(Date.parse(second.slice(second.indexOf("_")+1))-
    Date.parse(first.slice(first.indexOf("_")+1)),1);
});

test("rotation waits for outstanding writes and stop finalizes buffered observations", async () => {
  const releases=[];
  let writeNumber=0;
  const {api, writes, pending} = makeRotationHarness({
    savePacket: async () => {
      if(writeNumber<2) await new Promise(resolve=>releases[writeNumber++]=resolve);
    }
  });
  api.set({sessionPacketEstimateCount: 498});
  const firstPromise = api.enqueueRecordingObservation("packet", {timestamp: "old-1"});
  const secondPromise = api.enqueueRecordingObservation("packet", {timestamp: "old-2"});
  await Promise.resolve();
  assert.equal(api.get().sessionRotationPending, true);
  api.enqueueRecordingObservation("packet", {timestamp: "buffered"});
  api.set({recording: false});
  assert.deepEqual(writes, [], "completion waits while the old IndexedDB write is outstanding");
  assert.equal(api.get().pendingWrites,2,"both old-session writes are still pending");

  releases[0]();
  await firstPromise;
  assert.deepEqual(pending,[],"rotation waits for every outstanding write");
  releases[1]();
  await secondPromise;
  await waitForRotation(api);

  assert.deepEqual(writes.map(item => item.session), [
    "Receiver-RX_2026-11-27T09:00:00.000Z",
    "Receiver-RX_2026-11-27T09:00:00.000Z",
    "Receiver-RX_2026-11-27T10:00:00.000Z"
  ]);
  assert.deepEqual(pending, [
    "Receiver-RX_2026-11-27T09:00:00.000Z",
    "Receiver-RX_2026-11-27T10:00:00.000Z"
  ]);
  assert.equal(api.get().recording, false);
});

test("Stop Recording automatically uploads the final session after a rotated session", async () => {
  const {api,context}=makeRotationHarness({integratedSync:true});
  const uploads=[];
  context.syncState=message=>{context.syncStatus=message;};
  context.attemptSessionUpload=async id=>{
    assert.equal(api.activeSession(id),false);
    uploads.push(id);
    context.pendingMarkers.delete(id);
    return {status:"Verified"};
  };
  api.set({sessionPacketEstimateCount:499});
  await api.enqueueRecordingObservation("packet",{timestamp:"rotation"});
  await waitForRotation(api);
  for(let i=0;i<30&&uploads.length<1;i++) {
    await new Promise(resolve=>setImmediate(resolve));
  }
  const rotatedId="Receiver-RX_2026-11-27T09:00:00.000Z";
  assert.deepEqual(uploads,[rotatedId]);

  const finalId=api.get().sessionId;
  await api.enqueueRecordingObservation("track",{timestamp:"final-gps"});
  await api.stopAndSync();

  assert.deepEqual(uploads,[rotatedId,finalId],
    JSON.stringify({status:context.syncStatus,log:context.lastLog,pending:[...context.pendingMarkers]}));
  assert.equal(context.pendingMarkers.size,0);
  assert.equal(api.activeSession(finalId),false);
});

test("Stop Recording queues final-session sync behind an earlier session upload", async () => {
  const {api,context}=makeRotationHarness({integratedSync:true});
  const uploads=[];
  context.syncState=message=>{context.syncStatus=message;};
  let releaseEarlierUpload;
  let signalEarlierUpload;
  const earlierStarted=new Promise(resolve=>{signalEarlierUpload=resolve;});
  context.attemptSessionUpload=async id=>{
    uploads.push(id);
    if(uploads.length===1) {
      signalEarlierUpload();
      await new Promise(resolve=>{releaseEarlierUpload=resolve;});
    }
    context.pendingMarkers.delete(id);
    return {status:"Verified"};
  };
  api.set({sessionPacketEstimateCount:499});
  await api.enqueueRecordingObservation("packet",{timestamp:"rotation"});
  await waitForRotation(api);
  await earlierStarted;

  const finalId=api.get().sessionId;
  await api.enqueueRecordingObservation("track",{timestamp:"final-gps"});
  await api.stopAndSync();
  assert.deepEqual(uploads,["Receiver-RX_2026-11-27T09:00:00.000Z"]);

  releaseEarlierUpload();
  // The queued sync is scheduled with setTimeout(0); yielding only via
  // setImmediate can starve timers under some Node versions.
  for(let i=0;i<50&&uploads.length<2;i++) {
    await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.deepEqual(uploads,[
    "Receiver-RX_2026-11-27T09:00:00.000Z",
    finalId
  ],JSON.stringify({status:context.syncStatus,log:context.lastLog,pending:[...context.pendingMarkers],queued:api.get().syncQueued}));
  assert.equal(context.pendingMarkers.size,0);
});

test("manual stop and rotation keep an incomplete current session unavailable for upload", () => {
  const {api} = makeRotationHarness();
  api.set({
    recording: false,
    completedSession: false,
    packetCount: 10,
    recordingStopBusy: true,
    sessionRotationPending: false
  });
  assert.equal(api.activeSession(api.get().sessionId), true);

  api.set({recordingStopBusy: false, sessionRotationPending: true});
  assert.equal(api.activeSession(api.get().sessionId), true);
});

test("recording can start and accept packets while automatic sync is uploading", async () => {
  const {api, writes, context} = makeRotationHarness();
  let releaseUpload;
  const upload = new Promise(resolve => { releaseUpload = resolve; });
  context.pendingIds = async () => ["previous-session"];
  context.refreshPending = async () => ["previous-session"];
  context.fetchServerSessions = async () => [];
  context.dbGet = async () => null;
  context.attemptSessionUpload = async () => {
    context.managerUploadAutomatic = true;
    await upload;
    return {status: "Verified"};
  };
  context.recording = false;
  context.syncUrl = "https://map.example";

  const syncing = runInNewContext(`(${pendingSync})`, context)();
  for (let i=0; i<10&&!context.managerUploadAutomatic; i++) {
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.equal(context.managerUploadAutomatic, true);
  api.startRecord();
  assert.equal(api.get().recordingStartPending, true);

  context.recording = true;
  await api.enqueueRecordingObservation("packet", {timestamp: "during-upload"});
  assert.equal(writes.length, 1);
  assert.equal(context.syncBusy, true);

  releaseUpload();
  await syncing;
});

test("failed automatic uploads retain pending IDs and can be retried", async () => {
  const {api, context} = makeRotationHarness();
  const id = "Receiver-RX_2026-11-27T09:00:00.000Z";
  context.recording = false;
  context.completedSession = true;
  let attempts = 0;
  const syncMessages = [];
  context.syncState = message => syncMessages.push(message);
  context.log = message => syncMessages.push(message);
  context.pendingIds = async () => [id];
  context.refreshPending = async () => [id];
  context.fetchServerSessions = async () => [];
  context.dbGet = async () => null;
  context.attemptSessionUpload = async sessionId => {
    assert.equal(sessionId, id);
    attempts++;
    if (attempts === 1) throw new Error("offline");
    return {status: "Verified"};
  };

  const retryPending = runInNewContext(`(${pendingSync})`, context);
  await retryPending();
  assert.equal(attempts, 1, syncMessages.join("; "));
  await retryPending();
  assert.equal(attempts, 2);
});

test("the final serialized upload is rejected above 5 MB", async () => {
  let requests=0;
  const context={
    MAX_SESSION_UPLOAD_BYTES:5*1024*1024,
    uploadToken:"token",
    uploadPayload:()=>({observation:"x".repeat(5*1024*1024)}),
    surveyMetadataForUpload:async()=>null,
    probesForSession:async()=>[],
    utf8ByteLength:value=>new TextEncoder().encode(value).length,
    fetch:async()=>{requests++;return {ok:true,json:async()=>({status:"saved"})};}
  };
  const send=runInNewContext(`(${postSession})`,context);
  await assert.rejects(
    send("Receiver-RX_2026-11-27T10:00:00.000Z",[],[],"https://map.example"),
    /exceeds the 5 MB server limit/
  );
  assert.equal(requests,0);
});

test("D1 keeps one survey ID across rotated upload segments", async () => {
  const {api, surveyRecords} = makeRotationHarness();
  const originalSurvey = api.get().surveyId;
  const originalSession = api.get().sessionId;
  await api.createRecordingSession("Receiver RX");
  const secondSession = api.get().sessionId;
  await api.createRecordingSession("Receiver RX");
  const thirdSession = api.get().sessionId;

  assert.notEqual(originalSession, secondSession);
  assert.notEqual(secondSession, thirdSession);
  assert.equal(api.get().surveyId, originalSurvey);
  assert.equal(api.get().surveySegmentIndex, 2);
  assert.equal(surveyRecords.get(secondSession).survey_id, originalSurvey);
  assert.equal(surveyRecords.get(secondSession).segment_index, 1);
  assert.equal(surveyRecords.get(thirdSession).segment_index, 2);
  assert.equal(surveyRecords.get(thirdSession).antenna_gain_dbi, 3);
  assert.equal(surveyRecords.get(thirdSession).antenna_profile_basis,
    "agreed_standard_not_device_verified");
});

test("D1 starts a new survey only for a new recording", async () => {
  const {api, surveyRecords} = makeRotationHarness();
  const previousSurvey = api.get().surveyId;
  await api.createRecordingSession("Receiver RX", true);
  const newSurvey = api.get().surveyId;
  assert.notEqual(newSurvey, previousSurvey);
  assert.equal(newSurvey, api.get().sessionId);
  assert.equal(api.get().surveySegmentIndex, 0);
  assert.equal(surveyRecords.get(newSurvey).segment_index, 0);
});

test("D1 refuses to activate a segment when survey metadata cannot be saved", async () => {
  const {api, context} = makeRotationHarness();
  const previous = api.get().sessionId;
  const previousSurvey = api.get().surveyId;
  const originalPut = context.dbPut;
  context.dbPut = async (store, value) => {
    if (store === "meta" && value.key.startsWith("survey:"))
      throw new Error("storage full");
    return originalPut(store, value);
  };
  await assert.rejects(api.createRecordingSession("Receiver RX"),
    /storage full/);
  assert.equal(api.get().sessionId, previous);
  assert.equal(api.get().surveyId, previousSurvey);
});

test("a failed rotation keeps buffered packets and does not break the next recording", async () => {
  let fail=true;
  let api;
  const h=makeRotationHarness({saveCurrentSession:async()=>{
    if(!fail) return;
    api.enqueueRecordingObservation("packet",{timestamp:"buffered"});
    throw new Error("storage hiccup");
  }});
  api=h.api;
  api.set({sessionPacketEstimateCount:499});
  await api.enqueueRecordingObservation("packet",{timestamp:"threshold"});
  await waitForRotation(api);
  assert.equal(api.get().recording,false);
  assert.equal(api.get().sessionRotationPending,false);
  assert.equal(api.get().rotationObservationBuffer.length,0);
  assert.deepEqual(h.writes.map(row=>row.timestamp),["threshold","buffered"]);

  fail=false;
  await api.createRecordingSession("Receiver RX",true);
  api.set({recording:true});
  await api.enqueueRecordingObservation("packet",{timestamp:"next recording"});
  assert.equal(h.writes.at(-1).timestamp,"next recording");
});

test("one rejected session does not block the sessions queued after it", async () => {
  const {api,context}=makeRotationHarness({integratedSync:true});
  const tried=[];
  ["bad","good-1","good-2"].forEach(id=>context.pendingMarkers.add(id));
  context.attemptSessionUpload=async id=>{
    tried.push(id);
    if(id==="bad") throw new Error("HTTP 400");
    context.pendingMarkers.delete(id);
    return {status:"Verified"};
  };
  await api.syncPending();
  assert.deepEqual(tried,["bad","good-1","good-2"]);
  assert.deepEqual([...context.pendingMarkers],["bad"]);
});

test("a refused token or lost connection stops the sync run at once", async () => {
  for(const error of [new Error("HTTP 401"),Object.assign(new Error("offline"),{name:"TypeError"})]) {
    const {api,context}=makeRotationHarness({integratedSync:true});
    const tried=[];
    ["one","two"].forEach(id=>context.pendingMarkers.add(id));
    context.attemptSessionUpload=async id=>{tried.push(id);throw error;};
    await api.syncPending();
    assert.deepEqual(tried,["one"]);
  }
});

test("a full 500-session server list does not stop automatic uploads", async () => {
  const {api,context}=makeRotationHarness({integratedSync:true});
  const tried=[];
  context.pendingMarkers.add("new");
  context.fetchServerSessions=async()=>Array.from({length:500},(_,i)=>({id:"s"+i}));
  context.attemptSessionUpload=async id=>{tried.push(id);return {status:"Verified"};};
  await api.syncPending();
  assert.deepEqual(tried,["new"]);
});
