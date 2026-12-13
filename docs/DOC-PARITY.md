# Project document: feature by feature

The team's project document (*One Shipment, Project Document, Team Outliers*) describes the product we are pitching. This page checks each feature it describes against the prototype: where it lives, how to see it, and what is still simulated.

Two words mean something specific here:
- **Built:** the logic is real and runs in the browser.
- **Simulated:** the outside party or system answers from the demo, not from the real world.

## The shared record (doc §6.3, §6.4, §11)

| The doc says | In the prototype | Where |
| --- | --- | --- |
| Every fact is an event: what happened, when, who wrote it, from which system, with what proof | Each event has an envelope: `occurredAt` and `recordedAt`, actor (organisation, seat, agent), source system and reference, payload, evidence hashes and a summary | `src/lib/record.ts` |
| Append-only | No edit or delete action exists. Corrections are new events. | `src/store/record.ts` |
| Hash-chained event history | Each event's SHA-256 covers its contents and the previous event's hash. **Verify chain** recomputes them all. **Try editing one event** changes one event in a copy and shows where the chain breaks. | Connections → The shared record |
| Idempotent ingestion | The key is `source system + source reference + event type`. A retried webhook or a re-imported file is refused and counted, never written twice. | `append()` |
| Export as evidence | **Export as evidence** downloads the chain as JSON, with instructions for checking it independently | `exportLog()` |
| Who writes what | The store actions (gate-in, LEO, VGM, e-BL, LC), requests, awards, tasks, documents, imports, alerts and the agents all write to the record | `store/shipment.ts`, `store/collab.ts`, `useAgentLoop.ts` |

**Limit:** the record lives in the browser tab and starts again from the seed history when the page reloads. In production it would be a Postgres table with the same envelope, written only through the event API ([PRODUCTION-GAPS.md](PRODUCTION-GAPS.md)).

## Requests, quotes and award (doc §5.3)

| The doc says | In the prototype |
| --- | --- |
| Lifecycle: Draft → Open → Quoted → Awarded → In progress → Done, plus Expired and Cancelled | A stepper in the bid room; the stage shows on each request in the list. **In progress** and **Done** follow the task the award created (`lib/requests.ts`). |
| Request window and quote validity | Requests close 72 h after they are raised. Each quote carries its own validity and shows the hours left. A lapsed quote cannot be awarded. A request with no live quote at closing becomes **Expired**. |
| Compare like for like | Each quote is converted to approximate USD, with the difference from the contracted rate (ocean contract $2,300) |
| Award holds the fee in escrow and tells the others | Award writes `request.awarded` and `escrow.held` (Finance agent), creates the task, tells the winner, and tells every other bidder the request has closed |

## Reminders, escalations and the baton (doc §5.10)

| Rule | Who hears |
| --- | --- |
| Half the time to a deadline has gone and the task is not acknowledged | The holder (reminder) |
| The deadline has passed | The holder (overdue) |
| Still overdue 2 h after the deadline | The exporter (escalation) |
| The baton's planned time has passed | The holder, then the exporter after 2 h |

The rules are in `lib/alerts.ts` and the table "Who hears about what" on the Connections page shows them. The Comms agent works out what is due every 20 seconds. At level 2 (the default) it drafts each message into an outbox for approval. At level 3 (opt-in) it sends within the rules. Each alert is sent once.

## Agents with contracts (doc §6.8–6.10)

Eight agents are shown on the Connections page. Each card lists its trigger, its tools, its guardrail, its autonomy level (0 inform, 1 recommend, 2 draft then approve, 3 act within policy) and its latest work from the record.

| Agent | Level | Status |
| --- | --- | --- |
| Intake | 1 | Built (the Autopilot parser) |
| Compliance | 1 | Built (27 rules) |
| Sourcing | 2 | Built (matching and RFQ drafts) |
| Document | 2 | Built (X-Ray) |
| Tracking | 0 | Simulated: milestones from the simulation clock, standing in for ULIP and carrier feeds |
| Recovery | 1 | Built (Co-Pilot options, the exporter decides) |
| Finance | 3 | Simulated: releases escrow by rule when the proof event lands; the bank side is not real |
| Comms | 2, or 3 if the organisation opts in | Built (outbox and approval) |

## Driver link (doc §5.6, §3)

- Three large buttons: **Departed**, **I'm at Gate 4**, **I'm stuck**.
- **Geofence:** "I'm at Gate 4" only counts within 500 m of the gate. Pressed too early, it shows the distance; in the demo you can fast-forward the drive.
- **Proof:** the gate-in photo is hashed and attached to the event along with the FASTag read.
- **I'm stuck:** five reasons, each sent to all four desks and written to the record.
- **Link:** expires 72 h after it is sent.
- **Languages:** English, हिंदी and मराठी.

The code is in `lib/driver.ts` and `components/phone/DriverPhone.tsx`.

## Order import (doc §5.12)

The import runs in five steps: upload, map columns, validate, preview, commit. Each row is checked:
- HS code: 4, 6, 8 or 10 digits;
- destination: a well-formed UN/LOCODE, with a warning if it is not in our port list;
- container number: ISO 6346 check digit;
- ready date: a warning if it is in the past;
- duplicates: by order number.

Each row is then shown as **add**, **update**, **already in** or **rejected**, with the reasons. Re-importing the same file changes nothing. The GSTIN, IEC, Udyam and AD-code checks used by the readiness desk are in the same file (`lib/validate.ts`).

## Autopilot questions (doc §7.4)

- **"Where is my container?"** is answered from the record, not a phone call:
  - where the box is and which lamp it is on;
  - who holds the baton and what they must do;
  - the ETA;
  - the last proof, with its time and hash;
  - each payout and whether it has been released;
  - anything to watch (`autopilot/status.ts`).
- **"The Red Sea is closed, what now?"** gives three options:
  - hold course via Suez;
  - the Cape: +11 days, $1,850, 94% (recommended);
  - sea-air via Jebel Ali: about 13 days faster than the Cape, $6,400, 79%.

  **Open the Co-Pilot** raises the advisory on the tracked shipment, so each option is priced against its live schedule.

## First-export readiness (doc §9.2)

On the exporter's Work page, a desk checks the six registrations a first exporter needs:
- IEC;
- GSTIN;
- AD code;
- LUT for the current financial year;
- RCMC;
- Udyam.

Each one shows its state, what it unlocks, who issues it and how to get it. GSTIN check characters are verified, and the IEC is matched to the PAN inside the GSTIN. **Turn N into tasks** creates a task for each gap. The demo profile has an expired RCMC.

## Programme outcomes for MSSIDC (doc §9.2)

The Command center has a funnel: met a buyer → won an order → shipped → proceeds realised. A table breaks it down by district, sector or cohort.
- Only MSMEs that consented are counted.
- Cells with fewer than 5 MSMEs are hidden.
- Values are shown in bands, never exact.

The cohort is 140 fictional MSMEs (`lib/outcomes.ts`).

## Two tabs, one record

Changes made in one tab reach other tabs of the same browser within a moment: requests, answers, tasks and notices. The tabs talk through `localStorage`'s storage event. Two different computers still need the backend.

## What is still simulated

- **Partner replies:** come from the demo network. Nothing is sent to a real company.
- **Government and carrier feeds:** ULIP, ICEGATE, VAHAN and FASTag are simulated.
- **Escrow:** the bank side is simulated. The Maersk client has never been tested with a real key.
- **Storage:** the record lives in the browser tab, and collaboration data lives in `localStorage`.
- **Companies:** all are fictional, on `.example` hosts. The doc's bid-room example names real carriers; the prototype uses fictional ones instead.
