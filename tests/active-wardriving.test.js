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
const source = extract("/* Active wardriving */", "/* Bluetooth */");
const plain = value => JSON.parse(JSON.stringify(value));

const KEY = "a1b2c3d4e5f60718";
const START = Date.parse("2026-12-31T12:00:00Z");

function harness({storage = {}, on = true} = {}) {
  const elements = {}, saved = [], sent = [], logs = [], timers = [];
  const state = {now: START};
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [state.now])); }
    static now() { return state.now; }
  }
  const element = () => ({textContent: "", className: "", dataset: {}, children: [],
    setAttribute(k, v) { this[k] = v; }, append(...c) { this.children.push(...c); },
    replaceChildren(...c) { this.children = c; }});
  const context = {
    console, Math, Promise, Uint8Array, Array, Error, Number, Date: Clock,
    $: id => (elements[id] ||= element()),
    document: {createElement: element},
    crypto: {getRandomValues: a => { a.set([1, 2, 3, 4 + sent.length]); return a; }},
    log: message => logs.push(message),
    readLocalStorage: key => storage[key] ?? null,
    writeLocalStorage: (key, value) => { storage[key] = value; return true; },
    repeaterPrefixIndexes: new Map([[8, new Map()]]),
    signed8: v => v >= 128 ? v - 256 : v,
    setTimeout: (fn, ms) => { timers.push({fn, ms}); return timers.length; },
    clearTimeout: id => { if (timers[id - 1]) timers[id - 1].cancelled = true; },
    setInterval: () => 0,
    recording: true, ready: true, fresh: true,
    fix: {lat: 51.56, lon: -1.78, accuracy: 5, timestamp: START},
    nodeReady: () => context.ready, hasFreshGPSFix: () => context.fresh,
    distanceKm: (a, b, c, d) => Math.hypot(a - c, (b - d) * .62) * 111.195,
    enqueueRecordingObservation: (kind, point) => { saved.push({kind, point}); return Promise.resolve(); },
    txChar: {writeValueWithResponse: async bytes => { sent.push([...bytes]); }}
  };
  runInNewContext(source + `
    this.api = {activeRequestFrame, decodeDiscoveryReply, activeProbeDue, sendActiveProbe,
      finishActiveProbe, setActiveMode, handleActiveReply, handleActiveCommandResponse,
      isOn: () => activeMode};`, context);
  if (on) context.api.setActiveMode(true);
  const move = metres => { context.fix = {...context.fix, lat: context.fix.lat + metres / 111195}; };
  const wait = ms => { state.now += ms; };
  const runTimers = () => { for (const t of timers.splice(0)) if (!t.cancelled) t.fn(); };
  // Sends a request that the radio confirms with its "OK" frame.
  const ask = async () => {
    await context.api.sendActiveProbe();
    context.api.handleActiveCommandResponse(Uint8Array.from([0]));
  };
  return {ask, context, api: context.api, elements, saved, sent, logs, storage, state, move, wait, runTimers};
}

function reply(tag = [1, 2, 3, 4], snrByte = 0x14) {
  return Uint8Array.from([0x2e, 0, 0x92, snrByte, ...tag, ...Buffer.from(KEY, "hex")]);
}

test("the request is one hop, for repeaters, asking for short IDs", async () => {
  const h = harness();
  assert.deepEqual([...h.api.activeRequestFrame(Uint8Array.from([1, 2, 3, 4]))],
    [55, 0x81, 0x04, 1, 2, 3, 4]);
  await h.api.sendActiveProbe();
  assert.deepEqual(h.sent, [[55, 0x81, 0x04, 1, 2, 3, 4]]);
});

test("active is off until switched on, and is remembered on this phone", () => {
  const h = harness({on: false});
  assert.equal(h.api.isOn(), false);
  assert.equal(h.api.activeProbeDue(), false);
  h.api.setActiveMode(true);
  assert.equal(h.api.activeProbeDue(), true);
  assert.equal(harness({storage: h.storage, on: false}).api.isOn(), true);
  h.api.setActiveMode(false);
  assert.equal(harness({storage: h.storage, on: false}).api.isOn(), false);
});

test("asks at most once a minute and only after moving 100 m", async () => {
  const h = harness();
  await h.ask();
  h.runTimers();
  h.move(500); h.wait(59000);
  assert.equal(h.api.activeProbeDue(), false, "too soon");
  h.wait(11000);
  assert.equal(h.api.activeProbeDue(), true);
  h.move(-450);
  assert.equal(h.api.activeProbeDue(), false, "parked");
});

test("switching off and on does not get round the limit", async () => {
  const h = harness();
  await h.ask();
  h.api.setActiveMode(false); h.api.setActiveMode(true); h.move(500);
  assert.equal(h.api.activeProbeDue(), false);
});

