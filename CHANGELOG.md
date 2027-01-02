# Changelog

## v0.7.9.0-dev.19 — 2027-01-02 (smoother floating window on iPhone)

### Changed
- On iPhone, the floating map and radar glide to each new direction and position instead of jumping once a second. They only redraw quickly while moving.

## v0.7.9.0-dev.18 — 2027-01-02 (floating window looks like the app)

### Added
- **Map** view for the floating window: the same map, tags, dots, direction line, numbers and last heard / last check lines as the app, in dark or light. It keeps the app's zoom and stays centred on you. It is the default unless you had chosen another view.

### Changed
- The floating window is drawn at twice the size, so it is sharper.

## v0.7.9.0-dev.17 — 2027-01-02 (floating window on iPhone, second try)

### Fixed
- Floating window on iPhone: Safari only sends the picture when it is redrawn, and the app drew it just once while starting. It now redraws until the picture arrives, and if none does in 3 seconds the error says what state the video was in.
- Android starts the window exactly as it did in dev.15.

## v0.7.9.0-dev.16 — 2027-01-02 (floating window on iPhone, trial)

### Fixed
- Floating window on iPhone: Safari could stop it with "The operation was aborted" while starting the picture. It now tries again, and carries on if the picture is ready.

### Added
- On iPhone, the app says how long Safari paused it while floating, because nothing is recorded then.
- Floating window errors name the step that failed.

## v0.7.9.0-dev.15 — 2027-01-01 (floating Picture-in-Picture window)

### Added
- Floating Picture-in-Picture window button under the dark/light button on supported browsers (Android Brave, Android Chrome and desktop Chromium). Tap to pop WarDriver into a floating overlay so you can switch to other apps while it stays visible and running.
- **Settings → Floating window** lets you choose between **Mini radar** (live radar with repeaters, RSSI dots and status strip) and **Telemetry** (large-print status, packets, Heard you, RSSI, SNR, last heard and nearest repeater). Choice is remembered on the phone and updates live.
- Floating window status row in **Settings → Diagnostics**.

### Changed
- GPS stays active while the floating window is open even when the browser tab is hidden.

## v0.7.9.0-dev.14 — 2027-01-01 (dark map, light mode, packets in full screen)

### Added
- The map is dark too. A button under the full screen button switches the whole app between dark and light. Dark is the default and the choice is remembered on the phone.
- Full screen shows the latest four packets (two with the phone sideways).

### Fixed
- Full screen keeps the screen on even when not recording. If the phone drops the keep-awake, the app asks for it again within 10 seconds.

## v0.7.9.0-dev.13 — 2026-12-31 (one-screen map page)

### Added
- Full screen button for the map, under the N. Only the numbers stay, and recording carries on.

### Changed
- The map page no longer scrolls. It has the map, packets, heard you, SNR, GPS, the last repeater heard, the last active check, and the buttons at the bottom.
- Hops has three full-height lists: Packets, Checks and Repeaters.
- Connection, upload, survey and packet diagnostics moved to Settings. A line over the map appears only when something needs you.
- A chosen repeater shows as "Showing ... only" on the map, with ✕ to clear it.

### Removed
- The "Likely only" reception filter.

## v0.7.9.0-dev.12 — 2026-12-31 (turning map)

### Added
- **N** button under the zoom buttons: turns the map so the way you are going is up, with repeater tags kept upright. Off by default, remembered on the phone. The N shows where north is; the fixed N in the label is gone.

## v0.7.9.0-dev.11 — 2026-12-31 (directions on the map)

### Changed
- The two dials are gone. They treated up as the way you were driving, so they disagreed with the map. A line on the map now runs from you to the nearest listed repeater: solid once heard on this recording, dashed until then. One small label has its name and distance.
- A small pointer on your dot shows the way you are facing, using the phone's own compass when you are still, so it turns without driving.
- Active checks can be seen without scrolling: a "Heard you" counter in the numbers row (answered/asked), the last result under the buttons, and every check with who answered in the Hops tab. Tapping the counter opens that list.
- The directions, counter and last result are always on screen, not only while recording. GPS now runs whenever the app is on screen; nothing is saved unless you are recording. When not recording, moving the map turns Follow GPS off, and recording turns it back on.

### Fixed
- On phones the packet list filled the space under the buttons, so a swipe scrolled the list and could not reach anything below it. It is now shorter.

## v0.7.9.0-dev.10 — 2026-12-31 (direction dials)

