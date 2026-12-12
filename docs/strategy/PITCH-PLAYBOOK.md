# Pitch playbook

How to present One Shipment to Softlink Global and to MSSIDC: what to say, what to show, and how to answer the hard questions. Run the app with `npm run dev` and use the guided path, or the seat menu, to move between seats.

## 1. One line for each audience

| Audience | One line |
| --- | --- |
| **Softlink: product** | "Logi-Sys runs the forwarder. One Shipment lets everyone else on that forwarder's job act on it too: the exporter, the broker, the transporter, the driver." |
| **Softlink: leadership** | "Every job your customers share brings their exporters and partners onto a table that Logi-Sys sits under. That is distribution you do not have today." |
| **MSSIDC: RAMP team** | "Your programmes make MSMEs export-ready. We make sure their first order actually ships, and show you that it did." |
| **MSSIDC: leadership** | "Turn buyer meetings into shipped exports you can measure, at no cost to the MSME." |
| **Joint** | "MSSIDC brings the exporters, Softlink's network moves the goods, One Shipment is the neutral table where the first export gets done." |

## 2. Demo paths

### 2.1 Softlink: 5 minutes

| Step | Seat | Show | Say |
| --- | --- | --- | --- |
| 1 | Forwarder | Route panel desk, "Your book" strip | "This is the forwarder's day: sailings, cut-offs, allocation. Familiar to a Logi-Sys user." |
| 2 | Forwarder | Bookings → *File VGM* on the shared line is refused: waiting on gate-in | "The system knows the box is not at the port yet. That fact came from another company." |
| 3 | Transporter | Fleet & trips → Assign the workshop truck (refused), assign a ready truck, e-Way bill, dispatch, confirm gate-in | "This transporter may not use Logi-Sys. They still prove their step, and are paid for it." |
| 4 | Forwarder | VGM now allowed | "Gate-in came from the transporter's seat. In a pilot, the VGM goes to ODeX through Logi-Sys, as today." |
| 5 | Exporter | Connections → Logi-Sys listed as a proposed connector | "This is the connector we want to build with you." |

### 2.2 Softlink: 20 minutes

The 5-minute path, plus:

- **Document X-Ray** (exporter): the weight mismatch is found and explained before filing.
- **Broker Filings:** the shared filing is blocked on that mismatch, and a customs query is answered.
- **Command center:** the network view across 14 shipments.
- **Autopilot:** free text to plan to drafted requests, with an approval gate.
- **[INTEGRATION-BLUEPRINT.md](INTEGRATION-BLUEPRINT.md) §3–§5:** the event envelope and the connector modes.

### 2.3 MSSIDC: 5 minutes

| Step | Seat | Show | Say |
| --- | --- | --- | --- |
| 1 | Exporter | Landing page run (scroll) | "An MSME in Chakan ships to Duisburg. Five companies, one record." |
| 2 | Exporter | Route panel desk, then Document X-Ray | "The most common first-export failure is a document mismatch. We catch it before customs does." |
| 3 | Exporter | Partner directory with verified badges | "The MSME picks partners with checked credentials, not by word of mouth." |
| 4 | Exporter | Orders & LCs: partner-by-partner table | "The owner sees every partner's progress without a single phone call." |
| 5 | — | [MSSIDC.md §4](MSSIDC.md#4-what-has-to-be-built-for-mssidc) on screen: programme seat and outcome funnel | "And MSSIDC sees, with consent, how many meetings became shipments." |

### 2.4 MSSIDC: 20 minutes

The 5-minute path, plus the driver link on a phone, pay-on-proof escrow on the Money page, and [PILOT-PLAN.md](PILOT-PLAN.md) with the ask: a cohort and an officer for 90 days.

## 3. Objections and answers

### From Softlink

| Objection | Answer |
| --- | --- |
| "LogiTrack already gives customers visibility." | LogiTrack shows a forwarder's customer what the forwarder records. One Shipment lets every party act and prove its step, including the parties who are not the forwarder's customers. They work together: a shared job can link back to LogiTrack. |
| "We could build this ourselves." | Yes, and Model C (component licence) is on the table. Model A lets you test demand in weeks before committing a team. |
| "Our customers will not share data." | Sharing is per job and per field group; rates are never shared by default. The forwarder decides. |
| "You are a student team." | Agreed. That is why we propose a scoped pilot, a file-based connector first, and an exit decision at day 90. The engine is pure and tested (194 tests), so it moves to a server unchanged. |
| "What about TradeLens?" | TradeLens closed for lack of industry-wide participation. One Shipment is neutral: any forwarder can join, invited seats are free, and data is exportable. Logi-Sys is the first connector, not the only one. |

### From MSSIDC

| Objection | Answer |
| --- | --- |
| "Will MSMEs pay?" | Not in the pilot. Exporter seats are sponsored. After the pilot, the model is sponsorship by the programme or partner, or a small fee per shipment, decided on evidence. |
| "Is MSME data safe?" | MSSIDC sees aggregates; cells under five firms are suppressed; named views need consent. Data is hosted in India; the design follows the DPDP Act, 2023. |
| "Our MSMEs are not tech-savvy." | The driver needs only a link. The exporter workspace will be in Marathi. Each screen has one blue lamp: the one thing to do next. |
| "We already work with the Department of Posts on logistics." | Good: small-parcel exports are a later route, built with Posts rather than around them. |
| "Why a private platform?" | It is neutral, open to any partner, takes no freight commission and lets every MSME export its data and leave. |

## 4. Material to bring

- The running app on a laptop, plus a phone for the driver link.
- The [explainer](../one-shipment-explainer.html) for anyone new to export terms.
- One page per audience: the "who gets what" table from [JOINT-PLAY.md](JOINT-PLAY.md).
- The question lists from [SOFTLINK-GLOBAL.md §7](SOFTLINK-GLOBAL.md#7-questions-to-ask-softlink-in-the-first-meeting) and [MSSIDC.md §6](MSSIDC.md#6-questions-to-ask-mssidc).

## 5. After the meeting

| Within | Do |
| --- | --- |
| 24 hours | Send a short note: what we heard, the answers to their questions, the agreed next step and date |
| 1 week | Update [SOURCES.md](SOURCES.md) with what was confirmed; update the strategy files; log it in the [changelog](../../CHANGELOG.md) |
| 2 weeks | If agreed: a sandbox (Softlink) or cohort list (MSSIDC), and the pilot kick-off |

## 6. Words to avoid

- "Blockchain", "disrupt", "revolutionise": they invite the TradeLens comparison and say nothing.
- Any performance number about Softlink or MSSIDC that is not in [SOURCES.md](SOURCES.md).
- Presenting the synthetic demo companies or figures as real customers or results.
