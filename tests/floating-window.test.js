"use strict";

const {readFileSync} = require("node:fs");
const {runInNewContext} = require("node:vm");
const {test} = require("node:test");
const assert = require("node:assert/strict");

const html = readFileSync(new URL("../index.html", `file://${__filename}`), "utf8");

function extract(startText, endText) {
  const start = html.indexOf(startText);
  const end = html.indexOf(endText, start);
  assert.ok(start >= 0 && end > start, `Missing slice: ${startText} .. ${endText}`);
  return html.slice(start, end);
}

function makeCanvasContext() {
  const calls = [];
  return {
    calls,
    fillStyle: "", strokeStyle: "", lineWidth: 1, globalAlpha: 1,
    font: "", textAlign: "left", textBaseline: "top",
    fillRect(...a) { calls.push(["fillRect", ...a]); },
    beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, arc() {}, arcTo() {},
    fill() {}, stroke() {}, clip() {}, save() {}, restore() {}, translate() {}, rotate() {},
    setLineDash() {},
    measureText(text) { return {width: String(text).length * 8}; },
    fillText(text, ...rest) { calls.push(["fillText", String(text), ...rest]); }
  };
}

function harness({supported = true, savedMode = null, pipReject = null} = {}) {
  const storage = new Map(savedMode ? [["wardriver_float_mode", savedMode]] : []);
  const elements = {};
  const videoListeners = {};
  const calls = {restGPS: 0, wakeLock: 0, attention: 0, logs: [], stoppedOrder: [], pipEntered: 0, pipExited: 0};
  const timers = new Map();
  let nextTimer = 1;

  const makeEl = (id) => {
    const el = {
      id, textContent: "", hidden: false, disabled: false, className: "", title: "",
      dataset: {}, attributes: {},
      setAttribute(k, v) { this.attributes[k] = String(v); }
    };
    if (id === "pipVideo") {
      el.muted = true;
      el.playsInline = true;
      el.readyState = 2;
      el.videoWidth = 400;
      el.srcObject = null;
      el.playCalls = 0;
      el.pauseCalls = 0;
      el.addEventListener = (type, fn) => { (videoListeners[type] ||= []).push(fn); };
      el.removeEventListener = (type, fn) => {
        if (videoListeners[type]) videoListeners[type] = videoListeners[type].filter(f => f !== fn);
      };
      el.play = async () => { el.playCalls++; };
      el.pause = () => { el.pauseCalls++; };
      el.requestPictureInPicture = async () => {
        if (pipReject) throw pipReject;
        calls.pipEntered++;
        document.pictureInPictureElement = el;
        for (const fn of (videoListeners.enterpictureinpicture || [])) fn();
      };
    }
    return el;
  };

  const $ = id => (elements[id] ||= makeEl(id));
  $("rssi").textContent = "-96 dBm";
  $("snr").textContent = "6.25 dB";
  $("lastHeardName").textContent = "Windrush Hill";
  $("liveLastHop").dataset.evidence = "likely";
  $("activeStatus").textContent = "Windrush heard you";

  const ctx = makeCanvasContext();
  let trackStopped = 0;
  let frameRequests = 0;
  const createdCanvas = {
    width: 0, height: 0,
    getContext: () => ctx,
    captureStream(fps) {
      createdCanvas.capturedFps = fps;
      return {
        getVideoTracks: () => [{
          requestFrame() { frameRequests++; }
        }],
        getTracks: () => [{
          stop() {
            trackStopped++;
            calls.stoppedOrder.push(elements.pipVideo.srcObject === null ? "detached-first" : "still-attached");
          }
        }]
      };
    }
  };

  const document = {
    pictureInPictureEnabled: supported,
    pictureInPictureElement: null,
    documentElement: {dataset: {}},
    createElement: tag => tag === "canvas" ? createdCanvas : makeEl(tag),
    exitPictureInPicture: async () => {
      calls.pipExited++;
      document.pictureInPictureElement = null;
      for (const fn of (videoListeners.leavepictureinpicture || [])) fn();
    }
  };

  const leafControls = [];
  const context = {
    Math, Number, String, Boolean, Array, Set, Map, Promise, Date,
    document, $,
    HTMLVideoElement: supported ? {prototype: {requestPictureInPicture() {}}} : {prototype: {}},
    HTMLCanvasElement: supported ? {prototype: {captureStream() {}}} : {prototype: {}},
    L: {control: opts => ({opts, addTo() { leafControls.push(this); }})},
    map: {},
    readLocalStorage: k => storage.has(k) ? storage.get(k) : null,
    writeLocalStorage: (k, v) => { storage.set(k, String(v)); return true; },
    setInterval: (fn, ms) => { const id = nextTimer++; timers.set(id, {fn, ms, kind: "interval"}); return id; },
    clearInterval: id => { timers.delete(id); },
    setTimeout: (fn, ms) => { const id = nextTimer++; timers.set(id, {fn, ms, kind: "timeout"}); return id; },
    clearTimeout: id => { timers.delete(id); },
    color: rssi => rssi >= -90 ? "#00E599" : rssi >= -110 ? "#FACC15" : rssi >= -120 ? "#F59E0B" : "#EF4444",
    distanceLabel: km => km < 0.05 ? "Here" : km < 0.995 ? Math.round(km * 100) * 10 + " m" : km.toFixed(km < 9.95 ? 1 : 0) + " km",
    hasFreshGPSFix: () => context.gpsFresh,
    nearestRepeater: () => context.nearest,
    facingHeading: () => context.heading,
    nodeReady: () => context.radioConnected,
    connectedReceiverName: () => context.radioName,
    restGPS: () => { calls.restGPS++; },
    updateWakeLock: () => { calls.wakeLock++; },
    showAttention: () => { calls.attention++; },
    log: msg => { calls.logs.push(msg); },
    recording: true,
    recordingStartPending: false,
    radioConnected: true,
    radioName: "MeshCore-Car",
    gpsFresh: true,
    fix: {lat: 51.5, lon: -1.8, accuracy: 5},
    heading: 90,
    turnMap: true,
    rxCount: 14,
    activeMode: true,
    activeAsked: 4,
    activeAnswered: 3,
    nearest: {repeater: {key: "r1", name: "Windrush Hill", lat: 51.51, lon: -1.79}, km: 1.3},
    heardThisRecording: new Set(["r1"]),
    repeaterDirectory: new Map([["r1", {key: "r1", name: "Windrush Hill", lat: 51.51, lon: -1.79}]]),
    currentSessionPackets: [{lat: 51.501, lon: -1.801, rssi: -96}]
  };

  const source = extract("/* Floating window (Picture-in-Picture) */", "\nfunction showHopsPage(");
  runInNewContext(source + `
    this.api = {
      pipSupported, isFloating, floatRadarRangeKm, floatRadarOffset, floatStatusBanner,
      collectFloatSnapshot, drawFloatFrame, setFloatMode, openFloatWindow, closeFloatWindow,
      toggleFloatWindow, initFloatWindow, updateFloatControls,
      getMode: () => floatMode, getNotice: () => floatNotice
    };`, context);

  return {
    context, api: context.api, elements, document, videoListeners, storage, calls, timers, ctx,
    createdCanvas, leafControls,
    getTrackStopped: () => trackStopped,
    getFrameRequests: () => frameRequests
  };
}

