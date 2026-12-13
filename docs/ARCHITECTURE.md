# Architecture

One Shipment is a single-page React app with one small server endpoint. Everything a user sees is derived from two stores and one pure schedule engine, so every view tells the same story.

## System map

```mermaid
flowchart TB
  subgraph Entry
    L[Landing page<br/>components/landing] --> S[Seat sign-in<br/>panel/SignIn]
    S --> W[Workspace shell<br/>App.tsx · shell/Sidebar]
  end
  subgraph Views["Workspace views (lazy-loaded)"]
    D[Route panel desk]:::v
    C[Command center]:::v
    Sh[Shipments]:::v
    T[Outside view: globe and live views]:::v
    R[Requests and tasks]:::v
    Dc[Documents and compliance]:::v
    P[Partner directory]:::v
    M[Messages]:::v
    F[Money]:::v
    I[Connections]:::v
  end
  W --> Views
  subgraph State
    SS[("useShipment<br/>store/shipment.ts")]
    CS[("useCollab<br/>store/collab.ts<br/>persist: localStorage")]
  end
  subgraph Core["Pure logic"]
    E["lib/schedule.ts<br/>buildSchedule · cargoAt · milestoneStatuses<br/>batonAt · escrowStatus"]
    CMD["lib/command.ts<br/>BOARD dataset · DIMENSIONS"]
    CL["lib/clearance.ts<br/>five gates · requirements"]
    MN["lib/money.ts<br/>currency rules"]
    AP["autopilot/*<br/>plan · compliance · matching · script"]
  end
  Views <--> SS
  Views <--> CS
  SS --> E --> Views
  E --> CL --> Dc
  MN --> Views
  CMD --> C
  AP --> Views
  AP -- "POST /api/parse-requirement" --> SRV["server/parseRequirement.ts<br/>Claude · zod structured output · offline fallback"]
  classDef v fill:#eff0ea,stroke:#1c2321,color:#1c2321
```

## Seat and role

A **seat** (`PersonaId` in `store/collab.ts`) is who is signed in: `exporter`, `forwarder`, `broker`, `transporter` or `driver`. Each seat maps to a shipment **role** (the driver maps to `transporter`). `useSeatSync` in `App.tsx` keeps the shipment store's role equal to the seat, so every existing view (globe HUD, Money, Documents) answers for the signed-in seat with no extra wiring.

```mermaid
flowchart LR
  P[persona in useCollab] -- subscribe --> SYNC[useSeatSync]
  SYNC -- setRole --> SR[role in useShipment]
  SR --> HUD[Globe HUD, Money, Documents, lever]
```

### Where the app starts

`src/lib/session.ts` decides this when the page loads:

| Opened | Starts at |
| --- | --- |
| The site address (`/`), by anyone, including a refresh there | Landing page |
| An inner page refreshed in the same tab | That page, same seat |
| An inner page in a new tab | Landing page, then the route panel after picking a seat |
| `?autopilot=demo` or `?live=<id>` | Straight to it, as the exporter if no seat is held |

The seat is kept in `sessionStorage`, so it belongs to one tab and two tabs can hold different seats. Requests, tasks and other saved work stay in `localStorage`.

## Seat gating and workbenches

Each seat sees only its own pages and its own book of work.

| Piece | File | What it does |
| --- | --- | --- |
| `SEAT_VIEWS`, `canSee`, `viewsFor` | `src/lib/routes.ts` | Which views each seat can open, and the seat's name for its workbench (`work` → Bookings, Filings, Fleet & trips, Orders & LCs) |
| Guard | `useSeatSync` in `src/App.tsx` | A link to a view outside the seat lands on its route panel; runs on seat and view changes |
| Nav | `shell/Sidebar.tsx`, `shell/CommandPalette.tsx` | Sidebar, tabs, palette and Alt+digit shortcuts list `viewsFor(persona)` only |
| Role books | `src/data/books.ts` | Synthetic sailings, bookings, filings, trucks, trips and letters of credit |
| Work store | `src/store/work.ts` | Role actions that return a refusal reason or `null`; persisted under `one-shipment.work.v1` |
| Workbench | `components/pages/WorkPage.tsx` | One page per seat |
| Book strip | `components/panel/BookStrip.tsx` | The seat's own figures and waiting items on its route panel desk |

