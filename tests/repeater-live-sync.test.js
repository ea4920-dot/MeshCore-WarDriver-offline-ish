"use strict";

const {readFileSync} = require("node:fs");
const {runInNewContext} = require("node:vm");
const {test} = require("node:test");
const assert = require("node:assert/strict");

const html = readFileSync(new URL("../index.html", `file://${__filename}`), "utf8");
const start = html.indexOf("const REPEATER_SYNC_URL");
const source = html.slice(start, html.indexOf("function installRepeaterDirectory(", start));

const DAY = 24 * 60 * 60 * 1000;
const key = n => n.toString(16).padStart(64, "0");
const entry = (n, name = "R" + n) => ({type: 2, public_key: key(n), name, latitude: 51.5, longitude: -1.5});
const list = size => Array.from({length: size}, (_, i) => entry(i));

function phone(answer) {
  const storage = new Map(), directory = new Map(), urls = [], logs = [];
  const state = {now: 1.8e12, installs: 0, answer, online: true, saveFails: false};
  const element = {setAttribute() {}};
  const context = {
    MAP_SERVER: "https://map.example", db: {}, repeaterDirectory: directory,
    AbortController, setTimeout, clearTimeout, URL,
    navigator: {get onLine() { return state.online; }},
    Date: class extends Date { static now() { return state.now; } },
    $: () => element,
    log: text => logs.push(text),
    readLocalStorage: k => storage.get(k) ?? null,
    writeLocalStorage: (k, v) => storage.set(k, v),
    removeLocalStorage: k => storage.delete(k),
    dbPut: async () => { if (state.saveFails) throw new Error("full"); },
    installRepeaterDirectory: rows => {
      state.installs++;
      directory.clear();
      for (const r of rows) directory.set(r.public_key, {key: r.public_key, name: r.name, lat: r.latitude, lon: r.longitude});
    },
    fetch: async url => {
      urls.push(url.replace("https://map.example/api/repeaters/directory", ""));
      const body = state.answer(url);
      if (body instanceof Error) throw body;
      return {ok: true, json: async () => body};
    }
  };
  const sync = runInNewContext(`${source}\nsyncRepeaterDirectory`, context);
  return {sync, state, storage, directory, urls, logs};
}

const live = url => url.includes("since")
  ? {repeaters: [], cursor: 10, partial: true}
  : {repeaters: list(150), cursor: 10, partial: false};

test("downloads the list once, then asks only for changes", async () => {
  const app = phone(live);
  await app.sync();
  assert.equal(app.directory.size, 150);
  app.state.now += 60000;
  await app.sync();
  assert.deepEqual(app.urls, ["", "?since=10"]);
  assert.equal(app.state.installs, 1, "nothing changed, so the map is not redrawn");

  app.state.answer = () => ({repeaters: [entry(3, "Renamed"), entry(900)], cursor: 12, partial: true});
  await app.sync();
  assert.equal(app.directory.size, 151);
  assert.equal(app.directory.get(key(3)).name, "Renamed");
  await app.sync();
  assert.equal(app.urls.at(-1), "?since=12");
});

test("the whole list is fetched again after a day, or when the saved one is gone", async () => {
  const app = phone(live);
  await app.sync();
  app.state.now += DAY + 1;
  await app.sync();
  assert.deepEqual(app.urls, ["", ""]);
  app.directory.clear();
  await app.sync();
  assert.equal(app.urls.at(-1), "");
  assert.equal(app.directory.size, 150);
});

test("an older map server is still only asked once a day", async () => {
  const app = phone(() => ({repeaters: list(150)}));
  await app.sync();
  app.state.now += 60000;
  await app.sync();
  assert.equal(app.urls.length, 1);
  app.state.now += DAY;
  await app.sync();
  assert.equal(app.urls.length, 2);
});

test("no signal keeps the saved list, logs once, and recovers", async () => {
  const app = phone(live);
  await app.sync();
  app.state.answer = () => new Error("no signal");
  await app.sync();
  await app.sync();
  assert.equal(app.directory.size, 150);
  assert.equal(app.logs.filter(l => l.includes("failed")).length, 1);
  app.state.online = false;
  const asked = app.urls.length;
  await app.sync();
  assert.equal(app.urls.length, asked);
  app.state.online = true;
  app.state.answer = live;
  await app.sync();
  assert.equal(app.urls.at(-1), "?since=10");
});

test("changes that could not be saved are asked for again", async () => {
  const app = phone(live);
  await app.sync();
  app.state.answer = () => ({repeaters: [entry(900)], cursor: 11, partial: true});
  app.state.saveFails = true;
  await app.sync();
  app.state.saveFails = false;
  await app.sync();
  assert.equal(app.urls.at(-1), "?since=10");
  assert.equal(app.directory.size, 151);
});