test("floating window markup is present with muted inline video and mode setting", () => {
  for (const id of ["floatMap", "floatSettingsPanel", "floatModeRadar", "floatModeTelemetry", "floatToggleBtn", "floatStatus", "pipVideo"]) {
    assert.ok(html.includes(`id="${id}"`), `missing ${id}`);
  }
  assert.match(html, /<video id="pipVideo"[^>]*\bmuted\b[^>]*\bplaysinline\b/);
});

test("radar range auto-scales cleanly to fit the nearest repeater", () => {
  const {floatRadarRangeKm} = harness().api;
  assert.equal(floatRadarRangeKm(null), 5);
  assert.equal(floatRadarRangeKm(0.2), 0.5);
  assert.equal(floatRadarRangeKm(0.7), 1);
  assert.equal(floatRadarRangeKm(1.4), 2);
  assert.equal(floatRadarRangeKm(3.2), 5);
  assert.equal(floatRadarRangeKm(7.5), 10);
  assert.equal(floatRadarRangeKm(15), 20);
  assert.equal(floatRadarRangeKm(35), 50);
  assert.equal(floatRadarRangeKm(80), 50);
});

test("radar projection maps north-up and heading-up offsets accurately", () => {
  const {floatRadarOffset} = harness().api;
  // North-up: target directly north is screen-up (-y), east is screen-right (+x).
  const north = floatRadarOffset(51.5, -1.8, 51.51, -1.8, null);
  assert.ok(Math.abs(north.x) < 0.01 && north.y < -1);
  const east = floatRadarOffset(51.5, -1.8, 51.5, -1.78, null);
  assert.ok(east.x > 1 && Math.abs(east.y) < 0.01);

  // Heading-up driving east (90 deg): east is straight up (-y), north is straight left (-x).
  const aheadEast = floatRadarOffset(51.5, -1.8, 51.5, -1.78, 90);
  assert.ok(Math.abs(aheadEast.x) < 0.01 && aheadEast.y < -1);
  const leftNorth = floatRadarOffset(51.5, -1.8, 51.51, -1.8, 90);
  assert.ok(leftNorth.x < -1 && Math.abs(leftNorth.y) < 0.01);
});

test("status banner reflects recording, warnings and idle states", () => {
  const {floatStatusBanner} = harness().api;
  assert.equal(floatStatusBanner({recording: true, radioConnected: false, gpsFresh: true}).label, "RADIO LOST");
  assert.equal(floatStatusBanner({recording: true, radioConnected: true, gpsFresh: false}).label, "NO GPS · PAUSED");
  const rec = floatStatusBanner({recording: true, radioConnected: true, gpsFresh: true, activeMode: true, fix: {accuracy: 6}});
  assert.equal(rec.tone, "ok");
  assert.equal(rec.label, "RECORDING");
  assert.equal(rec.detail, "GPS 6 m · ACT");
  assert.equal(floatStatusBanner({recording: false, recordingStartPending: true, radioConnected: true}).label, "WAITING FOR GPS");
  assert.equal(floatStatusBanner({recording: false, recordingStartPending: false, radioConnected: true}).label, "READY");
  assert.equal(floatStatusBanner({recording: false, recordingStartPending: false, radioConnected: false}).label, "NOT RECORDING");
});