### Added
- A slim strip on the map while GPS is on: a compass, and an arrow to the nearest listed repeater with its name and distance. Up is the way you are driving. The arrow is solid once that repeater has been heard on this recording. Tapping it shows the repeater on the map.

### Fixed
- "Stop Recording" no longer runs past its button on very small phones or with the phone sideways.

## v0.7.9.0-dev.9 — 2026-12-31 (active mode)

### Added
- **Active** button, off by default. While recording it asks nearby repeaters which of them can hear you, at most once a minute and only after moving 100 m, and shows which one heard you best and how many others did.
- Results are saved with the recording and uploaded with it, for the map's two-way checks.
- A repeater's reply names it exactly, from a longer ID than ordinary packets carry.

### Changed
- Packet evidence is a scrolling list of the last 30 packets, newest first. The separate live notifications section is gone.

## v0.7.9.0-dev.8 — 2026-12-31 (live repeater updates)

### Changed
- The repeater list is checked every minute while the app is open, and when you come back to it, instead of once a day. Only what changed is downloaded. The saved list still works without signal, and the whole list is downloaded once a day.
- With a map server too old to send only the changes, the list updates once a day as before.

## v0.7.9.0-dev.7 — 2026-12-29 (the map moved to map.kingnode.uk)

### Changed
- Uploads and the repeater list use `https://map.kingnode.uk`. Phones that saved `meshmap.deadpedal.uk` switch over by themselves when the app opens; the upload token is kept. Any other server address is left alone.
- Session Manager shows earlier uploads as "Not checked" until **Verify all** is pressed, because it checks them against the new address.

## v0.7.9.0-dev.6 — 2026-12-22 (recording and upload reliability)

### Fixed
- A storage error while starting a new segment no longer leaves later recordings unsaved; packets waiting at the time are kept.
- One rejected session no longer blocks the uploads queued after it.
- Automatic uploads continue when the server's session list is full (500 entries).
- Recordings cut short by a closed or crashed page are queued for upload once they have been quiet for 5 minutes.
- Closing the node picker keeps the current node connected.
- A GPS clock ahead of the phone's clock no longer causes fixes to be rejected.
- "Unlocated receptions" counts packets heard while recording without a fresh GPS fix.
- "Node connected" is shown only when packets can be received; timed-out connection attempts are cancelled.

### Changed
- Uploads and stored packets leave out repeater lists that are rebuilt from `payload_hex` (about 50 times smaller), so segments reach the 500-packet limit instead of the size limit.
- Exports cover every segment of the survey. Session Manager has **Export survey** for older recordings.
- Exported `route_candidates` hold `match_count` instead of every matching repeater, and `candidate_repeater_keys` / `candidate_repeater_names` are gone. `last_hop_candidates` is unchanged.
- Ambiguous last hops show the three nearest candidates with distances. They stay classified as ambiguous.
- Header mark, favicon and home-screen icon use the kingnode.uk contour logo.

## v0.7.9.0-dev.5 — 2026-12-14 (connection reliability, not deployed)

### Changed
- Connect Node retries the Bluetooth handshake up to 3 times in one tap; every GATT step times out after 12 s.
- The picker lists MeshCore nodes (name prefix `MeshCore` or the UART service). The old all-devices list is kept as **Show all Bluetooth devices**.
- The last node is remembered and auto-connected on page open and return to foreground where `getDevices` is supported (setting, on by default).
- Automatic reconnect keeps trying while recording (30 s cap); about 5 minutes otherwise. Late disconnect events from a replaced node are ignored.
- Disconnect Node also stops auto-connect until the next manual connect. New **Choose node** button.

### Added
- 60 s timeout on session upload and session-list requests; pending uploads retried every 2 minutes, on `online` and on return to foreground.
- `navigator.storage.persist()` request, with status in Diagnostics.
- Screen Wake Lock while recording or waiting for GPS, re-taken on return to foreground, with status in Diagnostics.
- `tests/ble-connect.test.js`.

### Opens without signal
- New `sw.js` service worker: the page is network-first with a 4 s fallback to the saved copy; Leaflet and fonts are cache-first; viewed OpenStreetMap tiles are network-first with offline fallback, capped at 3,000. Other requests (sync, uploads, repeater directory) pass straight through.
- Diagnostics shows **Offline app** status.