test("never asks when not recording, not connected or without a GPS fix", () => {
  for (const name of ["recording", "ready", "fresh"]) {
    const h = harness();
    h.context[name] = false;
    assert.equal(h.api.activeProbeDue(), false, name);
  }
});

test("a reply says who heard us and how well, once per repeater", async () => {
  const h = harness();
  await h.ask();
  h.move(80);
  h.api.handleActiveReply(reply(undefined, 0xf6), -101, -3.25);
  h.api.handleActiveReply(reply(undefined, 0xf6), -101, -3.25);
  h.runTimers();
  assert.deepEqual(plain(h.saved), [{kind: "probe", point: {
    tag: "01020304", timestamp: "2026-12-31T12:00:00.000Z",
    lat: 51.56, lon: -1.78, accuracy_m: 5,
    replies: [{key_prefix: KEY, uplink_snr: -2.5, snr: -3.25, rssi: -101}]}}]);
});

test("the result names the repeater that heard us best", async () => {
  const h = harness();
  await h.ask();
  h.api.handleActiveReply(reply(), -54, 12.25);
  h.runTimers();
  // Not in this phone's list: show the start of its ID, as the map does.
  assert.equal(h.elements.activeStatus.textContent, "A1B2C3D4 heard you");

  const two = harness();
  two.context.repeaterPrefixIndexes.get(8).set(KEY, [{key: KEY, name: "Hill"}]);
  await two.ask();
  const weaker = reply(undefined, 0xf6);
  weaker[8] = 0xff;
  two.api.handleActiveReply(weaker, -110, -5);
  two.api.handleActiveReply(reply(), -54, 12.25);
  two.runTimers();
  assert.equal(two.elements.activeStatus.textContent, "Hill + 1 more heard you");
});

test("the counter, last result and full list are kept up to date", async () => {
  const h = harness();
  h.context.repeaterPrefixIndexes.get(8).set(KEY, [{key: KEY, name: "Hill"}]);
  const el = h.elements;
  assert.equal(el.activeCount.textContent, "0/0");
  await h.ask();
  const weaker = reply(undefined, 0xf6);
  weaker[8] = 0xff;
  h.api.handleActiveReply(weaker, -110, -5);
  h.api.handleActiveReply(reply(), -54, 12.25);
  h.runTimers();
  assert.equal(el.activeLine.dataset.heard, "true");
  h.context.crypto.getRandomValues = a => { a.set([7, 7, 7, 7]); return a; };
  await h.ask();
  h.runTimers();
  assert.equal(el.activeCount.textContent, "1/2");
  assert.equal(el.activeTotals.textContent, "1 of 2 answered");
  assert.equal(el.activeLine.dataset.heard, "false");
  const rows = el.activeChecks.children;
  assert.deepEqual(rows.map(r => r.children[2].textContent),
    ["No answer", "Hill heard you at 5 dB, FFB2C3D4 heard you at -2.5 dB"]);
  assert.deepEqual(rows.map(r => r.dataset.heard), ["false", "true"]);
  h.api.setActiveMode(false);
  assert.equal(el.activeStatus.textContent, "Active is off");
  assert.equal(el.activeCount.textContent, "1/2", "the count stays");
});

test("a reply is labelled as one, even from a repeater not in the list", () => {
  const context = {repeaterDirectory: new Map()};
  runInNewContext(extract("function routeLabel(", "\nfunction drawPacket(") +
    "\nthis.routeLabel = routeLabel;", context);
  assert.equal(context.routeLabel({evidence_class: "unknown", route_type: 2, route_hops: [],
    last_hop_hash: KEY}), "Unknown: reply from repeater A1B2C3D4, not in your list");
  assert.match(context.routeLabel({evidence_class: "unknown", route_type: 2, route_hops: [],
    last_hop_hash: null}), /direct route path/);
});

test("nobody answering in the full wait is saved as no answer", async () => {
  const h = harness();
  await h.ask();
  h.runTimers();
  assert.deepEqual(plain(h.saved[0].point.replies), []);
});

test("a reply to somebody else is not an answer to us", async () => {
  const h = harness();
  await h.ask();
  h.api.handleActiveReply(reply([9, 9, 9, 9]), -90, 5);
  h.runTimers();
  assert.deepEqual(plain(h.saved[0].point.replies), []);
  assert.equal(h.api.decodeDiscoveryReply(reply([9, 9, 9, 9])).keyPrefix, KEY);
});

test("stopping or losing the radio mid-wait is not saved as no answer", async () => {
  const h = harness();
  await h.ask();
  h.api.finishActiveProbe({interrupted: true});
  h.runTimers();
  assert.equal(h.saved.length, 0);
  const lost = harness();
  await lost.ask();
  lost.context.ready = false;
  lost.runTimers();
  assert.equal(lost.saved.length, 0);
});

