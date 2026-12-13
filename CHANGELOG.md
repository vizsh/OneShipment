# Changelog

Notable changes to One Shipment, newest first. Commit hashes refer to `main` on `vizsh/OneShipment`.

## 2026-12-13

### Live views: a richer story mode
- **Translucent design:**
  - a see-through chapter panel with a gold progress edge, an icon per chapter and figures that count up;
  - a "film" frame: letterbox bars, a vignette and a title card that wipes in for each chapter.
- **Spotlight and camera:** each chapter spotlights its own labels in the scene and dims the rest; the camera turns slowly around the subject while a chapter plays.
- **Filmstrip:** every chapter in a strip at the bottom with its own progress; click any to jump.
- **Things to do in each chapter:**
  - change the scene: night shift, monsoon rain, congestion heat;
  - open the page where that step is acted on: Document X-Ray, escrow in Money, the delay board, messages, the workspace.
- **More chapters:**
  - ports gain the reefer stack (cold-chain proof);
  - roads gain driver hazard reports;
  - every story ends on "What happens next": who holds the baton and what they must do.
- **Pacing:**
  - each chapter lasts as long as its text needs;
  - the story pauses while the pointer is on the panel or the scene is dragged;
  - the keys 1–9 jump to a chapter.

### Live views: story mode and smoother rendering
- **Story mode:**
  - each terminal and road opens with a short story in chapters (overview, gate, customs yard, cranes; or road, truck, incident, congestion);
  - each chapter flies the camera to that part of the scene and shows live numbers, what the shared record says there (proven, next, blocked or watch) and why it matters to the parties;
  - it plays on its own the first time a place is opened; afterwards it is behind a Story mode button;
  - arrow keys step through the chapters and the space bar pauses.
- **Smoother rendering:**
  - Balanced quality now renders at 1× pixel density with 1k shadows;
  - shadows are redrawn every other frame;
  - the panels over the scene no longer blur it on every frame;
  - the automatic step-down to a lighter level now triggers below 38 fps instead of 20.

### Planning a shipment: editing the brief, voice and motion
- **Pick lists in the brief:**
  - cargo, origin, export port, import port and destination each offer a list to choose from;
  - typing part of a name ranks the list by best match (exact, then prefix, then word start, then letters in order), so "nhav", "jnp" or "rotter" are enough;
  - Enter, Tab or leaving the field picks the top match;
  - picking a cargo also sets its category;
  - text that matches nothing is kept as typed.
- **Voice:**
  - lines are spoken as sentence-sized pieces queued back to back, so long lines no longer clip or stall;
  - a slow-starting natural voice gets 4.5 s instead of 1.5 s before the captions go on alone, and the captions no longer cut a voice off mid-word;
  - a speed change applies from the next line instead of restarting the current one;
  - natural Indian English voices are preferred, at a slightly slower default rate.
- **Smoother motion:**
  - the guide cursor plans its path in the same render as each move, removing a one-frame hitch;
  - the caption bar no longer blurs the live 3D scene behind it, and only the words re-render as they are spoken.

### Outside view: interacting with the routes
- **Route probe:**
  - pointing at any live route shows a ring and beam on the globe, with a read-out of the leg, when the box passes that spot and how far along it is;
  - clicking pins the point, with a card showing the time and day or night there, distance from origin and to go, CO₂e so far, and a strip placing the point against where the box is now;
  - the card's actions: fly here, set the clock to then, ride from here, and street level when a live view is nearby.
- **Ride the route:**
  - the camera flies the whole journey behind the box, low over roads and higher at sea, and the clock moves with it, so the box rides along;
  - a deck shows one chapter per leg; click or drag it to jump, use Space and the arrows, or pick 1×, 2× or 4×;
  - grabbing the camera pauses the ride;
  - on arrival it offers the container twin or street level.
- **The box's ways in:** clicking the box opens inside the container, ride with the truck, chase it, or ride from here.
- **Iris transition:** going down to a street-level view, the camera falls onto the place and an iris closes over the globe before the 3D scene opens.

### Partner directory, Money and the delay board
- **Partner directory, forwarder marketplace:**
  - a radar compares the bids on price, transit, on time, customs, demurrage and carbon;
  - a price-against-transit chart marks the trade-off frontier and the contract rate;
  - a ranked board shows what each score is made of, with an expandable breakdown, terms and the assign action;
  - a weight-mix bar shows the share each priority carries;
  - all three share one highlighted bid.
