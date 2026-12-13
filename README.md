<div align="center">

<img src="public/favicon.svg" width="64" height="64" alt="One Shipment mark: a set route with one lit lamp" />

# One Shipment

**Every party on an export, on one record.**

The shared workspace where an Indian exporter, their freight forwarder, customs broker, transporter and truck driver run one shipment together. Documents are checked by AI before they are filed, each milestone is proven, and each payment releases when its proof lands.

![React](https://img.shields.io/badge/React-19-1c2321?logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-1c2321?logo=typescript&logoColor=3178C6)
![Three.js](https://img.shields.io/badge/WebGL-three.js%20%2B%20R3F-1c2321?logo=threedotjs&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-7-1c2321?logo=vite&logoColor=FFD62E)
![Tests](https://img.shields.io/badge/tests-243%20passing-2FA866)
![PS1](https://img.shields.io/badge/LogiTHON%202026-Problem%20statement%201-2747B8)

[**Explainer: who it is for and why**](docs/one-shipment-explainer.html) · [**Partner strategy: Softlink Global and MSSIDC**](docs/strategy/README.md) · [All docs](docs/README.md) · [Architecture](docs/ARCHITECTURE.md) · [PS1 coverage](docs/PS1-COVERAGE.md) · [Seats and flows](docs/PERSONAS.md) · [Glossary](docs/DOMAIN.md) · [Demo script](docs/DEMO-SCRIPT.md) · [Design system](DESIGN.md)

</div>

<br />

![Landing page: a 3D scale model of the export route at night, with the factory, the port at JNPT and a loaded container ship](docs/images/landing-hero.jpg)

---

## Contents

- [The problem in one picture](#the-problem-in-one-picture)
- [Who it is for](#who-it-is-for)
- [What is in the build](#what-is-in-the-build)
- [Tour](#tour)
- [Compliance on the record](#compliance-on-the-record)
- [Money and currency](#money-and-currency)
- [How it works](#how-it-works)
- [Partners and go-to-market](#partners-and-go-to-market)
- [Run it](#run-it)
- [Repository layout](#repository-layout)
- [Quality bar](#quality-bar)
- [Honesty and data](#honesty-and-data)
- [Credits](#credits)

---

## The problem in one picture

An export from India passes through a dozen companies: the exporter, a forwarder, a customs broker, a transporter and their driver, a shipping line, two banks and the buyer. Each keeps its own copy of the facts in email, WhatsApp, PDFs, portals and spreadsheets.

```mermaid
flowchart LR
  subgraph Today["Today: everyone talks to everyone"]
    direction LR
    E1[Exporter] <-->|email| F1[Forwarder]
    E1 <-->|WhatsApp| C1[Customs broker]
    E1 <-->|phone| T1[Transporter]
    T1 <-->|phone| D1[Driver]
    F1 <-->|portal| L1[Shipping line]
    C1 <-->|email| F1
    E1 <-->|courier| B1[Bank]
  end
  subgraph OS["On One Shipment: everyone talks to the record"]
    direction LR
    R(("SHP-2611-0482<br/>one record"))
    E2[Exporter] --- R
    F2[Forwarder] --- R
    C2[Customs broker] --- R
    T2[Transporter] --- R
    D2[Driver] --- R
    L2[Line and ULIP feeds] -.events.-> R
    R -.proof releases.-> B2[Escrow and LC]
  end
```

When a weight is wrong on one document, nobody notices until customs does. The box misses its vessel, demurrage runs, and payment waits on paper. One Shipment puts the parties on one record, checks the documents first, and pays each party when it proves its step.

> Read the full explainer for terms, a click-through export journey and five real-world cases (the Ever Given, the Red Sea reroutes, NotPetya at Maersk, TradeLens, the pandemic container squeeze): [`docs/one-shipment-explainer.html`](docs/one-shipment-explainer.html).

## Who it is for

| | Seat | What they get | Proof that pays them |
| --- | --- | --- | --- |
| **Customer** | **Exporter** (Indian MSME manufacturer) | One view of every party, documents checked before filing, a faster LC drawdown | Bank accepts the LC documents |
| Invited | **Freight forwarder** | Clean instructions, a VGM and e-BL flow, structured RFQs | Container loaded on board |
| Invited | **Customs broker (CHA)** | Reconciled documents before filing | Let Export Order (LEO) |
| Invited | **Transporter** | Trip tasks, e-Way bill, status without phone calls | Gate-in photo |
| Invited | **Driver** | A link, not an app: one photo confirms arrival | The same gate-in photo |

One Shipment is a **bridge, not a broker**. It moves no cargo and takes no cut of freight. It is the neutral table the parties already working on an export sit at.

## What is in the build

| Area | What it does |
| --- | --- |
| **Landing page** | A scroll-driven run through one export on a 3D scale model at night. Scrolling moves the container through booking, road, customs, sea and payment; each chapter names who acts, what proves it and what it pays. After the run: an interactive before-and-after of who talks to whom, what each seat can see of the papers, a feature tour and a live chart from the command center. |
| **Glossary** | 119 terms in plain language, from LEO and VGM to escrow on proof and lamps, each with where it shows up in the prototype. A book icon at the top right of every page (and on the landing and sign-in screens), the `?` key, or any term typed in the command palette opens it. Searchable, filtered by ten categories, with see-also links. |
| **Seat sign-in and guided path** | Five personas. The judges' guided path walks seven real steps across every seat, and each step ticks off only when the record shows it happened. |
| **Route panel (home for each seat)** | A lit 3D scale model of the whole corridor: factory, two ports with cranes, ship, train and trucks, all placed by the schedule engine. Pick a station, follow the box, scrub through time or run the journey. A lamp for each milestone: green done, blue yours, white next, amber risk, red blocked. "Your lever" holds the seat's next action. Without WebGL it falls back to a flat route strip. |
| **Seat workbenches** | Each partner runs its own book, not just the shared shipment. The forwarder has **Bookings**: sailings, TEU allocation, cut-offs, VGM and B/L. The broker has **Filings**: shipping bills, ICEGATE log, queries, examination, LEO and incentives. The transporter has **Fleet & trips**: trucks, document expiry, FASTag, e-Way bills and dispatch. The exporter has **Orders & LCs**: letters of credit and every partner's stage. The navigation is gated by seat, and actions on the shared line drive the real milestones. See [seats](docs/PERSONAS.md). |
| **Command center** | A **risk horizon** (14 shipments × 14 days): shipments by state per day stacked over a lane-by-day matrix, with a day cursor you drag or play that re-ranks the board, in delay risk or likely cost. Below it, **linked curves** across six measures that filter by dragging, **money waiting on proof**, and three forwarders compared measure by measure. All views share one selection. |
| **Shipments** | Every shipment on one time board, problems first, with filters, search and a detail panel showing each leg. |
| **Requests and tasks** | Exporters ask verified providers for a service. Partner seats answer from their own inbox (quote, decline, question). The bid room scores answers by price, transit and on-time record, weighted by what matters on that job. An award opens a task on a five-stage drag-and-drop board with a 48-hour deadline line. |
| **Documents** | Invoice, packing list and bill of lading drawn as papers and compared field by field, with the reason for each mismatch. Access is set seat by seat, with prices hidden where a seat should not see them. SHA-256 fingerprints, uploads and an access log. |
| **Compliance** | A tab in Documents that arranges every export requirement under the five gates the cargo has to pass. See [below](#compliance-on-the-record). |
| **Messages** | One conversation per shipment. Papers, milestones and payments travel with the message and open their source; the shipment model or a satellite view sits beside the thread. |
| **Money** | A cash forecast, escrow released step by step on proof, a what-if on delay cost, cost per shipment and an invoice ledger. See [currency rules](#money-and-currency). |
| **Connections** | A switchboard showing which source supplies which fact on the shared record: Tally Prime, SAP Business One, Zoho Books, Odoo, carrier track and trace, spreadsheet upload and five ULIP feeds (Logi-Sys from Softlink Global is listed as designed, not built). CSV/TSV import with column mapping turns an order into a freight request. The carbon planner prices greener legs and fills in the CBAM statement. |
| **Notifications** | A bell for each seat: exceptions, reminders, requests and updates, with read state. |
| **Partner directory** | 45 fictional providers with verified-credential badges (GSTIN, IEC, CHA licence, AEO, EORI) and match scores. |
| **Outside view** | The photoreal NASA-imagery globe with every corridor and three cameras (corridor, chase, overhead). Point at any live route for when the box passes that spot; click to pin it and fly there, set the clock to then, or ride from there. **Ride the route** flies the camera along the whole journey, origin to door, with the clock and the box moving with it. Click the box for its ways in: inside the container, or down to street level through an iris transition. A watch panel gives speed, local time at the box and the waters ahead. Street-level 3D live views of six ports and two highways. |
| **Ask (shipment assistant)** | The first tab of the Autopilot panel, for every seat. Ask in your own words, twisted, joined, misspelt or as a follow-up, and get an answer limited to what your seat may see. Checked figures, tables and diagrams come from a rule engine at once. A local model (Ollama, on this computer) writes the prose above them, streamed, and a guard strikes any figure not on your record. See [the assistant doc](docs/assistant.md). |
| **Shipment Autopilot** | Free text → parse (Claude, server-side) → plan → 27 compliance rules → provider matching → drafted requests. A ghost cursor drives the real UI, and nothing is sent without an approval. Four prepared scenarios are told as a story in captions and an optional voice, an expert read gives route, days, cost and risks for any brief, and a problem in plain words ("our truck broke down…") gets a diagnosis and a recovery plan it can run. See [the Autopilot doc](docs/autopilot.md#prepared-scenarios). |
| **Partner portals in the replay** | After each approved send, the replay cuts to the partner's own (fictional, labelled) system: **Kathiawar Haul · Dispatch Desk** with a lorry-receipt draft per truck and an LR number range; **Arvind Clearing House · Clearance Desk** with the shipping bill draft (port `INNSA1`, items, licences, JSON as received); **Orion Line · Booking Portal** with DCSA Track & Trace events and `22G1` containers. A skipped gate opens no portal. |
| **Connectors to outside systems** | **Tally** sales-voucher XML import (UTF-16/UTF-8, foreign currency), real and in the browser. **ULIP VAHAN** truck checks and a **GST e-way bill** draft (Part A from the invoice, Part B at dispatch, 1 day per 200 km), simulated and labelled. **Shipping bill** drafted for the broker to file. **Maersk sailings** from `/api/maersk/sailings` with a server-held key, else labelled sample vessels. **Carrier booking email** read by Claude on the server, else an offline reader. The summary lists each with a badge saying how real it is. See [the Autopilot doc](docs/autopilot.md#connectors-outside-systems-in-the-replay). |
| **Driver magic link** | A phone-sized trip screen: confirm arrival with a photo, report a road hazard. |

## Tour

<table>
<tr>
<td width="50%"><img src="docs/images/landing-run.jpg" alt="The customs chapter: the container ship at JNPT under the cranes" /><br /><sub><b>Landing.</b> Scroll runs the shipment; the customs chapter.</sub></td>
<td width="50%"><img src="docs/images/landing-paid.jpg" alt="The whole route from Chakan to Duisburg as one scale model" /><br /><sub><b>Landing.</b> The last chapter: everyone paid on their own proof.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/desk-exporter.jpg" alt="Exporter desk with the 3D route panel and time scrubber" /><br /><sub><b>Route panel.</b> The exporter’s desk: the whole corridor, live.</sub></td>
<td width="50%"><img src="docs/images/outside-view.jpg" alt="The globe with the corridor lit and the watch panel" /><br /><sub><b>Outside view.</b> The same shipment from orbit, with what lies ahead.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/command-board.jpg" alt="3D delay board beside a ranked list of shipments" /><br /><sub><b>Command center.</b> Delay risk over the next 14 days.</sub></td>
<td width="50%"><img src="docs/images/command-curves.jpg" alt="Curves across six shipment measures" /><br /><sub><b>Command center.</b> Drag an axis to find what the risky ones share.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/documents.jpg" alt="Three papers with the mismatched weight linked in red" /><br /><sub><b>Documents.</b> The 450 kg gap, caught before filing.</sub></td>
<td width="50%"><img src="docs/images/compliance.jpg" alt="Five compliance gates and the requirements under customs" /><br /><sub><b>Compliance.</b> Every rule, who owns it and what it blocks.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/requests.jpg" alt="Quotes scored side by side" /><br /><sub><b>Requests.</b> Answers scored by what matters on this job.</sub></td>
<td width="50%"><img src="docs/images/tasks.jpg" alt="Five-stage task board with a deadline line" /><br /><sub><b>Tasks.</b> The award becomes a task with a deadline.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/messages.jpg" alt="A conversation with the shipment model beside it" /><br /><sub><b>Messages.</b> Papers, places and people in one thread.</sub></td>
<td width="50%"><img src="docs/images/money.jpg" alt="Cash forecast above the escrow steps" /><br /><sub><b>Money.</b> Cash forecast, and proof that releases it.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/connections.jpg" alt="Switchboard of sources wired to facts on the shared record" /><br /><sub><b>Connections.</b> Which source supplies which fact.</sub></td>
<td width="50%"><img src="docs/images/shipments.jpg" alt="Time board of all shipments with a detail panel" /><br /><sub><b>Shipments.</b> One time board, problems first.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/landing-problem.jpg" alt="Eight companies wired to each other" /><br /><sub><b>Landing.</b> Today: everyone asks everyone.</sub></td>
<td width="50%"><img src="docs/images/desk-driver.jpg" alt="Driver magic-link screen" /><br /><sub><b>Driver.</b> The link that pays the transporter.</sub></td>
</tr>
</table>

<p align="center"><img src="docs/images/mobile-landing.jpg" width="240" alt="Landing on a phone" />&nbsp;&nbsp;<img src="docs/images/mobile-desk.jpg" width="240" alt="Exporter desk on a phone" /></p>

## Compliance on the record

The Compliance tab answers one question: what still stands between this box and its next gate? `src/lib/clearance.ts` arranges the requirements under five gates and derives each one's state from the shared record, so fixing a weight or uploading a bill of lading moves this view too.

| Gate | Where | Examples of what it asks for |
| --- | --- | --- |
| Leave the factory | Chakan | Exporter registrations, Letter of Undertaking, denied-party and SCOMET check, e-Way Bill |
| Customs, LEO | JNPT | Papers that agree, shipping bill and Let Export Order, RoDTEP claim, certificate of origin |
| Load the vessel or aircraft | JNPT | Verified gross mass (VGM), gate pass and seal check, security screening, ICS2 entry summary |
| Enter the country | Port of discharge | Title document, importer’s EORI or customs code, import declaration with duty and VAT |
| Bring the money home | The exporter's bank | Presentation to the bank, realisation certificate (e-BRC) |

Each requirement names who asks for it, who must act and what proves it. Blocked items link to the fix, open items can be requested from the owner, and the list exports as CSV. It is guidance, not legal advice. Autopilot runs its own 27 rules earlier, while a shipment is still a plan ([docs/autopilot.md](docs/autopilot.md)).

## Money and currency

Every amount is shown in the currency the transaction is really made in:

| Currency | Used for |
| --- | --- |
| US dollars | Export invoices, letters of credit, ocean and air freight |
| Rupees | Trucking, customs clearance, Indian terminal charges |
| Euros | Work done in the EU |
| **Rupees by default** | Totals, budgets and anything with no single transaction behind it |

All formatting goes through `src/lib/money.ts`. Rupees use lakh and crore. Conversion rates are fixed demo rates (₹88 per dollar, ₹102 per euro), not live ones.

## How it works

```mermaid
flowchart TB
  subgraph Browser
    UI["Views<br/>Landing · Route panel · Command center · Shipments · Requests and tasks<br/>Documents · Compliance · Messages · Money · Connections · Outside view"]
    SS[("Shipment store<br/>Zustand")]
    CS[("Collaboration store<br/>Zustand + localStorage")]
    ENG["Schedule engine<br/>buildSchedule · milestoneStatuses · batonAt · escrowStatus"]
    AP["Autopilot<br/>plan · compliance · match · script"]
    GL["WebGL<br/>scale model · globe · live views · delay board"]
    UI <--> SS
    UI <--> CS
    SS --> ENG
    ENG --> UI
    ENG --> GL
    AP --> UI
  end
  subgraph Server["Vite middleware (dev) / serverless (prod)"]
    PR["/api/parse-requirement<br/>Claude + zod structured output<br/>offline parser fallback"]
  end
  AP -- free text --> PR
  CS -. CollabTransport seam .-> API[(Future backend)]
```

- **One engine, every view.** `src/lib/schedule.ts` is pure. The scale model, globe, lamps, compliance gates, escrow and command center all derive from the same `Schedule`, so they cannot disagree.
- **Two stores.**
  - `store/shipment.ts` holds the live shipment: clock, actuals, disruptions, feed.
  - `store/collab.ts` holds the multi-party layer: seats, requests, tasks, shared files, notices, orders and connectors. It persists to localStorage behind a `CollabTransport` interface, ready for a real API.
- **Keys stay server-side.** Nothing in `src/` may import `@anthropic-ai/*`; a lint rule enforces it.

```mermaid
sequenceDiagram
  autonumber
  participant EX as Exporter seat
  participant R as Shared record
  participant CHA as Broker seat
  participant ESC as Escrow
  EX->>R: Create RFQ (customs clearance)
  R-->>CHA: Lamp lights in the inbox
  CHA->>R: Quote ₹45,760, 1 day
  R-->>EX: Notice: quote received
  EX->>R: Award to the broker
  R-->>CHA: Task "Confirm booking"
  CHA->>R: File shipping bill
  R->>R: LEO granted (proof)
  R->>ESC: Release ₹14,200
  ESC-->>CHA: Paid on proof
```

```mermaid
stateDiagram-v2
  [*] --> Locked: fee held at booking
  Locked --> Blocked: document mismatch
  Blocked --> Locked: X-Ray reconciles
  Locked --> Released: proof lands (photo, LEO, on-board, LC)
  Released --> [*]
```

More detail is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## From prototype to production

[docs/PRODUCTION-GAPS.md](docs/PRODUCTION-GAPS.md) lists what the prototype fakes and what a real deployment needs, area by area: compliance (versioned rules with sources, broker sign-off, sanctions screening, how ICEGATE, GST and ULIP access really works), report generation (the reports each party asks for, and an event store with dated reference data behind them), and automated decisions (rules, optimisation, prediction and language models as separate layers, with autonomy levels and a decision ledger). It ends with a phased order of work.

## Partners and go-to-market

One Shipment is designed to land with two Maharashtra organisations at opposite ends of the export:

| | Who | Where One Shipment fits | Plan |
| --- | --- | --- | --- |
| **Softlink Global** | Mumbai logistics software company behind **Logi-Sys** (forwarding, transport, warehousing; LogiTrack, LogiBRIDGE) and organiser of LogiTHON | Logi-Sys runs *inside* the forwarder; One Shipment is the layer *between* the forwarder and everyone else on the job. A shared Logi-Sys job brings the exporter, broker, transporter and driver to one record, and every invited seat is a warm lead for Softlink. | [Connector → embedded module or component licence](docs/strategy/SOFTLINK-GLOBAL.md) |
| **MSSIDC** | Maharashtra Small Scale Industries Development Corporation; State Nodal Agency for the World Bank-supported **RAMP** MSME programme; runs export workshops and Reverse Buyer-Seller Meets | Its programmes make MSMEs export-ready; One Shipment is the "first export desk" that turns a buyer meeting into a shipped, paid export, and reports the outcome with consent. | [Cohort seats, programme seat, outcome dashboard](docs/strategy/MSSIDC.md) |

```mermaid
flowchart LR
  M["MSSIDC<br/>export-ready MSMEs"] --> R(("One Shipment<br/>neutral table"))
  R <--> S["Softlink Logi-Sys<br/>forwarders · brokers · transporters"]
  R -- "consented outcomes" --> M
  R -- "invited partners" --> S
```

The full set: [joint play](docs/strategy/JOINT-PLAY.md), [integration blueprint](docs/strategy/INTEGRATION-BLUEPRINT.md) (event envelope, connector modes, field mapping, outcome reporting, security), [pitch playbook](docs/strategy/PITCH-PLAYBOOK.md), [90-day pilot](docs/strategy/PILOT-PLAN.md), and [sources and assumptions](docs/strategy/SOURCES.md). It is the team's plan; nothing in it is agreed with either organisation. What comes next is in the [roadmap](docs/ROADMAP.md).

## Run it

```bash
npm install
npm run dev            # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run build` | Typecheck, then production build to `dist/` |
| `npm test` | 243 Vitest tests: the Ask assistant (reading questions, answers per seat, scope leaks, figure guard), shared record and hash chain, request lifecycle, validators, alerts, driver geofence, readiness, outcomes, schedule engine, autopilot (scenarios, expert read, diagnosis), glossary, partner portals, connectors, server routes, routes, finance, currency, conditions, start page |
| `npm run lint` | ESLint, including the rule that keeps the Anthropic SDK out of the browser |
| `npm run assistant:train` / `assistant:eval` | Build the local `oneshipment-assistant` model in Ollama from `ollama/dataset.jsonl`, then score it on held-out questions per seat ([details](docs/assistant.md#the-local-model)) |
| `npm run smoke:autopilot` | Playwright smoke run (needs `playwright` and Chromium): all six gates, the three partner portals, Tally import, sailings, truck checks and email; then a run that skips the transporter gate and must open no road portal or truck checks |

No key is needed: every connector has a labelled fallback, so the demo always works. To turn on the live paths, give the **dev server** these, exported in your shell or in a `.env` file (copy [`.env.example`](.env.example); `.env` is gitignored):

| Name | Turns on |
| --- | --- |
| `ANTHROPIC_API_KEY` (or `ANTHROPIC_AUTH_TOKEN`, or `ant auth login`) | Claude parsing of the brief (`/api/parse-requirement`) and of the carrier's booking email (`/api/extract-booking`) |
| `OLLAMA_HOST`, `OLLAMA_MODEL` | Where the local model runs and which one to use for Ask. No key; nothing leaves the computer |
| `MAERSK_CONSUMER_KEY`, optional `MAERSK_SCHEDULES_URL` | Live sailings (`/api/maersk/sailings`). Not yet tested against the live API; Maersk's licence forbids reselling or sharing the data |

Keys are read only by `server/`; none has a `VITE_` prefix, so none reaches the browser.

**Every visit starts on the landing page**, then *Enter workspace* → pick a seat, or press *Guided path*. Refreshing an inner page such as `/documents` keeps your seat; opening the site address goes back to the start. Switch seats from the rail or the header at any time.

## Repository layout

```text
src/
  App.tsx                 shell, routing, landing → sign-in → workspace
  components/
    landing/              Landing (the run), RunScene (WebGL), Sections (everything below the run)
    stage/                the 3D scale model: models, layout, RouteWorld, RouteStage, MiniStage
    command/              RiskHorizon (delay board), ParallelCoords, MoneySankey, Scorecard
    partners/             BidAnalysis (radar, price-transit frontier, ranked board), ProviderField
    panel/                RoutePanel, RouteStrip (no-WebGL fallback), SignIn, GuidedPath, kit, ErpImport
    pages/                Desk, Command, Shipments, Requests, BidRoom, TaskBoard, Documents, Partners, Comms, Money, Connections
    documents/            Sheet (papers), Vault (access by seat), Clearance (compliance gates)
    money/ connect/ comms/  cash and cost charts; switchboard and carbon; satellite view
    globe/ live/ twin/    the outside view, port and highway live views
    autopilot/ xray/ phone/ hud/ shell/ dash/
  assistant/              Ask: seat scope, knowledge pack, question reader, answer engine, figure guard, chat store
  autopilot/              parse, plan, compliance rules, matching, script, transport, portals
    integrations/         Tally XML, VAHAN checks and e-way bill, shipping bill, sailings, booking email, clients
  store/                  shipment.ts (live shipment), collab.ts (multi-party), work.ts (each seat's book)
  lib/                    schedule engine, routes, command dataset, clearance, money, conditions, time axis
  data/                   shipment, fleet, providers, partners, portfolio (all synthetic)
server/                   assistant (local Ollama model, streaming), parseRequirement and extractBooking (Claude, zod structured output), maersk (sailings, server-held key)
docs/                     index, explainer, architecture, PS1 coverage, personas, glossary, demo script, roadmap
  strategy/               Softlink Global and MSSIDC: profiles, joint play, integration blueprint, pitch, pilot, sources
ollama/                   Modelfile, worked examples, eval questions and per-seat fixtures for the local model
deliverables/             pitch deck, videos, narration
PRODUCT.md  DESIGN.md     product context and the Signal-Box design system
CHANGELOG.md              what changed, by date
```

## Quality bar

- **Types:** TypeScript strict, `tsc -b` clean.
- **Tests:** 243 passing (`vitest`).
- **Lint:** 0 errors.
- **Design:** the Signal-Box Route Panel system in [`DESIGN.md`](DESIGN.md).
  - Enamel ground, graphite type and lamp colours.
  - One reserved cobalt for "your next action".
  - Archivo and JetBrains Mono.
- **Accessibility:**
  - keyboard paths throughout;
  - `prefers-reduced-motion` honoured, including the 3D scenes;
  - focus states themed;
  - every SVG chart labelled.
- **Performance:**
  - pages are lazy-loaded;
  - the globe is never unmounted and pauses when hidden;
  - 3D scenes load on demand and stop drawing when off screen;
  - models are merged by material, so a crane draws in a few calls.

## Honesty and data

- **Synthetic data:** every company, person, price and statistic in the app is synthetic.
- **Simulated replies:** partner replies from the demo network, ERP syncs, government feeds and the bank side of escrow are simulated, and labelled where they appear.
- **Simulated conditions:** wind, swell and port queues in the outside view are synthetic, as are currency rates.
- **Real names:** real places, UN/LOCODEs, document types and regulations (VGM under SOLAS, e-Way bill, ICEGATE, ULIP, CBAM) are used as they exist.
- **Real events:** the real-world cases in the explainer cite public events and are kept separate from the demo's fictional companies.

## Credits

- **Earth imagery:** NASA Earth Observatory / Visible Earth (public domain): *Blue Marble: Next Generation* and *Black Marble 2016*.
- **HDRIs:** Poly Haven (CC0) via `@pmndrs/assets`.
- **Design skill:** Impeccable (Apache-2.0).
- **Fonts:** Archivo and JetBrains Mono (OFL).
- **Earlier README:** the previous README, with full globe and live-view notes, is kept at [`docs/LEGACY-README.md`](docs/LEGACY-README.md).

<sub>Team Outliers · LogiTHON 2026 · Problem statement 1: Digital Logistics Connectivity and Collaboration</sub>