```mermaid
flowchart LR
  A["Seat action<br/>useWork.fileVgm"] --> G{"Gate<br/>allocation · truck docs ·<br/>e-Way bill · X-Ray · gate-in"}
  G -- "reason" --> N["Refusal shown<br/>on the row"]
  G -- "null, own book" --> B["Row stage moves<br/>notice to other seats"]
  G -- "null, shared line" --> E["useShipment milestone<br/>submitVgm · confirmGateIn ·<br/>clearCustoms · issueEbl · presentLc"]
  E --> ALL["Every seat's lamps,<br/>escrow and feed"]
```

Rows marked "Shared record" (`linked: true`) never keep their own stage. `useBookingStage`, `useFilingStage` and `useTripStage` derive it from the milestone engine's actuals, so the workbench and the route panel cannot disagree. Tests are in `src/lib/seats.test.ts`.

How these map to external systems (Logi-Sys jobs, MSSIDC outcome reporting) is in [strategy/INTEGRATION-BLUEPRINT.md](strategy/INTEGRATION-BLUEPRINT.md).

## The schedule engine

`buildSchedule` turns legs, milestone definitions and recorded actuals into a `Schedule` of planned and actual hours. Everything else is a pure function of `(schedule, hour)`:

| Function | Returns | Used by |
| --- | --- | --- |
| `cargoAt` | leg, fraction, phase | scale model, globe marker |
| `milestoneStatuses` | done / active / risk / blocked / forecast / pending for each milestone | lamps, tasks, guided path |
| `batonAt` | which role holds the shipment and its task | header line, sign-in, landing strip |
| `escrowStatus` | locked / blocked / scheduled / released | Money page, command center money flow |

Because the functions are pure, the timeline scrubber, the command center and the 3D views all render consistent states for any hour.

Four more pure modules build on it:

| Module | What it derives | Used by |
| --- | --- | --- |
| `lib/clearance.ts` | Five compliance gates, each with requirements in the state done, open, blocked or later | Documents, Compliance tab |
| `lib/timeAxis.ts` | A time axis pinned to the stations on the scale model, so the scrubber handle sits under the box | Route panel |
| `lib/journey.ts` | A point on a shipment's journey (leg, km, when the box passes, CO₂e so far) and the route ride's pacing, which gives every leg screen time however short | Route probe, route ride |
| `lib/conditions.ts` | When the box reaches each stretch of water, speed and course, sunrise and sunset. Wind, swell and queues are seeded and synthetic | Outside view watch panel |
| `lib/money.ts` | Formatting, conversion and parsing for INR, USD, EUR and GBP at fixed demo rates | Every page that shows an amount |

**Currency rule:** shipment data is priced in a US dollar base. Show an amount with `showUsd(usd, currency)` in the currency it is paid in, or `formatMoney` if it is already in that currency. An amount with no transaction behind it, such as a total, is shown in rupees. Do not format money by hand.

## Collaboration layer

`store/collab.ts` holds:

- requests and their responses;
- tasks with notes;
- shared documents with a SHA-256 hash and an access log;
- notices;
- imported orders;
- connectors.

The bid room (`pages/BidRoom.tsx`) scores open quotes on price, transit and on-time record, with weights that follow the chosen priority. Prices are compared in rupees, and a quote that gives no transit time earns half marks for speed rather than the top ones.

Actions raise notices automatically. For example, `respond` notifies the exporter, and `award` creates a task for the winning seat.