- **Partner directory, other tabs:** a provider field places every match by first-reply time and on-time record, sized by rating; click one to select it. Cards gain an on-time meter.
- **Money:**
  - a cost waterfall shows how the selected shipment's cost builds up, in rupees or as a share of value, against the book's median;
  - a log-scale cost map places every shipment by cost share and cost per kilo.
- **Command center:** the 3D delay bars are replaced by a risk horizon:
  - shipments by state per day, stacked, over a lane-by-day matrix;
  - one day cursor (drag, click, arrow keys or play) re-ranks the board and updates the high-risk count.
- `d3-shape` and `d3-scale` added for curves and scales.

### Ask: a shipment assistant for every seat
The Autopilot panel gains an **Ask** tab. Anyone in any seat can ask about the shipment in their own words and gets an answer limited to what that seat may see. See [docs/assistant.md](docs/assistant.md).

- **Scope first:** each seat's facts are cut down before anything answers. The broker sees the invoice value; forwarders see only their own quote; the driver sees no money at all.
- **Understanding:**
  - typos, shorthand (CHA, e-BL, cut-off) and mixed Hindi-English;
  - 21 intents, joined questions and follow-ups ("and the broker?", "why?");
  - yes/no and negated questions answered in their own polarity.
- **Answers:** a rule engine draws checked figures at once:
  - stat tiles, tables, the 16 lamps, the baton relay;
  - a Gantt of the legs, bar charts, timelines, the document comparison, glossary cards.
- **Local model:** `llama3.1:8b` in Ollama writes the prose, streamed, on this computer.
  - `npm run assistant:train` builds `oneshipment-assistant` from rules and 12 worked examples. This is prompt specialisation, not weight fine-tuning.
  - `npm run assistant:eval` scores it on 12 held-out questions: 12/12, with no leaked or invented figures.
- **Guards:**
  - secrets are masked in every answer;
  - any money figure the model writes that is not on the seat's record is struck out.
- **Conversations:** one conversation per seat, kept for the browser tab.
- 27 new tests (243 total).

### Brought up to the project document
Each feature in the team's project document was checked against the build, and the gaps were closed. [docs/DOC-PARITY.md](docs/DOC-PARITY.md) maps each feature to its code.

- **Shared record:**
  - every fact is an event with who, when (happened and recorded), source, proof hashes and a summary;
  - append-only and hash-chained (SHA-256), with idempotent ingestion keyed on source, reference and type;
  - Connections shows the ledger, with **Verify chain**, a tamper test and **Export as evidence**;
  - store actions, requests, awards, tasks, imports, alerts and agents all write to it.
- **Requests:**
  - lifecycle from Draft to Done, plus Expired and Cancelled;
  - a 72 h request window and per-quote validity, so a lapsed quote cannot be awarded;
  - quotes compared in USD against the contracted rate;
  - the award holds the fee in escrow and tells the losing bidders.
- **Reminders and escalations:**
  - a reminder at half-time, an overdue notice to the holder, and an escalation to the exporter after 2 h;
  - an alert when the baton is overdue.
- **Agents:**
  - eight agents with contracts (trigger, tools, guardrail, autonomy level 0–3) and their latest work from the record;
  - the Comms agent drafts into an outbox for approval, or sends within policy if the organisation opts in.
- **Driver link:**
  - "I'm at Gate 4" with a 500 m geofence;
  - "I'm stuck" with five reasons;
  - a 72 h link expiry;
  - English, Hindi and Marathi.
- **Order import:**
  - five steps, from upload to commit;
  - each row checked: HS code, UN/LOCODE, ISO 6346 container check digit and date;
  - add, update, already in or reject, with reasons; re-importing the same file changes nothing.
- **Autopilot:**
  - "Where is my container?" is answered from the record, with lamp, baton, ETA, last proof and payouts;
  - "The Red Sea is closed, what now?" prices hold, the Cape, and sea-air, and opens the Co-Pilot.
- **First-export readiness:** IEC, GSTIN (check character verified), AD code, LUT, RCMC and Udyam. Each gap can be turned into a task.
- **Programme outcomes** for a state MSME agency: a consent-only funnel; cells under 5 are hidden and values are shown in bands.
- **Two tabs:** collaboration changes now reach other tabs of the same browser.
- **Docs:** removed a duplicated copy of the Autopilot section from this changelog.
- 22 new tests (216 total).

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
