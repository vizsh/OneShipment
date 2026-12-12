# Changelog

Notable changes to One Shipment, newest first. Commit hashes refer to `main` on `vizsh/OneShipment`.

## 2026-12-13

### Autopilot: scenarios, story and expertise
- **Four prepared scenarios** in the Autopilot panel, each with its own link (`?autopilot=<id>`): controlled cargo to Paris, auto parts to Hamburg (CIF), pharma to Rotterdam (DDP, cold chain) and a truck breakdown before the vessel cut-off. Each has a hand-written story per chapter and puts the connectors to work: Tally, VAHAN, e-way bill, the partner portals, sailings and the booking-email reader.
- **Story in captions and voice:** one line at a time, the caption lighting each word as the voice reaches it. Speed changes the speaking rate mid-line without losing words; pause, resume, skip and stop keep voice and caption together. Voice is off by default, with a voice picker that prefers Indian English.
- **Expert read** for any brief: route and days per leg, likely cost from partner price bands, the paperwork checklist, what to watch with what to do, and tips.
- **Problems in plain words:** eight kinds recognised (breakdown before cut-off, missed sailing, customs hold, demurrage, expired e-way bill, document mismatch, LC discrepancy, late payment), with stakes, options and a plan. Breakdowns and missed sailings run as a recovery plan through the same gates.
- **Deeper reading of a brief:** the Incoterm decides who books which leg; inland origins get their usual export port; container counts, Incoterms and ready dates answer their own follow-ups. 17 more places and 14 more ports, 14 more fictional partners (58), and 3 more rules (27): cold chain, temperature insurance and the EU written confirmation for APIs. EU import rules now apply only when import clearance is ours.
- **Fixed:** a run started from a partner's seat stalled on the exporter's pages; it now takes the exporter's seat. The approval gate now waits for your decision before its line is spoken, and holds a decision made early.
- 14 new tests (194 total).

### Glossary and production gaps
- **Glossary:** 119 terms in ten categories (`src/data/glossary.ts`), each in plain words with where it appears in the prototype. Opened from a book icon in every page header, the outside view's bar, the landing nav and sign-in, the `?` key, or the command palette, where every term is searchable. Tested in `glossary.test.ts`.
- **[docs/PRODUCTION-GAPS.md](docs/PRODUCTION-GAPS.md):** what the prototype fakes today, and a plan for compliance, report generation and automated decisions in real use, with a phased order of work.

### Interface rebuild
- **Route panel:** a lit 3D scale model of the whole corridor (`components/stage/`) with a factory, two ports, a ship, a train and trucks, driven by the same schedule as everything else. Pick a station, follow the box or play the journey. `RouteStrip` is the fallback without WebGL.
- **Command center:** delay risk for every shipment over the next 14 days as a 3D board, switchable to likely cost or a view from above, linked to the curves below it.
- **Outside view:** sharper Earth textures and clouds, overhead and follow cameras, and conditions on the route.
- **Shipments:** one time board for all shipments, problems first.
- **Requests and tasks:** `BidRoom` scores answers by what matters on the job; `TaskBoard` is a five-stage board with a 48-hour deadline line.
- **Documents:** papers are drawn as papers and compared field by field, with access by seat. A new **Compliance** tab lists each export rule, its status and what it blocks (`lib/clearance.ts`).
- **Messages:** documents and milestones are attached to messages, with the shipment model beside the thread.
- **Money:** every payment stays in its own currency; totals are in rupees (`lib/money.ts`). New cash, cost and delay charts.
- **Connections:** a switchboard of which source supplies which fact, and a planner that prices greener legs.
- **Landing:** the run uses the same scale model at night; the sections below it were rewritten.
- **Fixed:** a quote with no transit time was scored as the fastest.
- **Docs:** every guide brought up to date with the rebuild, with new screenshots.
- 12 new tests (127 total).

### Start page
- **Fixed:** after the first sign-in the browser skipped the landing page for good. Opening the site now always starts there; refreshing an inner page keeps the seat.
- The seat belongs to the tab, so two tabs can hold two seats.
- 4 new tests (131 total).

## 2026-12-13

