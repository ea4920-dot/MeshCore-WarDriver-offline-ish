"use strict";

const {readFileSync} = require("node:fs");
const {runInNewContext} = require("node:vm");
const {test} = require("node:test");
const assert = require("node:assert/strict");

const html = readFileSync(new URL("../index.html", `file://${__filename}`), "utf8");
const start = html.indexOf("/* Bluetooth */");
const end = html.indexOf("\nfunction onBLE(", start);
assert.notEqual(start, -1);
assert.notEqual(end, -1);
const bluetooth = html.slice(start, end);

function fakeNode({failConnects = 0, hangConnect = false, name = "MeshCore-Test"} = {}) {
  const node = {
    id: "node-1", name, connectCalls: 0, listeners: {},
    addEventListener(type, fn) { this.listeners[type] = fn; },
    removeEventListener() {},
    gatt: {
      connected: false,
      connect() {
        node.connectCalls++;
        if (hangConnect) return new Promise(() => {});
        if (node.connectCalls <= failConnects) {
          return Promise.reject(Object.assign(new Error("GATT operation failed"), {name: "NetworkError"}));
        }
        node.gatt.connected = true;
        return Promise.resolve(node.gatt);
      },
      disconnect() { node.gatt.connected = false; },
      getPrimaryService: async () => ({
        getCharacteristic: async () => ({
          addEventListener() {}, removeEventListener() {},
          startNotifications: async () => {}
        })
      })
    }
  };
  return node;
}

function harness({node, permitted = [], storage = {}}) {
  const elements = {};
  const logs = [];
  const pickerCalls = [];
  const context = {
    console, Promise, Error, Infinity, Math, String,
    setTimeout: (fn, ms) => setTimeout(fn, Math.min(ms, 5)),
    clearTimeout,
    window: {isSecureContext: true},
    navigator: {bluetooth: {
      getDevices: async () => permitted,
      requestDevice: async options => { pickerCalls.push(options); return node; }
    }},
    $: id => (elements[id] ||= {textContent: ""}),
    log: message => logs.push(message),
    readLocalStorage: key => storage[key] ?? null,
    writeLocalStorage: (key, value) => { storage[key] = value; return true; },
    updateButtons() {},
    finishActiveProbe() {},
    recordRecordingQualityTransition() {},
    onBLE() {},
    SERVICE: "svc", RX: "rx",
    bleBusy: false, device: null, rxChar: null,
    recording: false, recordingStartPending: false
  };
  runInNewContext(`${bluetooth}
    this.api = {connect, autoConnectRememberedNode, onDisconnect,
      get state() { return {device, rxChar, reconnectEnabled, forcePickerNext, reconnectTimer}; }};`, context);
  return {context, api: context.api, elements, logs, pickerCalls, storage};
}

test("one tap succeeds when the first GATT attempts fail", async () => {
  const node = fakeNode({failConnects: 2});
  const h = harness({node});
  await h.api.connect(true);
  assert.equal(node.connectCalls, 3);
  assert.ok(h.api.state.rxChar);
  assert.equal(h.elements.bleStatus.textContent, "MeshCore-Test");
  assert.equal(h.storage.wardriver_ble_device_name, "MeshCore-Test");
});

test("picker lists MeshCore nodes, or every device when asked", async () => {
  const h = harness({node: fakeNode()});
  await h.api.connect(true);
  assert.deepEqual(JSON.parse(JSON.stringify(h.pickerCalls[0].filters)),
    [{namePrefix: "MeshCore"}, {services: ["svc"]}]);
  const all = harness({node: fakeNode()});
  await all.api.connect(false, false, "all");
  assert.equal(all.pickerCalls[0].acceptAllDevices, true);
});

test("a remembered permitted node connects with no picker", async () => {
  const node = fakeNode();
  const other = fakeNode({name: "Headphones"});
  other.id = "other";
  const h = harness({node, permitted: [other, node],
    storage: {wardriver_ble_device_id: "node-1"}});
  await h.api.autoConnectRememberedNode("test");
  assert.equal(h.pickerCalls.length, 0);
  assert.equal(h.api.state.device, node);
  assert.equal(h.api.state.reconnectEnabled, true);
});

test("auto-connect never opens a picker and respects the setting", async () => {
  const h = harness({node: fakeNode()});
  await h.api.autoConnectRememberedNode("test");
  assert.equal(h.pickerCalls.length, 0);
  const off = harness({node: fakeNode(), permitted: [fakeNode()],
    storage: {wardriver_ble_auto_connect: "false"}});
  await off.api.autoConnectRememberedNode("test");
  assert.equal(off.api.state.device, null);
});

test("a hung GATT connect times out instead of blocking the button", async () => {
  const node = fakeNode({hangConnect: true});
  const h = harness({node});
  await h.api.connect(true);
  assert.equal(h.context.bleBusy, false);
  assert.equal(h.api.state.rxChar, null);
  assert.match(h.elements.bleStatus.textContent, /timed out/);
  assert.equal(h.api.state.forcePickerNext, true);
});

test("late disconnect events from a replaced node are ignored", async () => {
  const node = fakeNode();
  const h = harness({node});
  await h.api.connect(true);
  h.api.onDisconnect({target: fakeNode({name: "Old"})});
  assert.ok(h.api.state.rxChar);
  h.api.onDisconnect({target: node});
  assert.equal(h.api.state.rxChar, null);
  assert.notEqual(h.api.state.reconnectTimer, null);
});

test("closing the picker keeps the node already connected", async () => {
  const node = fakeNode();
  const h = harness({node});
  await h.api.connect(true);
  h.context.navigator.bluetooth.requestDevice = async () => {
    throw Object.assign(new Error("cancelled"), {name: "NotFoundError"});
  };
  await h.api.connect(false, false, "node");
  assert.equal(node.gatt.connected, true);
  assert.ok(h.api.state.rxChar);
  assert.equal(h.api.state.device, node);
  assert.equal(h.elements.bleStatus.textContent, "MeshCore-Test");
});

test("choosing a different node releases the old one", async () => {
  const first = fakeNode({name: "MeshCore-One"});
  const second = fakeNode({name: "MeshCore-Two"});
  const h = harness({node: first});
  await h.api.connect(true);
  h.context.navigator.bluetooth.requestDevice = async () => second;
  await h.api.connect(false, false, "node");
  assert.equal(first.gatt.connected, false);
  assert.equal(second.gatt.connected, true);
  assert.equal(h.api.state.device, second);
});
