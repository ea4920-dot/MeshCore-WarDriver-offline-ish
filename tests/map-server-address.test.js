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

const keys = extract("const SYNC_URL_KEY", "\nconst REMEMBER_UPLOAD_TOKEN_KEY");
const startup = extract("function currentMapServer(", "\nlet uploadToken");
const serverBase = extract("function serverBase()", "\nasync function pendingIds(");

function open(saved) {
  const storage = new Map(saved === undefined ? [] : [["wardriver_sync_url", saved]]);
  let writes = 0;
  const result = runInNewContext(
    `${keys}\n${startup}\n${serverBase}\n` +
    `({syncUrl, base: (() => { try { return serverBase(); } catch { return null; } })()})`, {
      URL,
      readLocalStorage: key => storage.get(key) ?? null,
      writeLocalStorage: (key, value) => { writes++; storage.set(key, value); return true; }
    });
  return {...result, stored: storage.get("wardriver_sync_url"), writes};
}

test("a phone that saved the map's old address moves to the new one, and it is saved", () => {
  for (const old of ["https://meshmap.deadpedal.uk", "https://meshmap.deadpedal.uk/", " https://MeshMap.deadpedal.uk "]) {
    const app = open(old);
    assert.equal(app.base, "https://map.kingnode.uk");
    assert.equal(app.stored, "https://map.kingnode.uk");
  }
});

test("the new address, someone's own server, and no address at all are left alone", () => {
  for (const url of ["https://map.kingnode.uk", "https://my-map.example.com/base", "https://notmeshmap.deadpedal.uk.example.com", "half-typed", ""]) {
    const app = open(url);
    assert.equal(app.syncUrl, url);
    assert.equal(app.stored, url);
    assert.equal(app.writes, 0);
  }
  assert.equal(open(undefined).syncUrl, "");
});

test("the old address is only kept to recognise phones that still have it", () => {
  assert.equal(html.match(/meshmap\.deadpedal\.uk/g).length, 1);
  assert.match(html, /const REPEATER_SYNC_URL = MAP_SERVER \+ "\/api\/repeaters\/directory";/);
});