### Autopilot: scenarios, story and expertise
- **Four prepared scenarios** in the Autopilot panel, each with its own link (`?autopilot=<id>`): controlled cargo to Paris, auto parts to Hamburg (CIF), pharma to Rotterdam (DDP, cold chain) and a truck breakdown before the vessel cut-off. Each has a hand-written story per chapter and puts the connectors to work: Tally, VAHAN, e-way bill, the partner portals, sailings and the booking-email reader.
- **Story in captions and voice:** one line at a time, the caption lighting each word as the voice reaches it. Speed changes the speaking rate mid-line without losing words; pause, resume, skip and stop keep voice and caption together. Voice is off by default, with a voice picker that prefers Indian English.
- **Expert read** for any brief: route and days per leg, likely cost from partner price bands, the paperwork checklist, what to watch with what to do, and tips.
- **Problems in plain words:** eight kinds recognised (breakdown before cut-off, missed sailing, customs hold, demurrage, expired e-way bill, document mismatch, LC discrepancy, late payment), with stakes, options and a plan. Breakdowns and missed sailings run as a recovery plan through the same gates.
- **Deeper reading of a brief:** the Incoterm decides who books which leg; inland origins get their usual export port; container counts, Incoterms and ready dates answer their own follow-ups. 17 more places and 14 more ports, 14 more fictional partners (58), and 3 more rules (27): cold chain, temperature insurance and the EU written confirmation for APIs. EU import rules now apply only when import clearance is ours.
- **Fixed:** a run started from a partner's seat stalled on the exporter's pages; it now takes the exporter's seat. The approval gate now waits for your decision before its line is spoken, and holds a decision made early.
- 14 new tests (194 total).

### Partner portals and connectors in the Autopilot replay (branch `claude/story-connectors`)
Ported from the team's reference repo (`shreyascoder2006/atharva_clg`, commits `0634e63`, `9b615b3`, `ce70894`, `8ebac22`).
- **Partner portals:** after each approved send, the replay shows the partner's own fictional system: Kathiawar Haul's dispatch desk (road), Arvind Clearing House's clearance desk (customs) and Orion Line's booking portal (ocean). Each goes inbox → detail → reply, shows only shared fields, and is labelled "Simulated · fictional company". "Their portal" in the mission summary reopens one.
- **Connectors:** Tally sales-voucher XML import (real, in the browser); ULIP VAHAN truck checks and a GST e-way bill draft (simulated, labelled); a shipping bill draft for the broker; Maersk sailings via `GET /api/maersk/sailings` (server-held key, labelled sample vessels without one; not yet tested with a real key); the carrier's booking email read by Claude via `POST /api/extract-booking`, else an offline reader. A Connectors section in the summary, with a badge for how real each one is.
- **Keys:** `vite.config.ts` copies `ANTHROPIC_API_KEY`, `MAERSK_CONSUMER_KEY` and `MAERSK_SCHEDULES_URL` from `.env` into the server's environment when the shell has not set them; `.env.example` added. Nothing reaches the browser.
- **Fictional names:** the marketplace's real brands replaced with fictional companies; scripted comms answers labelled "Simulated reply"; the X-Ray fix labelled as a scripted demo result.
- **Reduced motion:** the ghost cursor shows under reduced motion.
- **Our own fix:** closing a portal or connector opened from the summary returns to the summary.
- Tests: 175 (was 131).

## 2026-12-12

### Partner strategy and documentation
- **New `docs/strategy/`**, covering how One Shipment works with **Softlink Global** (Logi-Sys) and **MSSIDC** (RAMP state nodal agency): partner profiles, the joint play, an integration blueprint (event envelope, connector modes, field mapping, outcome reporting), a pitch playbook, a 90-day pilot plan, and cited sources with open assumptions.
- **New** [`docs/README.md`](docs/README.md) (docs index), [`docs/ROADMAP.md`](docs/ROADMAP.md) and this changelog.
- **Architecture:** a section on seat gating and workbenches.
- **Connections page:** Logi-Sys (Softlink Global) appears as a *proposed* connector, with a "Proposed: designed, not built" state that links to the integration plan instead of simulating a connection. Connectors added after a browser first saved its state now appear for returning users.
- **Links:** fixed three broken relative links in `docs/LEGACY-README.md`.

### Seats (`0a09f79`)
- Each persona has its own book of work and a workbench: **Bookings** (forwarder), **Filings** (broker), **Fleet & trips** (transporter), **Orders & LCs** (exporter).
- Navigation, palette, shortcuts and direct links are gated by seat (`SEAT_VIEWS`).
- Role actions refuse with real reasons: allocation full, truck in workshop, lapsed documents, no e-Way bill, weights disagree, box not at the port. Actions on the shared line drive the milestone engine.
- A "Your book" strip on every route panel desk.
- 8 new tests (115 total).

## Earlier

- **`aa8920b`:** scroll-driven WebGL landing run through the shipment.
- **`6e65ff1`:** Signal-Box redesign, WebGL landing and command center, requests and tasks, documents, connections, explainer and docs.
