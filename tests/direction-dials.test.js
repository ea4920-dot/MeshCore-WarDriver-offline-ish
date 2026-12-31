"use strict";

const {readFileSync} = require("node:fs");
const {runInNewContext} = require("node:vm");
const {test} = require("node:test");
const assert = require("node:assert/strict");

const html = readFileSync(new URL("../index.html", `file://${__filename}`), "utf8");
const start = html.indexOf("/* Directions on the map */");
const end = html.indexOf("/* GPS */", start);
assert.ok(start > 0 && end > start, "Directions block missing");
const distance = html.slice(html.indexOf("function distanceKm("), html.indexOf("const REPEATER_SYNC_URL"));

function harness(repeaters = [], turning = false) {
  const elements = {};
  const element = () => ({textContent: "", hidden: true, dataset: {}, attributes: {}, clientWidth: 300, clientHeight: 400,
    style: {setProperty(k, v) { this[k] = v; }},
    setAttribute(k, v) { this.attributes[k] = v; }});
  const drawn = {}, listeners = {};
  const layer = (kind, extra) => ({...extra, addTo() { drawn[kind] = this; return this; }, remove() { delete drawn[kind]; }});
  const pointer = {style: {}};
  const L = {divIcon: o => o,
    marker: at => layer("facing", {at, pointer, setLatLng(v) { this.at = v; }, getElement: () => ({firstElementChild: pointer})}),
    polyline: ends => ({ends, setLatLngs(v) { this.ends = v; return this; }, setStyle(v) { this.style = v; return this; }}),
    featureGroup: lines => layer("line", {lines, eachLayer(f) { lines.forEach(f); }})};
  const clock = {now: 1e12};
  const context = {Math, Number, Infinity, Set, Map, L, follow: true, stored: {}, readLocalStorage: key => key === "wardriver_turn_map" && turning ? "true" : null,
    map: {options: {}, dragging: {on: true, enable() { this.on = true; }, disable() { this.on = false; }},
      invalidateSize() {}, setView() {}, getZoom: () => 15}, Date: {now: () => clock.now},
    addEventListener: (type, f) => { listeners[type] = f; }, removeEventListener: type => { delete listeners[type]; },
    $: id => (elements[id] ||= element()),
    repeaterDirectory: new Map(repeaters.map(r => [r.key, r])),
    fix: null, fresh: true, hasFreshGPSFix: () => context.fresh};
  runInNewContext(distance.slice(0, distance.indexOf("\n}\n") + 3) + html.slice(start, end) + `
    this.api = {bearingDegrees, updateTravelHeading, nearestRepeater, distanceLabel, turnTo,
      renderDials, heardThisRecording, headingFromPhone, facingHeading, turnedPoint, updateTurn,
      open(value) { repeaterOpen = value; updateTurn(); }, heading: () => travelHeading};`, context);
  return {context, api: context.api, elements, drawn, listeners, clock};
}
const at = (lat, lon, extra) => ({lat, lon, accuracy: 5, speed: null, heading: null, ...extra});
const near = (actual, expected, by = 1) => assert.ok(Math.abs(actual - expected) <= by, `${actual} is not about ${expected}`);

test("bearings point the right way", () => {
  const {api} = harness();
  near(api.bearingDegrees(51.5, -1.8, 51.6, -1.8), 0);
  near(api.bearingDegrees(51.5, -1.8, 51.5, -1.7), 90);
  near(api.bearingDegrees(51.5, -1.8, 51.4, -1.8), 180);
  near(api.bearingDegrees(51.5, -1.8, 51.5, -1.9), 270);
});

test("the way you are driving comes from GPS, and is kept when you stop", () => {
  const {api} = harness();
  assert.equal(api.heading(), null);
  api.updateTravelHeading(at(51.5, -1.8, {speed: 12, heading: 90}));
  assert.equal(api.heading(), 90);
  // Stopped: phones report nothing, -1 or a random heading.
  for (const heading of [null, NaN, -1, 200]) api.updateTravelHeading(at(51.5, -1.8, {speed: 0, heading}));
  assert.equal(api.heading(), 90);
});

