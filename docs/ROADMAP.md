# Roadmap

What is built, what comes next, and why. The partner context behind "Next" is in [strategy/](strategy/README.md).

## Now: built in this repository

| Area | State |
| --- | --- |
| Shared shipment record, schedule engine, lamps, escrow on proof | Built, tested |
| Five seats with gated navigation and their own workbenches | Built, tested (`seats.test.ts`) |
| In-app glossary: header button on every page, `?` key, command palette | Built, tested (`glossary.test.ts`) |
| Requests, quotes, award, task board, notices | Built |
| Document X-Ray, SHA-256 chain of custody, shared files | Built |
| Compliance gates derived from the record, with CSV export | Built |
| Payments in their own currency, totals in rupees | Built, tested (`money.test.ts`); fixed demo rates |
| 3D scale model of the corridor for the route panel, landing and messages | Built |
| Greener-leg planner with CBAM statement | Built on synthetic figures |
| Partner directory (58 fictional providers) | Built |
| Connectors: Tally, SAP B1, Zoho, Odoo, DCSA T&T, CSV; Logi-Sys listed as proposed | Simulated |
| Command center, outside view, live views, WebGL landing | Built |
| Autopilot with server-side Claude parsing and offline fallback | Built |
| Autopilot scenarios told in captions and voice (browser speech) | Built; four prepared scenarios |
| Autopilot expert read and problem diagnosis (nine problem kinds, two runnable; Red Sea opens the Co-Pilot) | Built; rules and tables, indicative figures |
| Append-only, hash-chained event record with idempotent ingestion, verify and export | Built, tested; lives in the tab until the backend |
| Request lifecycle, quote validity, normalised quotes, award fan-out | Built, tested |
| Reminders, escalations and baton alerts; eight agents with autonomy levels | Built, tested; Tracking and Finance simulated |
| Driver link: geofence, "I'm stuck", 72 h expiry, Hindi and Marathi | Built, tested |
| Order import in five steps with GSTIN, HS, UN/LOCODE and ISO 6346 checks | Built, tested |
| First-export readiness desk; programme outcomes with small-cell suppression | Built, tested; synthetic cohort |
| Partner portals in the replay (road, customs, ocean) | Built, fictional and labelled |
| Connectors: Tally XML import | Built, real file import |
| Connectors: VAHAN checks, e-way bill, shipping bill draft | Built, simulated or draft, labelled |
| Connectors: Maersk sailings, booking-email reader | Built; live with server keys, labelled fallbacks without; Maersk untested with a real key |
| Ask: shipment assistant for every seat, local model via Ollama | Built, tested; prompt-specialised model, not fine-tuned |
| Storage | Browser only (localStorage) |

## Next: pilot-ready (about 12 weeks)

Driven by the [90-day pilot](strategy/PILOT-PLAN.md) with MSSIDC and Softlink. The gaps behind each item, and how to build them, are in [PRODUCTION-GAPS.md](PRODUCTION-GAPS.md).

| # | Item | For | Notes |
| --- | --- | --- | --- |
| 1 | Backend: event store, projections, auth, organisations, invites | Everyone | Implements the `CollabTransport` seam; moves `lib/schedule.ts` to the server unchanged |
| 2 | Logi-Sys file connector with a versioned mapping table | Softlink | [Blueprint §4–5](strategy/INTEGRATION-BLUEPRINT.md#4-field-mapping-shared-job) |
| 3 | Proof back to Logi-Sys: status and evidence link | Softlink | Needs a Softlink write path |
| 4 | Programme seat (read-only), cohort tags, consent, outcome dashboard | MSSIDC | [MSSIDC §4](strategy/MSSIDC.md#4-what-has-to-be-built-for-mssidc) |
| 5 | Udyam number check and export-readiness checklist | MSSIDC | |
| 6 | Marathi localisation | MSSIDC cohort | All seats, starting with exporter and driver |
| 7 | Real-time sync between devices | Everyone | Server-sent events or WebSockets on the event stream |
| 8 | Audit export per organisation | Everyone | |
| 9 | Live currency rates with a rate and date stamped on each conversion | Everyone | Replaces the fixed table in `lib/money.ts` |

## Later

| Item | Depends on |
| --- | --- |
| Logi-Sys webhooks or API instead of files | Softlink API |
| Embedded module inside Logi-Sys / LogiTrack with SSO (Model B) | Pilot decision |
| Component licence packaging: X-Ray, driver link, proof engine (Model C) | Pilot decision |
| Small-parcel export route | Department of Posts, through MSSIDC |
| Government feeds through authorised providers (e-Way bill, ICEGATE status, ULIP) | Access agreements |
| Bank integration for real escrow or LC presentation | A bank partner |
| Air freight and imports | Pilot results |

## How to update this file

Move an item from Next to Now when it is merged and tested; add a line to [CHANGELOG.md](../CHANGELOG.md); update the "What exists today" tables in the strategy files.