test("an answer that already came is kept when stopping mid-wait", async () => {
  const h = harness();
  await h.ask();
  h.api.handleActiveReply(reply(), -90, 5);
  h.api.finishActiveProbe({interrupted: true});
  assert.equal(h.saved.length, 1);
});

test("a radio that does not know the request turns active off and says why", async () => {
  const h = harness();
  await h.api.sendActiveProbe();
  h.api.handleActiveCommandResponse(Uint8Array.from([1, 1]));
  h.runTimers();
  assert.equal(h.api.isOn(), false);
  assert.equal(h.saved.length, 0);
  assert.match(h.elements.activeStatus.textContent, /firmware/i);
});

test("a busy radio skips one request and stays on", async () => {
  const h = harness();
  await h.api.sendActiveProbe();
  h.api.handleActiveCommandResponse(Uint8Array.from([1, 3]));
  h.runTimers();
  assert.equal(h.api.isOn(), true);
  assert.equal(h.saved.length, 0);
});

test("a failed Bluetooth write is not saved as no answer", async () => {
  const h = harness();
  h.context.txChar = {writeValueWithResponse: async () => { throw new Error("GATT busy"); }};
  await h.api.sendActiveProbe();
  h.runTimers();
  assert.equal(h.saved.length, 0);
  assert.equal(h.api.isOn(), true);
});

test("silence is not saved when the radio never confirmed sending", async () => {
  const h = harness();
  await h.api.sendActiveProbe();
  h.runTimers();
  assert.equal(h.saved.length, 0);
});

test("requests, cut-short replies and relayed packets are not replies", () => {
  const {api} = harness();
  assert.equal(api.decodeDiscoveryReply(Uint8Array.from([0x2e, 0, 0x81, 4, 1, 2, 3, 4])), null);
  assert.equal(api.decodeDiscoveryReply(reply().slice(0, 15)), null);
  assert.equal(api.decodeDiscoveryReply(Uint8Array.from([0x2e, 1, ...reply().slice(1)])), null);
});

test("uploads carry probes in the map server's shape, and only when there are some", () => {
  const context = {};
  runInNewContext(extract("function uploadPacketRecord(", "\nfunction emptyUploadPayloadBytes(") +
    extract("function uploadPayload(", "\nasync function postSession(") +
    "\nthis.uploadPayload = uploadPayload;", context);
  assert.deepEqual(Object.keys(context.uploadPayload("s", [], [])),
    ["session_id", "source", "packets", "track"]);
  const point = {session: "s", tag: "01020304", timestamp: "t", lat: 1, lon: 2, accuracy_m: 3,
    replies: [{key_prefix: KEY, uplink_snr: 5, snr: 1, rssi: -90}]};
  const body = plain(context.uploadPayload("s", [], [], null, [point]));
  const {session, ...expected} = point;
  assert.deepEqual(body.probes, [expected]);
});

test("a probe finished while the segment rotates goes into the new segment, once", async () => {
  const puts = [];
  const context = {
    Promise, TextEncoder, Math, JSON, Error, console,
    recording: true, sessionRotationPending: true, sessionRotationPromise: null,
    rotationObservationBuffer: [], sessionId: "old", sessionUploadEstimatedBytes: 0,
    sessionPacketEstimateCount: 0, MAX_SESSION_PACKETS: 500, SESSION_UPLOAD_SAFETY_BYTES: 1e9,
    writeJobs: new Set(), recordingWriteFailures: new Map(), log() {}, stopRecord() {},
    dbPut: async (store, row) => { puts.push(plain({store, row})); }
  };
  runInNewContext(extract("function trackWrite(", "\nasync function rotateRecordingSessions(") +
    "\nthis.enqueue = enqueueRecordingObservation; this.buffer = rotationObservationBuffer;", context);
  await context.enqueue("probe", {tag: "01020304", replies: []});
  assert.equal(puts.length, 0);
  context.sessionId = "new";
  context.sessionRotationPending = false;
  for (const {kind, point} of context.buffer.splice(0)) await context.enqueue(kind, point, true);
  assert.deepEqual(puts, [{store: "meta", row: {key: "probe:new:01020304",
    value: {tag: "01020304", replies: [], session: "new"}}}]);
});

test("GPS runs whenever the app is on screen, and while recording even when it is not", () => {
  const calls = [];
  const context = {recording: false, recordingStartPending: false, recordingStartBusy: false,
    document: {visibilityState: "visible"},
    startGPS: () => calls.push("start"), stopGPS: () => calls.push("stop")};
  runInNewContext(extract("function restGPS(", "\nfunction stopGPS(") + "\nthis.restGPS = restGPS;", context);
  context.restGPS();
  context.document.visibilityState = "hidden";
  context.restGPS();
  for (const name of ["recording", "recordingStartPending", "recordingStartBusy"]) {
    context[name] = true;
    context.restGPS();
    context[name] = false;
  }
  assert.deepEqual(calls, ["start", "stop"]);
});
