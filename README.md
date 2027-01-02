# kingnode wardriver

Part of [kingnode.uk](https://kingnode.uk). Formerly *MeshCore WarDriver*; it records MeshCore companion-radio receptions.

**GPS-enabled MeshCore reception recorder for Safari with a compatible Bluetooth bridge and other supported Web Bluetooth browsers.**

**Development version:** `v0.7.9.0-dev.19` (directions on the map, active mode and floating window, on top of the D1 survey-evidence foundation)
**Last stable version:** `v0.7.8.5` (`main`, unchanged)
**Development branch:** `feature/d1-survey-evidence`

WarDriver records MeshCore packets received by your own companion radio, with GPS, RSSI, SNR and raw packet data. It only listens unless you turn on [Active mode](#active-mode), and it never posts messages. The phone may use Bluetooth for receiving notifications and HTTPS for optional server upload.

> A *likely last-hop* repeater match is an estimate from a flood-routing identifier, not proof of the immediate RF transmitter. Published repeater locations are directory data, not reception evidence.

## Quick start

1. Open the WarDriver HTTPS page in a browser with working Bluetooth bridge support.
2. Tap **Connect Node** and select your MeshCore companion radio. The list shows MeshCore nodes only; if yours is missing, use **Settings → Bluetooth connection → Show all Bluetooth devices**. The node accepts one Bluetooth connection at a time, so disconnect it in the MeshCore app first.
3. Tap **Start Recording**. WarDriver waits for a fresh GPS fix automatically.
4. Leave the page in the foreground while surveying.
5. Tap **Stop Recording**. Completed upload segments are queued for optional server sync.

There is no driving/walking/cycling mode selector. For consistent surveys, use the agreed **nominal 3 dBi, approximately 20 cm omnidirectional antenna**. The software records that standard as user-agreed equipment metadata; it cannot verify the physical antenna or mounting position.

## The map page

One screen that does not scroll: the map, four numbers, the last repeater heard, the last active check, and the buttons. Tap either "Last" line for its full list in **Hops**. A line appears over the map only when something needs you: the radio disconnected or GPS was lost while recording, or recordings are waiting to upload after you stop. Choosing a repeater in Hops shows only its receptions on the map until you tap ✕. Everything else is in **Settings → Diagnostics**.

The button with four corners makes the map fill the screen, leaving only the numbers. Recording carries on. Tap it again, or use the phone's back gesture, to get the buttons back. iPhones keep the browser's own bars.

## Floating window (Android)

On Android in **Brave** or **Chrome** (and desktop Chromium browsers), the Picture-in-Picture button under the dark/light button pops WarDriver out into a small floating window over other apps. Tap the float button, then press Home or switch to another app.

- Choose between **Map** (the app's own map page drawn small, at the zoom you left it, always centred on you), **Mini radar** (heading-up or north-up radar with nearby repeaters, RSSI dots and status bar) and **Telemetry** (large recording status, packets, Heard you, RSSI, SNR, last heard and nearest repeater) in **Settings → Floating window**. Your choice is remembered on the phone and switches live.
- The floating stream is muted so it does not pause music or navigation audio, and GPS stays active while floating even when not recording.
- For best reliability on Android, allow **Picture-in-picture** and set **Battery → Unrestricted** for Brave or Chrome in Android Settings. The button is hidden automatically on browsers without Picture-in-Picture support.
- **iPhone is a trial.** It needs a normal Safari tab, not a Home Screen icon. Safari may pause WarDriver while you are in another app, and nothing is recorded then. When you come back, **Settings → Floating window** says how long it was paused.

## Active mode

Listening cannot tell a dead spot from a quiet moment, or show whether a repeater can hear *you*. **Active** (off by default, remembered on the phone) asks nearby repeaters "which of you can hear me?" while you record, and saves who answered and how well they heard you.

- It uses MeshCore's own discovery request: one hop, never passed on, nothing posted in any channel.
- At most one request a minute, and only after moving 100 m. Each repeater answers 4 requests every 2 minutes, shared between everyone asking.
- Repeaters need firmware from after November 2025. If your own radio does not know the request, Active turns itself off and says so.
- "No answer" is saved only if the radio confirmed sending and stayed connected for the whole 10-second wait. It still does not prove a dead spot: repeaters can be hidden, busy or on old firmware.
- **Heard you** in the numbers row counts checks answered out of checks made since the app was opened. **Last check** shows the latest result, and **Hops → Checks** lists every one.
- Results upload with the recording as an optional `probes` list. Map servers without active-mode support ignore it.

## Direction dials

GPS runs whenever the app is on screen, so your place shows before you record; nothing is saved until you do. A line on the map runs from you to the nearest listed repeater, and a small label gives its name and distance. The line is solid once that repeater has been heard on this recording, and dashed until then. The list can include repeaters that have gone. Tap the label to see you and the repeater together; **Follow GPS** goes back to normal.

The small pointer on your dot is the way you are facing: from GPS while driving, and from the phone's own compass once you have been still for 30 seconds. Phones that do not share their compass keep the last direction driven.

**N** under the zoom buttons turns the map so the way you are going is up, and shows where north is. It is off by default and remembered on the phone. The map goes back to north up while Follow GPS is off or a repeater is open. It needs to know which way you face, so before you have moved it only turns on phones that share their compass.

## Connection and reliability

- **One tap to connect.** WarDriver retries the Bluetooth handshake up to three times by itself, and each step times out after 12 s instead of hanging.
- **Auto-connect.** Where the browser allows it (`getDevices` support), the node used last time reconnects without a tap when the page opens or returns to the foreground. Browsers without that support still need one tap and a pick from the list. Turn it off under **Settings → Bluetooth connection**.
- **Reconnect after drops.** A lost connection is retried automatically: indefinitely, every 30 s at most, while recording; for about 5 minutes otherwise. **Choose node** switches to a different node.
- **Screen stays on while recording** through the Screen Wake Lock API, where supported. **Settings → Diagnostics → Screen wake lock** shows whether it is active.
- **Uploads time out after 60 s**, so a connection lost mid-upload cannot block the queue. Pending uploads are retried every 2 minutes, when the network returns, and when the page comes back to the foreground.
- **Opens without signal.** After one visit with signal, a service worker (`sw.js`) keeps the app, its map library and fonts on the phone, so it opens in a dead spot. With signal the page always loads fresh (falling back to the saved copy after 4 s on a very slow connection), so updates are never held back. Map tiles you have already viewed are kept too (up to 3,000, no bulk download) and show offline. Map-server sync, uploads and the repeater directory are never cached. **Diagnostics → Offline app** shows whether it is ready. Some third-party iOS browsers do not support service workers; there the app still needs signal to open.
- **Persistent storage** is requested so the browser does not clear unsynced recordings. **Diagnostics → Persistent storage** shows the result. If it says *Not persistent*, Safari may delete site data after about 7 days without a visit: upload or export regularly.

## D1 development changes

- A single press of **Start Recording** begins one **survey**.
- Each 500-packet / size-limited automatic upload rotation creates a new **segment**, retaining the same `survey_id` and incrementing `segment_index` from zero.
- The `survey_id` is the first segment's existing session ID. This preserves the original server session naming and duplicate-detection behaviour.
- The mapping is stored locally in IndexedDB `meta` entries named `survey:<session_id>`, along with the nominal 3 dBi antenna profile and receiver name.
- Session Manager shows the survey ID and segment number for new recordings.
- CSV and GeoJSON exports cover every segment of the current survey and include survey and antenna metadata. **Export survey** in Session Manager exports an older survey as GeoJSON. Historical recordings without these fields remain readable.
- Uploads to the existing C3-R1 Map Server retain the **same JSON schema** (`session_id`, `source`, `packets`, `track`) and session IDs. **The server does not yet receive survey grouping**, so it must not count upload segments as independent field surveys for Stage D verification.

The upload `source` field is deliberately left at the legacy `WarDriver-v0.7.8.1` value for compatibility pending a coordinated server-side schema/version update. This is not the displayed application version.

### Passive recording-quality events (D1.3)

- During an active recording, WarDriver logs **Bluetooth unavailable/restored** and **GPS unavailable/restored** state transitions automatically. No new buttons or activity-mode selector are required.
- A stale GPS fix is detected by the existing freshness check; the recorded timestamp is when the interruption was **detected**, not necessarily when it began. Browser suspension can delay detection.
- Events are stored in the existing IndexedDB `meta` store as separate `recording_quality:<segment_id>:...` entries, with `survey_id`, segment ID/index and detection timestamp. Session Manager displays the number of quality events per segment.
- The existing GeoJSON export contains a top-level `recording_events` array covering **every segment of the exported survey**. These events have no invented GPS coordinates. CSV packet/track exports retain their format. D1 adds optional metadata to server uploads while leaving packet/track arrays unchanged.
- A gap in packets is **not** automatically treated as an RF outage. The logger only records observable GPS/Bluetooth state transitions, not radio silence.
- If a quality-event write fails, WarDriver logs the failure and continues reception recording; the interruption log may then be incomplete.

### Passive repeater attribution (D1.4)

Raw packet bytes and supported routing fields remain stored and uploaded under the existing C3-R1 contract. Local likely/ambiguous labels are derived interpretations, **not** authenticated direct-transmitter verification. The existing upload omits those local derived labels so the server can apply its own evidence rules. No RF test transmissions or repeater queries are added.

**Not yet deployed:** server-side survey grouping. Confirmed repeater locations and repeater/coverage verification are not implemented. Do not use this development build to claim verified RF links.

## Features

- Web Bluetooth receive-only packet and repeater advertisement notifications.
- RSSI/SNR and fresh GPS coordinates with accuracy and fix age.
- Raw packet hex and parsed route information stored locally.
- Likely, ambiguous and unknown flood last-hop attribution; no direct transmitter identity is asserted.
- Automatic repeater directory sync, checked every minute while the app is open (only changes are downloaded), and a searchable list of likely heard repeaters.
- Leaflet map with RSSI-coloured reception observations and published repeater markers.
- IndexedDB offline packet, track and session storage.
- Automatic 500-packet / approximately 5 MB upload rotation and pending-upload recovery.
- CSV and GeoJSON export, plus session upload-count verification against the Map Server.

## Repeater evidence

| Classification | Meaning |
| --- | --- |
| Likely | A final flood-route hash matches one repeater in the local directory; collision or incomplete-directory risk remains. |
| Ambiguous | Multiple repeaters match the hash. |
| Unknown | No supported unique attribution is available. |
| Direct | Not established by the current passive decoder. |

The map has **All** and **Likely** evidence filters. RSSI colours indicate strength at the receiver, not validated coverage: green >= -90 dBm; yellow >= -110 dBm; orange >= -120 dBm; red below -120 dBm.

No reception dot does **not** prove a dead zone. The absence of a received packet can mean no packet was transmitted, poor RF, invalid GPS, or recording interruption.

## Storage and server compatibility

The browser stores data in IndexedDB (`meshcore-wardriver-v03`). This D1 update adds metadata records; it does **not** change the IndexedDB database version or object stores.

Existing session IDs and packet/track arrays are unchanged. D1 recordings now include optional survey metadata in `POST /api/sessions`; historical sessions retain the original payload. Session Manager's **Verified** status means packet and track **upload counts** match the server; it does **not** verify a repeater, link or coverage area.

The server session list is currently limited to 500 entries. WarDriver still uploads new sessions when that list is full: the server answers `already_exists` for an ID it already has.

**Do not clear browser site data without exporting important recordings.** Upload tokens are sensitive and must not be committed to GitHub. Session exports can reveal journeys.

## Local tests

```bash
node --test --test-concurrency=1 tests/
```

Node 26 supports test-directory discovery. On older Node releases, run:

```bash
node --test --test-concurrency=1 tests/*.test.js
```

The sequential setting avoids timing interference in existing rotation/upload recovery tests. Tests do not replace a real-device Bluetooth and GPS check.

## Map Server synchronisation

### D1 upload compatibility

- Upload metadata is read for the **segment being uploaded**, including pending and manually retried sessions, not from the currently active survey.
- If a historical segment has no `survey:<session_id>` record, its upload stays unchanged. Invalid saved D1 metadata blocks that upload instead of silently losing its survey identity.
- The server's current D1 development validator accepts ASCII survey identifiers. Receiver names containing non-ASCII characters can produce survey IDs the server rejects; this requires a coordinated server fix before production deployment.
- The `source` string remains `WarDriver-v0.7.8.1` until a coordinated version/schema update; the application version is `v0.7.9.0-dev.19` (set once, as `APP_VERSION` in `index.html`).
- Upload verification in Session Manager checks packet/track counts, **not** whether the server stored survey metadata. Do not infer successful survey grouping from a count match.


The WarDriver can queue completed segments for upload to a compatible HTTPS Map Server. In **Settings → Map server synchronisation**, enter the server URL (`https://map.kingnode.uk`) and upload token. The recorder does not stream every packet live; completed segments are uploaded, and failed uploads can be retried through Session Manager. Keep tokens out of GitHub.

The server receives `POST /api/sessions` containing `session_id`, `source`, `packets` and `track`. For D1 recordings, the payload also includes top-level `survey_id`, `segment_index` (zero-based) and `antenna_gain_dbi: 3`, retrieved from the completed segment's persisted IndexedDB metadata. Historical sessions without this metadata retain the original four-field payload. The server must maintain its own repeater directory for centralised attribution. **The currently deployed C3-R1 server does not yet store survey metadata**; it may accept and silently ignore these fields. Only the separately tested D1 Map Server patch provides survey-aware grouping. Recording-interruption events remain local/export-only.

The Session Manager checks `GET /api/sessions` for matching packet/track counts. The current list is limited to 500 sessions; a missing entry in a full list is not definitive evidence of absence. “Verified” there refers only to upload counts, not RF connectivity.

## GitHub Pages and local hosting

The application is a static `index.html` page. For local testing, run `python3 -m http.server 8765 --bind 127.0.0.1` in the project directory. For deployment, GitHub Pages must serve the approved `main` branch over HTTPS. The map uses Leaflet and OpenStreetMap tiles; GPS and local packet storage can work without cached map tiles, but the map background may require connectivity.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Connect Node unavailable | Browser supports Web Bluetooth or Safari Bluetooth bridge; page is HTTPS or localhost. |
| Bluetooth disconnects on screen lock | Check **Screen wake lock** in Diagnostics; if unsupported, keep the phone awake manually. Keep the page in the foreground; browser suspension may delay interruption timestamps. |
| Node not in the Connect list, or connection fails | Disconnect the node in the MeshCore app (one connection at a time), then try again; or use **Show all Bluetooth devices**. |
| No saved packets | Check the GPS freshness indicator and that recording has started; packets without a fresh fix are not saved. |
| Repeater list empty | Import discovered contacts and collect uniquely attributable likely last-hop evidence. |
| Map tiles missing | Check online tile availability or cached tiles. |
| Upload remains pending | Check HTTPS URL, token, server reachability and retry completed sessions in Session Manager. |
| Export missing | Confirm the active segment contains records and check browser Download/Share behaviour. |

## Deployment

Do not publish this development build over the stable GitHub Pages site until it has passed local tests, a real-device recording/rotation/export test and Map Server upload checks.

Use the feature branch for development. Commit and push only after inspecting `git diff`; merge into `main` after the full D1 release is complete.

## Known limitations and safety

- D1 survey metadata is stored locally, exported, and included in D1 upload requests. **It is only useful for server grouping after the D1 Map Server update is deployed.**
- The nominal 3 dBi antenna profile is a survey convention, not measured equipment verification.
- A survey is one recording started with **Start Recording**; stopping and starting again creates a new survey.
- Old recordings without D1 metadata remain ungrouped.
- Safari may suspend Bluetooth and GPS when locked; keep the page in the foreground.
- Use a passenger to operate the phone while driving.
- With Active mode off (the default), this WarDriver does not transmit. With it on, it sends only the one-hop request described under [Active mode](#active-mode).

## Release history

See [CHANGELOG.md](CHANGELOG.md). The stable `main` branch remains at `v0.7.8.5` until D1 is tested and approved.
