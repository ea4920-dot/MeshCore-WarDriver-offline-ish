"use strict";
const {readFileSync} = require("node:fs");
const {runInNewContext} = require("node:vm");
const {test} = require("node:test");
const assert = require("node:assert/strict");
const html = readFileSync(new URL("../index.html", `file://${__filename}`), "utf8");
function extract(startText,endText) {
  const start=html.indexOf(startText), end=html.indexOf(endText,start);
  assert.ok(start>=0 && end>start,`Missing ${startText}`);
  return html.slice(start,end);
}
const functions=extract("function recordRecordingQualityTransition(","\n/* Active wardriving */");
const gpsStatus=extract("function updateRecordingGPSStatus(","\nfunction startGPS()");
const disconnect=extract("function onDisconnect(", "\nfunction onBLE(");
const uploadRecords=extract("function uploadPacketRecord(","\nfunction emptyUploadPayloadBytes(");
const uploadPayload=extract("function uploadPayload(","\nasync function postSession(");

function harness() {
  const saved=new Map(), logs=[];
  const context={
    recording:true, db:{}, surveyId:"survey-one", sessionId:"segment-one",
    surveySegmentIndex:0, recordingQualityState:{gps:true,bluetooth:true},
    recordingQualitySequence:0, recordingQualityWrites:new Set(),
    Date, Promise, log:message=>logs.push(message),
    dbPut:async (_store,row)=>{saved.set(row.key,row.value);},
    $:()=>({textContent:"",className:""}),
    hasFreshGPSFix:()=>context.fresh,
    fresh:true, recordingStartPending:false,recordingStartBusy:false,
    rxChar:{},finishActiveProbe:()=>{},reconnectEnabled:false,updateButtons:()=>{},
    device:{gatt:{connected:true}}
  };
  const api=runInNewContext(`${functions}\n${gpsStatus}\n${disconnect};
    ({recordRecordingQualityTransition,waitForRecordingQualityWrites,
      recordingQualityEventsForSession,updateRecordingGPSStatus,onDisconnect})`,context);
  return {context,api,saved,logs};
}

test("D1 records one GPS outage and one recovery, not one event per timer tick",async()=>{
  const {context,api,saved}=harness();
  context.fresh=false;
  api.updateRecordingGPSStatus(1765000000000);
  api.updateRecordingGPSStatus(1765000001000);
  context.fresh=true;
  api.updateRecordingGPSStatus(1765000002000);
  await api.waitForRecordingQualityWrites();
  const events=[...saved.values()];
  assert.deepEqual(events.map(e=>e.status),["unavailable","restored"]);
  assert.deepEqual(events.map(e=>e.kind),["gps","gps"]);
  assert.ok(events.every(e=>e.survey_id==="survey-one"));
  assert.ok(events.every(e=>e.timing_basis==="detected_at_not_exact_outage_start"));
});

test("D1 logs Bluetooth disconnect and recovery without radio commands",async()=>{
  const {context,api,saved}=harness();
  api.onDisconnect();
  api.onDisconnect();
  api.recordRecordingQualityTransition("bluetooth",true,1765000002000);
  await api.waitForRecordingQualityWrites();
  assert.deepEqual([...saved.values()].map(e=>[e.kind,e.status]),[
    ["bluetooth","unavailable"],["bluetooth","restored"]
  ]);
  assert.equal(context.rxChar,null);
});

test("D1 records initial Bluetooth unavailability but no initial healthy event",async()=>{
  const {context,api,saved}=harness();
  context.recordingQualityState={gps:true,bluetooth:null};
  api.recordRecordingQualityTransition("bluetooth",true,1765000000000);
  assert.equal(saved.size,0);
  context.recordingQualityState.bluetooth=null;
  api.recordRecordingQualityTransition("bluetooth",false,1765000001000);
  await api.waitForRecordingQualityWrites();
  assert.deepEqual([...saved.values()].map(e=>e.status),["unavailable"]);
});

