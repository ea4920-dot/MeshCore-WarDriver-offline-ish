# MeshCore WarDriver

**Passive, GPS-enabled MeshCore reception recorder for Safari with a compatible Bluetooth bridge and other supported Web Bluetooth browsers.**

**Development version:** `v0.7.9.0-dev.2` (D1 survey-evidence foundation)
**Last stable version:** `v0.7.8.5` (`main`, unchanged)
**Development branch:** `feature/d1-survey-evidence`

WarDriver records MeshCore packets received by your own companion radio, with GPS, RSSI, SNR and raw packet data. It does not send MeshCore test messages or attempt to query repeaters over the radio. The phone may use Bluetooth for receiving notifications and HTTPS for optional server upload.

> A *likely last-hop* repeater match is an estimate from a flood-routing identifier, not proof of the immediate RF transmitter. Published repeater locations are directory data, not reception evidence.

## Quick start

1. Open the WarDriver HTTPS page in a browser with working Bluetooth bridge support.
2. Tap **Connect Node** and select your MeshCore companion radio.
3. Tap **Start Recording**. WarDriver waits for a fresh GPS fix automatically.
4. Leave the page in the foreground while surveying.
5. Tap **Stop Recording**. Completed upload segments are queued for optional server sync.

There is no driving/walking/cycling mode selector. For consistent surveys, use the agreed **nominal 3 dBi, approximately 20 cm omnidirectional antenna**. The software records that standard as user-agreed equipment metadata; it cannot verify the physical antenna or mounting position.

## D1 development changes

- A single press of **Start Recording** begins one **survey**.
- Each 500-packet / size-limited automatic upload rotation creates a new **segment**, retaining the same `survey_id` and incrementing `segment_index` from zero.
- The `survey_id` is the first segment's existing session ID. This preserves the original server session naming and duplicate-detection behaviour.
- The mapping is stored locally in IndexedDB `meta` entries named `survey:<session_id>`, along with the nominal 3 dBi antenna profile and receiver name.
- Session Manager shows the survey ID and segment number for new recordings.
- Current-session CSV and GeoJSON exports include survey and antenna metadata. Historical recordings without these fields remain readable.
- Uploads to the existing C3-R1 Map Server retain the **same JSON schema** (`session_id`, `source`, `packets`, `track`) and session IDs. **The server does not yet receive survey grouping**, so it must not count upload segments as independent field surveys for Stage D verification.

The upload `source` field is deliberately left at the legacy `WarDriver-v0.7.8.1` value for compatibility pending a coordinated server-side schema/version update. This is not the displayed application version.

### Passive recording-quality events (D1.3)

- During an active recording, WarDriver logs **Bluetooth unavailable/restored** and **GPS unavailable/restored** state transitions automatically. No new buttons or activity-mode selector are required.
- A stale GPS fix is detected by the existing freshness check; the recorded timestamp is when the interruption was **detected**, not necessarily when it began. Browser suspension can delay detection.
- Events are stored in the existing IndexedDB `meta` store as separate `recording_quality:<segment_id>:...` entries, with `survey_id`, segment ID/index and detection timestamp. Session Manager displays the number of quality events per segment.
- The existing GeoJSON export contains a top-level `recording_events` array for the **currently selected upload segment**. These events have no invented GPS coordinates. CSV packet/track exports and C3-R1 server uploads remain unchanged.
- A gap in packets is **not** automatically treated as an RF outage. The logger only records observable GPS/Bluetooth state transitions, not radio silence.
- If a quality-event write fails, WarDriver logs the failure and continues reception recording; the interruption log may then be incomplete.

### Passive repeater attribution (D1.4)

Raw packet bytes and supported routing fields remain stored and uploaded under the existing C3-R1 contract. Local likely/ambiguous labels are derived interpretations, **not** authenticated direct-transmitter verification. The existing upload omits those local derived labels so the server can apply its own evidence rules. No RF test transmissions or repeater queries are added.

**Not yet implemented:** server-side survey grouping, confirmed repeater locations, and repeater/coverage verification. Do not use this development build to claim verified RF links.

## Features

- Web Bluetooth receive-only packet and repeater advertisement notifications.
- RSSI/SNR and fresh GPS coordinates with accuracy and fix age.
- Raw packet hex and parsed route information stored locally.
- Likely, ambiguous and unknown flood last-hop attribution; no direct transmitter identity is asserted.
- Automatic repeater directory sync and a searchable list of likely heard repeaters.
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

Existing session IDs and `POST /api/sessions` payloads are unchanged. Session Manager's **Verified** status means packet and track **upload counts** match the server; it does **not** verify a repeater, link or coverage area.

The server session list is currently limited to 500 entries. WarDriver reports that limitation rather than treating an absent ID as definitely missing.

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

The WarDriver can queue completed segments for upload to a compatible HTTPS Map Server. In **Settings → Map server synchronisation**, enter the server URL and upload token. The recorder does not stream every packet live; completed segments are uploaded, and failed uploads can be retried through Session Manager. Keep tokens out of GitHub.

The server receives `POST /api/sessions` containing `session_id`, `source`, `packets` and `track`. The server must maintain its own repeater directory for centralised attribution. **Survey IDs and interruption events are not yet uploaded**, so Stage D cannot count independent surveys correctly on the deployed server until its schema is updated.

The Session Manager checks `GET /api/sessions` for matching packet/track counts. The current list is limited to 500 sessions; a missing entry in a full list is not definitive evidence of absence. “Verified” there refers only to upload counts, not RF connectivity.

## GitHub Pages and local hosting

The application is a static `index.html` page. For local testing, run `python3 -m http.server 8765 --bind 127.0.0.1` in the project directory. For deployment, GitHub Pages must serve the approved `main` branch over HTTPS. The map uses Leaflet and OpenStreetMap tiles; GPS and local packet storage can work without cached map tiles, but the map background may require connectivity.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Connect Node unavailable | Browser supports Web Bluetooth or Safari Bluetooth bridge; page is HTTPS or localhost. |
| Bluetooth disconnects on screen lock | Keep the phone awake and the page in the foreground; browser suspension may delay interruption timestamps. |
| No saved packets | Check the GPS freshness indicator and that recording has started; packets without a fresh fix are not saved. |
| Repeater list empty | Import discovered contacts and collect uniquely attributable likely last-hop evidence. |
| Map tiles missing | Check online tile availability or cached tiles. |
| Upload remains pending | Check HTTPS URL, token, server reachability and retry completed sessions in Session Manager. |
| Export missing | Confirm the active segment contains records and check browser Download/Share behaviour. |

## Deployment

Do not publish this development build over the stable GitHub Pages site until it has passed local tests, a real-device recording/rotation/export test and Map Server upload checks.

Use the feature branch for development. Commit and push only after inspecting `git diff`; merge into `main` after the full D1 release is complete.

## Known limitations and safety

- D1 survey metadata is **local/export-only** until the Map Server supports it.
- The nominal 3 dBi antenna profile is a survey convention, not measured equipment verification.
- A survey is one recording started with **Start Recording**; stopping and starting again creates a new survey.
- Old recordings without D1 metadata remain ungrouped.
- Safari may suspend Bluetooth and GPS when locked; keep the page in the foreground.
- Use a passenger to operate the phone while driving.
- This WarDriver is passive with respect to MeshCore RF; it does not transmit test packets.

## Release history

See [CHANGELOG.md](CHANGELOG.md). The stable `main` branch remains at `v0.7.8.5` until D1 is tested and approved.