test("mode setting switches between Mini radar and Telemetry and persists", async () => {
  const h = harness();
  h.api.initFloatWindow();
  assert.equal(h.api.getMode(), "radar");
  assert.equal(h.elements.floatModeSummary.textContent, "Mini radar");
  assert.equal(h.elements.floatModeRadar.attributes["aria-pressed"], "true");
  assert.equal(h.elements.floatModeTelemetry.attributes["aria-pressed"], "false");

  await h.api.openFloatWindow();
  const drawsBefore = h.ctx.calls.length;
  h.api.setFloatMode("telemetry");
  assert.equal(h.api.getMode(), "telemetry");
  assert.equal(h.storage.get("wardriver_float_mode"), "telemetry");
  assert.equal(h.elements.floatModeTelemetry.attributes["aria-pressed"], "true");
  assert.equal(h.elements.floatModeSummary.textContent, "Telemetry · Floating");
  assert.ok(h.ctx.calls.length > drawsBefore, "live floating window redraws immediately");
  const texts = h.ctx.calls.slice(drawsBefore).filter(c => c[0] === "fillText").map(c => c[1]);
  assert.ok(texts.includes("PACKETS") && texts.includes("RSSI") && texts.includes("LAST HEARD"));

  // Restoring saved telemetry preference on next load
  const h2 = harness({savedMode: "telemetry"});
  h2.api.initFloatWindow();
  assert.equal(h2.api.getMode(), "telemetry");
  assert.equal(h2.elements.floatModeSummary.textContent, "Telemetry");
});

test("open and close manage muted stream, timer refresh, pause recovery and safe Android cleanup", async () => {
  const h = harness();
  h.api.initFloatWindow();
  assert.equal(h.leafControls.length, 1, "adds map control when PiP is supported");
  assert.equal(h.elements.floatMap.hidden, false);

  const ok = await h.api.openFloatWindow();
  assert.equal(ok, true);
  assert.equal(h.createdCanvas.capturedFps, 2);
  assert.equal(h.elements.pipVideo.muted, true, "never steals audio focus from Spotify or nav");
  assert.equal(h.elements.floatMap.attributes["aria-pressed"], "true");
  assert.equal(h.elements.floatStatus.textContent, "Floating (Mini radar)");
  assert.ok([...h.timers.values()].some(t => t.kind === "interval" && t.ms === 1000), "uses setInterval heartbeat");

  // Accidental Pause tap inside Android PiP chrome resumes playback
  const playsBefore = h.elements.pipVideo.playCalls;
  for (const fn of h.videoListeners.pause) fn();
  assert.equal(h.elements.pipVideo.playCalls, playsBefore + 1);

  await h.api.closeFloatWindow();
  assert.equal(h.api.isFloating(), false);
  assert.equal(h.elements.floatMap.attributes["aria-pressed"], "false");
  assert.equal(h.elements.floatStatus.textContent, "Ready");
  assert.equal(h.getTrackStopped(), 1);
  assert.deepEqual(h.calls.stoppedOrder, ["detached-first"], "detaches srcObject before stopping tracks");
});

test("blocked PiP reports clear Android Settings hint and unsupported browsers hide the map button", async () => {
  const err = Object.assign(new Error("User denied"), {name: "NotAllowedError"});
  const blocked = harness({pipReject: err});
  blocked.api.initFloatWindow();
  const ok = await blocked.api.openFloatWindow();
  assert.equal(ok, false);
  assert.match(blocked.api.getNotice(), /Picture-in-picture.*Android Settings/i);
  assert.equal(blocked.getTrackStopped(), 1, "cleans up stream on failure");

  const unsupported = harness({supported: false});
  unsupported.api.initFloatWindow();
  assert.equal(unsupported.leafControls.length, 0);
  assert.equal(unsupported.elements.floatMap.hidden, true);
  assert.equal(unsupported.elements.floatToggleBtn.disabled, true);
  assert.equal(unsupported.elements.floatStatus.textContent, "Not supported");
});

test("restGPS keeps GPS active while floating even when the browser tab is hidden", () => {
  const calls = [];
  const context = {
    recording: false, recordingStartPending: false, recordingStartBusy: false,
    document: {visibilityState: "hidden", pictureInPictureElement: {id: "pipVideo"}},
    startGPS: () => calls.push("start"),
    stopGPS: () => calls.push("stop")
  };
  runInNewContext(extract("function restGPS(", "\nfunction stopGPS(") + "\nthis.restGPS = restGPS;", context);
  context.restGPS();
  context.document.pictureInPictureElement = null;
  context.restGPS();
  assert.deepEqual(calls, ["start", "stop"]);
});