test("D1 ignores quality changes outside recording",async()=>{
  const {context,api,saved}=harness();
  context.recording=false;
  api.recordRecordingQualityTransition("gps",false);
  api.onDisconnect();
  await api.waitForRecordingQualityWrites();
  assert.equal(saved.size,0);
});

test("D1 metadata write failure is logged and does not stop passive recording",async()=>{
  const {context,api,logs}=harness();
  context.dbPut=async()=>{throw Error("quota exceeded");};
  api.recordRecordingQualityTransition("gps",false);
  await api.waitForRecordingQualityWrites();
  assert.equal(context.recording,true);
  assert.ok(logs.some(x=>x.includes("quota exceeded")));
});

test("D1 event attribution follows current segment across rotation",async()=>{
  const {context,api,saved}=harness();
  api.recordRecordingQualityTransition("gps",false,1765000000000);
  context.sessionId="segment-two";
  context.surveySegmentIndex=1;
  api.recordRecordingQualityTransition("gps",true,1765000001000);
  await api.waitForRecordingQualityWrites();
  const events=[...saved.values()];
  assert.deepEqual(events.map(e=>e.session_id),["segment-one","segment-two"]);
  assert.deepEqual(events.map(e=>e.segment_index),[0,1]);
  assert.ok(events.every(e=>e.survey_id==="survey-one"));
});

test("D1 passive route evidence remains in local packet and raw uploaded data",()=>{
  const api=runInNewContext(`${uploadRecords}\n${uploadPayload};({uploadPayload})`);
  const packet={session:"s",payload_hex:"ab cd",route_type:1,
    route_hash_width:2,route_hops:[123],route_candidates:["x"],
    rssi:-112,snr:-7,evidence_class:"likely",likely_last_hop_key:"key"};
  const body=api.uploadPayload("s",[packet],[]);
  assert.deepEqual(Array.from(body.packets[0].route_hops),[123]);
  assert.equal(body.packets[0].payload_hex,"ab cd");
  assert.equal(body.packets[0].evidence_class,undefined);
  assert.equal(body.packets[0].route_candidates,undefined,"the server derives these from payload_hex");
  assert.equal(body.packets[0].likely_last_hop_key,undefined);
  assert.deepEqual(Object.keys(body),["session_id","source","packets","track"]);
});

test("D1 exposes local quality events via existing GeoJSON export, not upload",()=>{
  assert.match(html,/if \(kind === "geo"\) \{\s*recordingEvents\.push\(/);
  assert.match(html,/recording_events: recordingEvents/);
  assert.match(html,/qualityTransitions:qualityCounts\.get\(id\)\|\|0/);
  assert.doesNotMatch(uploadPayload,/recording_events/);
  // Active mode, off by default, is the only code that may send to the radio.
  const active=extract("/* Active wardriving */","/* Bluetooth */");
  assert.equal(html.match(/\.writeValue(?:WithResponse|WithoutResponse)?\s*\(/g).length,1);
  assert.match(active,/txChar\.writeValueWithResponse\(activeRequestFrame\(tag\)\)/);
});


test("D1 retrieves only the requested segment's quality events",async()=>{
  const {context,api,saved}=harness();
  api.recordRecordingQualityTransition("gps",false,1765000000000);
  context.sessionId="segment-two";
  api.recordRecordingQualityTransition("gps",true,1765000001000);
  await api.waitForRecordingQualityWrites();
  context.db={transaction:()=>({objectStore:()=>({getAll:()=>{
    const request={};
    queueMicrotask(()=>{request.result=[...saved].map(([key,value])=>({key,value}));request.onsuccess();});
    return request;
  }})})};
  const first=await api.recordingQualityEventsForSession("segment-one");
  const second=await api.recordingQualityEventsForSession("segment-two");
  assert.equal(first.length,1);
  assert.equal(first[0].status,"unavailable");
  assert.equal(second.length,1);
  assert.equal(second[0].status,"restored");
});