```mermaid
stateDiagram-v2
  [*] --> open: createRequest
  open --> open: respond (quote / decline / query)
  open --> awarded: award
  open --> cancelled: cancelRequest
  awarded --> [*]
```

```mermaid
stateDiagram-v2
  [*] --> assigned
  assigned --> acknowledged
  acknowledged --> in_progress
  in_progress --> done
  assigned --> query
  acknowledged --> query
  in_progress --> query
  query --> in_progress
  done --> [*]
```

Persistence is `zustand/persist` on localStorage under `one-shipment.collab.v1`. The `CollabTransport` interface (`pull` and `push`) is the seam where a real backend replaces local storage without touching views.

## Command center

`lib/command.ts` builds `BOARD`: every fleet and watchlist shipment as one row with six comparable dimensions:

- value;
- weight;
- transit;
- CO2e;
- demurrage exposure;
- delay risk.

It also holds a 14-day risk outlook. Figures missing from the source records are derived deterministically from the id (mulberry32), so the board is stable across reloads.

- **RiskHorizon** (SVG, d3-shape): the delay board. A stacked chart of shipments on plan, on watch and at risk per day sits over a lane-by-day matrix; one day cursor (drag, click, arrow keys or play) runs through both and re-ranks the list beside it. It shows delay risk or likely cost. It replaced a 3D bar board that hid rows behind rows.
- **ParallelCoords** (SVG): pointer-captured brushing on each axis. Brushes combine with AND.
- **MoneySankey** (SVG): payouts on the shared shipment. Band width follows value on a log scale; colour is escrow state.
- **Scorecard** (SVG): forwarders compared one measure at a time, each on its own scale, where right is always better.

Selection and brushes are lifted into `CommandPage`, so every chart responds to every other.

## WebGL

| Scene | File | Notes |
| --- | --- | --- |
| Scale model | `components/stage/*` | The route from Chakan to Duisburg as one baseboard. `models.ts` builds each vehicle, crane and building from real parts with `kit.ts`, merged by finish so each draws in a few calls. `layout.ts` maps the schedule to positions. `RouteWorld` is the scene; `RouteStage` adds cameras and labels for the route panel; `MiniStage` is the small version in Messages. |
| Landing run | `components/landing/RunScene.tsx` | The same `RouteWorld`, lit for night, in one sticky canvas. Scroll progress moves the box, and a director blends between one camera shot per chapter, with separate shots for tall screens. Ambient occlusion, bloom, antialiasing and vignette. Rendering stops when the section is off screen. |
| Delay board | `components/command/RiskHorizon.tsx` | Flat SVG: stacked bands plus a day × lane matrix with a shared cursor, keyboard and play. |
| Globe | `components/globe/*` | Photoreal NASA imagery with corridor, chase and overhead cameras (`cameraMode.ts`). Never unmounted; its frameloop pauses when not visible. |
| Live views | `components/live/*` | Street-level port and highway scenes, instanced vehicles and containers. |

Scenes that can be still render on demand, and pixel density is capped, so integrated graphics can keep up. If WebGL is missing, the route panel shows `RouteStrip` instead.

## Server

`server/parseRequirement.ts` runs as Vite middleware in development. It sends free text to Claude (`claude-opus-5-5`) and asks for zod-validated structured output. On missing credentials or any failure it returns a typed error, and the client falls back to `autopilot/localParser.ts`. The browser never sees a key.

`server/assistant.ts` adds the Ask routes (`/api/assistant/health`, `/warm` and the streaming `/api/assistant`). It talks only to a local Ollama server and receives only the asking seat's facts, already cut down in the browser by `src/assistant/knowledge.ts`. See [assistant.md](assistant.md).

## Security and safety rules

- No `@anthropic-ai/*` import under `src/`; this is lint-enforced.
- The autopilot never sends to an outside party without an explicit approval, one gate for each send.
- Uploaded files are hashed in the browser. Small files are kept as data URLs only in local storage, and nothing is uploaded anywhere.
