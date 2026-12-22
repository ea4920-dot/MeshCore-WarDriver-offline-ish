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

const initSession = extract("async function initSession()", "\nfunction updateCounts()");
const sessionCatalog = extract("async function sessionCatalog()", "\nconst sessionVerification=");
const uploadRecords = extract("function uploadPacketRecord(", "\nfunction emptyUploadPayloadBytes(");
const payload = extract("function uploadPayload(", "\nasync function postSession(");

test("D1 restores a persisted survey ID after reload", async () => {
  const id = "Receiver_2026-12-05T10:00:00.000Z";
  const survey = {survey_id: id, segment_index: 2, antenna_gain_dbi: 3};
  const dbValues = new Map([
    ["current", id],
    ["survey:" + id, survey]
  ]);
  const context = {
    db: null, sessionId: null, surveyId: null, surveySegmentIndex: 0,
    completedSession: false, sessionPacketEstimateCount: 0,
    sessionUploadEstimatedBytes: 0, packetCount: 0, trackCount: 0,
    noGps: 0, currentSessionPackets: [],
    $: () => ({textContent: ""}),
    openDB: async () => ({}),
    dbGet: async (_store, key) => dbValues.has(key) ? {value: dbValues.get(key)} : null,
    dbPut: async (_store, record) => dbValues.set(record.key, record.value),
    dbAll: async () => [],
    estimateUploadPayloadBytes: () => 100,
    updateCounts: () => {},
    refreshPending: async () => {},
    refreshSessionManager: async () => {},
    enrichPacketEvidence: point => point,
    rebuildObservationCounts: () => {},
    drawTrack: () => {},
    renderPacketLayer: () => {},
    addRow: () => {},
    sessionDisplayName: id => id,
    log: () => {},
    installRepeaterDirectory: () => {}
  };
  const api = runInNewContext(`${initSession};({initSession})`, context);
  await api.initSession();
  assert.equal(context.surveyId, id);
  assert.equal(context.surveySegmentIndex, 2);
  assert.equal(context.sessionId, id);
});

test("D1 leaves historical sessions without survey metadata valid", async () => {
  const id = "2026-12-01T10:00:00.000Z";
  const context = {
    db: null, sessionId: null, surveyId: null, surveySegmentIndex: 0,
    completedSession: false, sessionPacketEstimateCount: 0,
    sessionUploadEstimatedBytes: 0, packetCount: 0, trackCount: 0,
    noGps: 0, currentSessionPackets: [],
    $: () => ({textContent: ""}),
    openDB: async () => ({}),
    dbGet: async (_store, key) => key === "current" ? {value: id} : null,
    dbPut: async () => {},
    dbAll: async () => [],
    estimateUploadPayloadBytes: () => 100,
    updateCounts: () => {},
    refreshPending: async () => {},
    refreshSessionManager: async () => {},
    enrichPacketEvidence: point => point,
    rebuildObservationCounts: () => {},
    drawTrack: () => {},
    renderPacketLayer: () => {},
    addRow: () => {},
    sessionDisplayName: id => id,
    log: () => {},
    installRepeaterDirectory: () => {}
  };
  const api = runInNewContext(`${initSession};({initSession})`, context);
  await api.initSession();
  assert.equal(context.sessionId, id);
  assert.equal(context.surveyId, null);
});

test("D1 session catalog associates segments without changing server session IDs", async () => {
  const id = "Receiver_2026-12-05T10:00:00.000Z";
  const survey = "Receiver_2026-12-05T09:59:00.000Z";
  const context = {
    db: {}, sessionId: id,
    dbCountFor: async (store) => store === "packets" ? 500 : 12,
    indexedSessionIds: async store => store === "packets" ? [id] : [],
    compareSessionIds: (a, b) => a.localeCompare(b)
  };
  context.db.transaction = () => ({
    objectStore: () => ({
      getAll: () => {
        const req = {};
        queueMicrotask(() => {
          req.result = [
            {key: "current", value: id},
            {key: "survey:" + id, value: {
              survey_id: survey, segment_index: 1, antenna_gain_dbi: 3
            }}
          ];
          req.onsuccess();
        });
        return req;
      }
    })
  });
  const api = runInNewContext(`${sessionCatalog};({sessionCatalog})`, context);
  const rows = await api.sessionCatalog();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, id);
  assert.equal(rows[0].survey.survey_id, survey);
  assert.equal(rows[0].survey.segment_index, 1);
  assert.equal(rows[0].packets, 500);
});

test("D1 preserves the existing upload payload contract", () => {
  const api = runInNewContext(
    `${uploadRecords}\n${payload};({uploadPayload,uploadPacketRecord})`
  );
  const record = {
    id: 9, session: "segment-1", timestamp: "2026-12-05T10:00:00Z",
    payload_hex: "ab cd", rssi: -110, snr: -5, lat: 51.5, lon: -1.7,
    evidence_class: "likely", likely_last_hop_key: "key"
  };
  const uploaded = api.uploadPacketRecord(record);
  assert.equal(uploaded.session, undefined);
  assert.equal(uploaded.evidence_class, undefined);
  assert.equal(uploaded.likely_last_hop_key, undefined);
  assert.equal(uploaded.payload_hex, "ab cd");
  const result = api.uploadPayload("segment-1", [record], []);
  assert.deepEqual(Object.keys(result), ["session_id", "source", "packets", "track"]);
  assert.equal(result.session_id, "segment-1");
  assert.equal(result.packets[0].payload_hex, "ab cd");
});

test("D1 exports include survey ID and nominal antenna metadata", () => {
  assert.match(html, /exportPackets\.push\(\{\.\.\.enriched, \.\.\.metadata\}\)/);
  assert.match(html, /exportTrack\.push\(\{\.\.\.point, \.\.\.metadata\}\)/);
  assert.match(html, /"survey_id",\s*"segment_index",\s*"antenna_gain_dbi"/);
  assert.match(html, /antenna_profile_basis:"agreed_standard_not_device_verified"/);
});
