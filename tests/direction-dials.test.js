"use strict";

const {readFileSync} = require("node:fs");
const {runInNewContext} = require("node:vm");
const {test} = require("node:test");
const assert = require("node:assert/strict");

const html = readFileSync(new URL("../index.html", `file://${__filename}`), "utf8");
const start = html.indexOf("/* Direction dials */");
const end = html.indexOf("/* GPS */", start);
assert.ok(start > 0 && end > start, "Direction dials block missing");
const distance = html.slice(html.indexOf("function distanceKm("), html.indexOf("const REPEATER_SYNC_URL"));

function harness(repeaters = []) {
  const elements = {};
  const element = () => ({textContent: "", hidden: true, dataset: {}, style: {}, attributes: {},
    setAttribute(k, v) { this.attributes[k] = v; }});
  const context = {Math, Number, Infinity, Set, Map,
    $: id => (elements[id] ||= element()),
    repeaterDirectory: new Map(repeaters.map(r => [r.key, r])),
    fix: null, fresh: true, hasFreshGPSFix: () => context.fresh};
  runInNewContext(distance.slice(0, distance.indexOf("\n}\n") + 3) + html.slice(start, end) + `
    this.api = {bearingDegrees, updateTravelHeading, nearestRepeater, distanceLabel, turnTo,
      renderDials, heardThisRecording, heading: () => travelHeading};`, context);
  return {context, api: context.api, elements};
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

test("up is the way you are driving, on both dials", () => {
  const h = harness([{key: "a", name: "Hill", lat: 51.6, lon: -1.8}]);
  h.context.fix = at(51.5, -1.8, {speed: 12, heading: 90});
  h.api.updateTravelHeading(h.context.fix);
  h.api.renderDials();
  assert.equal(h.elements.dials.hidden, false);
  // Driving east: north, and the repeater there, are to the left.
  assert.equal(h.elements.compassRose.style.transform, "rotate(-90deg)");
  assert.equal(h.elements.repeaterArrow.style.transform, "rotate(-90deg)");
  assert.equal(h.elements.nearestName.textContent, "Hill");
  assert.equal(h.elements.nearestDistance.textContent, "11 km");
  assert.equal(h.elements.nearestRepeater.dataset.heard, "false");
  h.api.heardThisRecording.add("a");
  h.api.renderDials();
  assert.equal(h.elements.nearestRepeater.dataset.heard, "true");
});

test("hidden without GPS, faded when the fix is old, and safe with an empty list", () => {
  const h = harness();
  h.api.renderDials();
  assert.equal(h.elements.dials.hidden, true);
  h.context.fix = at(51.5, -1.8);
  h.context.fresh = false;
  h.api.renderDials();
  assert.equal(h.elements.dials.hidden, false);
  assert.equal(h.elements.dials.dataset.stale, "true");
  assert.equal(h.elements.nearestRepeater.hidden, true);
});