### Repeater tags and grouping (same as kingnode map)
- Directory repeaters within 50 km are shown as short-ID tags: the shortest public-key prefix (1–3 bytes) unique across the whole imported directory.
- Solid amber tag: heard as likely last hop this session. Outlined tag: published location only, not reception evidence. Purple ring: the selected repeater.
- Below zoom 12, nearby repeaters group into numbered circles (dots show whether any were heard); tapping zooms in at least two levels. The selected repeater is never grouped.
- Popups and "View repeater evidence" unchanged; the popup title now includes the short ID.

### kingnode rebrand
- Name shown as lower-case "kingnode" / "kingnode wardriver", with the kingnode.uk three-node mark in the header and as the favicon (until a dedicated logo exists). The ☢️ favicon is replaced.
- kingnode.uk palette: `#0b0c12` background, purple–pink–orange gradient (`#8b5cf6 → #e2489c → #ff7a3d`) for primary buttons, `#c084fc` accent, `#4ade80` / `#fbbf24` status colours, rounder controls. Map RSSI colours unchanged.
- Storage (IndexedDB name), upload `source` field and export data are unchanged.

### Layout and versioning
- ☢️ favicon (inline SVG, no extra file).
- Phones: the Connect Node button sizes to its label instead of being cut off ("Connect No..."); the title area shrinks instead.
- Short screens (phone landscape): the BLE/GPS status line is shown compactly instead of hidden.
- Portrait split stays at map 45% / panel 55%; the layout test now checks for a bounded two-row split rather than one fixed ratio.
- Version is set once (`APP_VERSION`) and drives the header badge and page title; the title no longer lags behind (was dev.3).

## v0.7.9.0-dev.3 — 2026-12-05 (D1 upload integration, not deployed)

### Added
- Optional top-level `survey_id`, `segment_index` and nominal `antenna_gain_dbi` in uploads of D1-recorded segments.
- Survey metadata loaded from each segment's IndexedDB record, including upload retries.
- Legacy uploads without survey metadata remain unchanged; malformed D1 metadata fails safely.
- Tests for payload fields, retries, legacy compatibility and passive upload-only behaviour.

### Limitations
- The deployed C3-R1 server does not yet persist survey metadata. The D1 server patch must be deployed before survey grouping is effective.
- Non-ASCII receiver-name survey IDs require a coordinated server validation fix.
- Recording interruption evidence remains local/export-only. No MeshCore RF transmissions added.

## v0.7.9.0-dev.2 — 2026-12-05 (D1 development, not deployed)

### Added
- Passive GPS-fix and Bluetooth notification-connection state transitions during recording, with timestamps and survey/segment provenance.
- Quality-event counts in Session Manager and a `recording_events` array in current-segment GeoJSON exports.
- Regression tests for deduplication, restoration, rotation, metadata-write failure, and unchanged upload contract.

### Preserved
- No active MeshCore transmissions, radio test messages, or repeater queries.
- Existing C3-R1 upload schema, session rotation and pending upload recovery.
- Raw packet and routing evidence; local likely/ambiguous classification remains non-authoritative.

### Limitations
- Interruption timestamps represent detection time, not guaranteed exact outage start; browser suspension can delay them.
- Quality events are local-only and not sent to C3-R1. Historical sessions remain readable.
- Stage D server grouping and repeater/coverage verification remain future work.

## v0.7.9.0-dev.1 — 2026-12-05 (D1 development, not deployed)

### Added
- Persistent local survey identity shared by automatic upload segments.
- Zero-based segment index for each uploaded session.
- Nominal 3 dBi omnidirectional antenna profile in local survey metadata.
- Survey and segment details in Session Manager.
- Survey and antenna metadata in current-session CSV and GeoJSON exports.
- Regression tests for survey rotation, reload, historical sessions, storage failure and unchanged upload schema.

### Preserved
- Passive MeshCore packet recording; no RF transmissions added.
- Connect → Record → Stop workflow.
- Existing IndexedDB object stores and session identifiers.
- Existing C3-R1 `POST /api/sessions` JSON contract and upload retry behaviour.

### Limitations
- Server-side grouping and repeater verification are not yet implemented.
- The upload `source` identifier remains the legacy `WarDriver-v0.7.8.1` value for compatibility pending a coordinated server update.
- Recording-interruption evidence was added in dev.2.

## v0.7.8.5 — Stable baseline

- Removed unused Direct evidence filter and corrected map filtering.
- Preserved passive reception and session rotation functionality.
