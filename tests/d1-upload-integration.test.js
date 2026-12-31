"use strict";

const {readFileSync} = require("node:fs");
const {runInNewContext} = require("node:vm");
const {test} = require("node:test");
const assert = require("node:assert/strict");

const html = readFileSync(new URL("../index.html", `file://${__filename}`), "utf8");
function extract(startText, endText) {
  const start = html.indexOf(startText);
  const end = html.indexOf(endText, start);
  assert.ok(start >= 0 && end > start, `Missing ${startText}`);
  return html.slice(start, end);
}
const helpers = extract("function uploadPacketRecord(", "\nfunction emptyUploadPayloadBytes(");
const send = extract("// D1: upload metadata belongs", "\nasync function finishPostWithVerification(");

function harness(records = new Map(), probes = []) {
  const calls = [];
  const context = {
    probesForSession: async () => probes,
    dbGet: async (_store, key) => records.has(key) ? {value:records.get(key)} : null,
    MAX_SESSION_UPLOAD_BYTES: 5 * 1024 * 1024,
    TextEncoder,
    uploadToken: "local-test-token",
    serverBase: () => "https://map.example",
    networkTimeoutSignal: () => undefined,
    utf8ByteLength: value => new TextEncoder().encode(value).length,
    fetch: async (url, options) => {
      calls.push({url, options, body:JSON.parse(options.body)});
      return {ok:true, json:async () => ({status:"saved"})};
    }
  };
  const api=runInNewContext(`${helpers}\n${send};({uploadPayload,postSession,surveyMetadataForUpload})`,context);
  return {api,calls};
}
const first="Receiver_2026-12-05T10:00:00.000Z";
const second="Receiver_2026-12-05T10:01:00.000Z";
const packet={id:1,session:first,payload_hex:"aabb",rssi:-110,snr:-5,
  lat:51.5,lon:-1.7,route_type:"flood",evidence_class:"likely",likely_last_hop_key:"candidate"};

test("D1 sends the same survey ID for first and rotated segments",async()=>{
  const records=new Map([
    ["survey:"+first,{survey_id:first,segment_index:0,antenna_gain_dbi:3}],
    ["survey:"+second,{survey_id:first,segment_index:1,antenna_gain_dbi:3}]
  ]);
  const {api,calls}=harness(records);
  assert.equal(await api.postSession(first,[packet],[]),"saved");
  assert.equal(await api.postSession(second,[packet],[]),"saved");
  assert.equal(calls.length,2);
  assert.deepEqual(calls.map(call=>call.body.survey_id),[first,first]);
  assert.deepEqual(calls.map(call=>call.body.segment_index),[0,1]);
  assert.deepEqual(calls.map(call=>call.body.antenna_gain_dbi),[3,3]);
  assert.deepEqual(calls.map(call=>call.body.session_id),[first,second]);
  assert.equal(calls[0].body.packets[0].payload_hex,"aabb");
  assert.equal(calls[0].body.packets[0].route_type,"flood");
  assert.equal(calls[0].body.packets[0].evidence_class,undefined);
  assert.equal(calls[0].url,"https://map.example/api/sessions");
  assert.equal(calls[0].options.method,"POST");
});

test("D1 uploads historical sessions with original four fields",async()=>{
  const {api,calls}=harness();
  await api.postSession("historical",[],[]);
  assert.deepEqual(Object.keys(calls[0].body),["session_id","source","packets","track"]);
  assert.equal(calls[0].body.source,"WarDriver-v0.7.8.1");
});

test("D1 pending retry reads metadata for requested segment, not active segment",async()=>{
  const records=new Map([["survey:"+second,{survey_id:first,segment_index:1,antenna_gain_dbi:3}]]);
  const {api,calls}=harness(records);
  await api.postSession(second,[],[]);
  await api.postSession(second,[],[]);
  assert.equal(calls.length,2);
  assert.equal(calls[1].body.survey_id,first);
  assert.equal(calls[1].body.segment_index,1);
});

test("D1 invalid saved metadata fails before any upload",async()=>{
  for(const bad of [
    {survey_id:first,segment_index:0,antenna_gain_dbi:6},
    {survey_id:first,segment_index:1,antenna_gain_dbi:3},
    {survey_id:first,segment_index:-1,antenna_gain_dbi:3},
    {survey_id:first,segment_index:true,antenna_gain_dbi:3},
    {survey_id:"",segment_index:0,antenna_gain_dbi:3}
  ]) {
    const {api,calls}=harness(new Map([["survey:"+first,bad]]));
    await assert.rejects(api.postSession(first,[],[]),/Invalid saved survey metadata/);
    assert.equal(calls.length,0);
  }
});

test("D1 preserves upload size protection including optional metadata",async()=>{
  const {api,calls}=harness(new Map([["survey:"+first,
    {survey_id:first,segment_index:0,antenna_gain_dbi:3}]]));
  const enormous={payload_hex:"a".repeat(5*1024*1024)};
  await assert.rejects(api.postSession(first,[enormous],[]),/5 MB server limit/);
  assert.equal(calls.length,0);
});

test("D1 upload code makes only HTTPS requests and does not send MeshCore commands",()=>{
  assert.match(send,/fetch\(base\+"\/api\/sessions"/);
  assert.doesNotMatch(send,/writeValue|sendCommand|sendPacket|meshcore.*transmit/i);
});

test("active checks upload with their recording",async()=>{
  const probe={session:first,tag:"01020304",timestamp:"2026-12-31T12:00:00.000Z",
    lat:51.5,lon:-1.7,accuracy_m:5,replies:[]};
  const {api,calls}=harness(new Map(),[probe]);
  assert.equal(await api.postSession(first,[packet],[]),"saved");
  const {session,...sent}=probe;
  assert.deepEqual(calls[0].body.probes,[sent]);
});