test("without a GPS heading it is worked out from real movement, not jitter", () => {
  const {api} = harness();
  api.updateTravelHeading(at(51.5, -1.8));
  api.updateTravelHeading(at(51.50005, -1.8));
  assert.equal(api.heading(), null, "6 m is jitter");
  api.updateTravelHeading(at(51.5003, -1.8, {accuracy: 60}));
  assert.equal(api.heading(), null, "33 m with 60 m accuracy proves nothing");
  api.updateTravelHeading(at(51.5003, -1.8));
  near(api.heading(), 0);
});

test("the nearest listed repeater is chosen, and does not flicker between two", () => {
  const {api} = harness([
    {key: "a", name: "A", lat: 51.51, lon: -1.8}, {key: "b", name: "B", lat: 51.4895, lon: -1.8},
    {key: "none", name: "No place", lat: null, lon: null}]);
  assert.equal(api.nearestRepeater(51.5, -1.8).repeater.key, "a");
  assert.equal(api.nearestRepeater(51.49965, -1.8).repeater.key, "a", "only just nearer");
  assert.equal(api.nearestRepeater(51.495, -1.8).repeater.key, "b");
});

test("distances are short enough to read at a glance", () => {
  const {api} = harness();
  assert.deepEqual([.03, .234, .996, 1.44, 12.6].map(api.distanceLabel),
    ["Here", "230 m", "1.0 km", "1.4 km", "13 km"]);
});

test("a dial turns the short way round past north", () => {
  const {api} = harness();
  assert.equal(api.turnTo(350, 10), 370);
  assert.equal(api.turnTo(10, 350), -10);
  assert.equal(api.turnTo(725, 0), 720);
});

test("the line runs to the repeater, and the pointer matches the map with north up", () => {
  const h = harness([{key: "a", name: "Hill", lat: 51.6, lon: -1.8}]);
  h.context.fix = at(51.5, -1.8, {speed: 12, heading: 90});
  h.api.updateTravelHeading(h.context.fix);
  h.api.renderDials();
  // Driving east with the repeater to the north.
  assert.equal(h.drawn.facing.pointer.style.transform, "rotate(90deg)");
  for (const line of h.drawn.line.lines) {
    assert.equal(JSON.stringify(line.ends), "[[51.5,-1.8],[51.6,-1.8]]");
    assert.ok(line.style.dashArray, "dashed until heard");
  }
  assert.equal(h.elements.nearestName.textContent, "Hill");
  assert.equal(h.elements.nearestDistance.textContent, "11 km");
  assert.equal(h.elements.nearestRepeater.dataset.heard, "false");
  h.api.heardThisRecording.add("a");
  h.context.fix = at(51.51, -1.8);
  h.api.renderDials();
  assert.equal(h.drawn.line.lines[1].ends[0][0], 51.51, "the line follows you");
  assert.equal(h.drawn.line.lines[1].style.dashArray, null);
  assert.equal(h.elements.nearestRepeater.dataset.heard, "true");
  h.context.fix = null;
  h.api.renderDials();
  assert.deepEqual([h.drawn, h.listeners], [{}, {}], "all gone when GPS stops");
});

test("the phone's own compass is read flat, upright and sideways", () => {
  const {headingFromPhone} = harness().api;
  const read = (alpha, beta, gamma, angle) => headingFromPhone({absolute: true, alpha, beta, gamma}, angle);
  near(read(0, 0, 0), 0);
  near(read(270, 0, 0), 90);
  near(read(270, 45, 0), 90);
  near(read(270, 90, 0), 90);
  // Lying flat but turned anticlockwise: the right-hand edge is now the top.
  near(read(0, 0, 0, 90), 90);
  // Standing on its long edge in a mount, back facing north.
  near(read(90, 0, -90, 90), 0);
  near(read(270, 0, 90, 270), 0);
  assert.equal(headingFromPhone({absolute: false, alpha: 10, beta: 0, gamma: 0}), null);
  assert.equal(headingFromPhone({absolute: true, alpha: null, beta: null, gamma: null}), null);
  assert.equal(headingFromPhone({webkitCompassHeading: 200}), 200);
});

