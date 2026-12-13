# Problem statement 1: coverage

**Digital Logistics Connectivity and Collaboration.** This page maps each capability the problem statement asks for to where it lives in the build and how to see it.

| # | The PS asks for | Where it is | How to see it |
| --- | --- | --- | --- |
| 1 | **Discovery of logistics service providers** | `pages/PartnersPage.tsx`, `autopilot/ProviderDirectory.tsx`, `data/providers.ts` | Partner directory: 45 providers across six categories, filters, match scores, verified badges (GSTIN, IEC, CHA licence, AEO, EORI) |
| 2 | **Service requests and quotations** | `pages/RequestsPage.tsx`, `pages/BidRoom.tsx`, `store/collab.ts` | As exporter: Requests → New service request → invite → send. As broker: answer from the inbox. As exporter: compare and award |
| 3 | **Matching requirements to providers** | `autopilot/matching.ts`, `autopilot/planner.ts` | Request form suggests providers by score; Autopilot matches every leg |
| 4 | **Collaborative workspace** | `pages/DeskPage.tsx`, `panel/RoutePanel.tsx`, `pages/TaskBoard.tsx`, `pages/CommsPage.tsx` | Every seat's route panel desk; Requests → Tasks board with five statuses |
| 5 | **Document exchange** | `pages/DocumentsPage.tsx`, `documents/*`, `lib/clearance.ts` | Documents: papers compared field by field, access by seat, upload and fingerprint. Compliance tab: each export rule, its status and what it blocks |
| 6 | **Milestone updates by every party** | `lib/schedule.ts`, store actions, driver link | Driver confirms gate-in; broker secures LEO; forwarder files VGM and e-BL; lamps update for all seats |
| 7 | **Notifications, reminders and exceptions** | `panel/kit.tsx` (NoticeBell), `lib/alerts.ts`, `components/agents/` | Bell in every header; exceptions blink. Reminders at half-time, overdue notices, and escalation to the exporter after 2 h; the Comms agent drafts them for approval on Connections |
| 8 | **Integration with ERP and APIs** | `panel/ErpImport.tsx`, `pages/IntegrationsPage.tsx` | Connections: Tally, SAP B1, Zoho, Odoo, carrier T&T, and CSV import with column mapping; the switchboard shows which source supplies which fact. The Logi-Sys (Softlink) connector is designed in [the integration blueprint](strategy/INTEGRATION-BLUEPRINT.md). In the Autopilot replay: Tally XML import, VAHAN checks, e-way bill, shipping bill draft, Maersk sailings and a Claude-read booking email ([autopilot.md](autopilot.md#connectors-outside-systems-in-the-replay)) |
| 9 | **Visibility and analytics** | `pages/CommandPage.tsx`, globe | Command center: 14-day delay board in 3D, linked curves, money flow; outside view globe |
| 10 | **Payments and trust** | `lib/schedule.ts` `escrowStatus`, `pages/FinancialsPage.tsx`, `lib/money.ts` | Escrow released on proof; cash forecast; what-if on delay cost. Payments keep their own currency, totals are in rupees |

## Beyond the brief

- **Shipment Autopilot:** free-text planning with compliance rules and an approval gate for each send.
- **Document X-Ray:** cross-document reconciliation with reasons, before filing.
- **Driver magic link:** proof capture with no app install.
- **Scope 3 and CBAM** reporting per leg.
- **Guided path for judges:** seven steps across every seat, each verified against the record.

## Taking it further

How the build lands with Softlink Global and MSSIDC, and what a pilot adds (backend, Logi-Sys connector, programme seat, Marathi), is in [strategy/](strategy/README.md) and the [roadmap](ROADMAP.md).

## Honest limits

- **Simulated parties and systems:**
  - partner replies from the demo network;
  - ERP syncs;
  - government feeds;
  - the bank side of escrow.
- **Storage:** data is kept in the browser. The `CollabTransport` interface is where a backend plugs in.
- **Real-time sync between devices:** not built. Two tabs of the same browser stay in step; two different computers do not.
- **The shared record** is hash-chained and verifiable, but it lives in the tab and restarts from the seed history on reload.

The feature-by-feature check against the team's project document is in [DOC-PARITY.md](DOC-PARITY.md).