test("the phone's compass turns the pointer at once when still, but not while driving", () => {
  const h = harness();
  h.context.fix = at(51.5, -1.8);
  h.api.renderDials();
  assert.equal(h.drawn.facing, undefined, "no direction known yet");
  h.listeners.deviceorientationabsolute({absolute: true, alpha: 270, beta: 0, gamma: 0});
  near(parseFloat(h.drawn.facing.pointer.style.transform.slice(7)), 90, .01);
  h.api.updateTravelHeading(at(51.5, -1.8, {speed: 12, heading: 180}));
  assert.equal(h.api.facingHeading(), 180);
  h.clock.now += 29000;
  assert.equal(h.api.facingHeading(), 180, "a stop at the lights");
  h.clock.now += 2000;
  near(h.api.facingHeading(), 90, .01);
});

test("the label says what it is waiting for, and fades when the fix is old", () => {
  const h = harness();
  h.api.renderDials();
  assert.equal(h.elements.nearestName.textContent, "Waiting for GPS");
  assert.equal(h.elements.nearestRepeater.disabled, true);
  h.context.fix = at(51.5, -1.8);
  h.context.fresh = false;
  h.api.renderDials();
  assert.equal(h.elements.nearestName.textContent, "No repeater list yet");
  assert.equal(h.elements.dials.dataset.stale, "true");
  assert.equal(h.drawn.line, undefined);
});

test("the turning map puts the way you are going up, and stays north up otherwise", () => {
  const plain = harness();
  plain.context.fix = at(51.5, -1.8, {speed: 12, heading: 90});
  plain.api.updateTravelHeading(plain.context.fix);
  plain.api.renderDials();
  assert.equal(plain.elements.map.style["--turn"], "0deg", "off by default");
  assert.equal(plain.context.map.dragging.on, true);

  const h = harness([], true), turn = () => h.elements.map.style["--turn"];
  h.api.renderDials();
  assert.equal(turn(), "0deg", "no place yet");
  const drive = heading => {
    h.context.fix = at(51.5, -1.8, {speed: 12, heading});
    h.api.updateTravelHeading(h.context.fix);
    h.api.renderDials();
  };
  drive(90);
  assert.equal(turn(), "-90deg");
  assert.equal(h.elements.compass.style.transform, "rotate(-90deg)", "N swings to the left");
  assert.equal(h.elements.mapFrame.dataset.turned, "true");
  assert.equal(h.elements.map.style["--span"], "500px", "covers the corners at any angle");
  assert.equal(h.context.map.dragging.on, false);
  drive(92);
  assert.equal(turn(), "-90deg", "trembling is ignored");
  drive(350);
  assert.equal(turn(), "10deg", "the short way round");
  h.api.open(true);
  assert.deepEqual([turn(), h.elements.mapFrame.dataset.turned, h.context.map.dragging.on], ["0deg", "false", true]);
  h.api.open(false);
  assert.equal(turn(), "10deg");
  h.context.follow = false;
  h.api.updateTurn();
  assert.equal(turn(), "0deg");
});

test("a tap on the turned map lands on what is under the finger", () => {
  const {turnedPoint} = harness().api;
  const frame = {left: 0, top: 50, width: 300, height: 400}, size = {x: 500, y: 500};
  const land = (x, y, angle) => turnedPoint(x, y, frame, size, angle).map(v => Math.round(v)).join();
  assert.equal(land(150, 250, -90), "250,250", "the middle stays put");
  // Heading east: the top of the screen is east, which is right on the map.
  assert.equal(land(150, 150, -90), "350,250");
  assert.equal(land(150, 150, 0), "250,150");
});
