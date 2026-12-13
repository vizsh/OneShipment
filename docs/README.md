# Documentation

Everything about One Shipment beyond the [main README](../README.md), grouped by what you want to do.

## Understand the product

| Document | What it covers |
| --- | --- |
| [one-shipment-explainer.html](one-shipment-explainer.html) | Interactive explainer: who it is for, a click-through export journey, a 38-term glossary, five real-world cases. Open in a browser. |
| [DOMAIN.md](DOMAIN.md) | Export terms, documents and Indian systems in plain language. Inside the app, the glossary (book icon, top right, or `?`) holds 119 terms. |
| [PERSONAS.md](PERSONAS.md) | The five seats, their own books of work, and what each can open |
| [PS1-COVERAGE.md](PS1-COVERAGE.md) | Each LogiTHON problem-statement requirement and where it lives |
| [DOC-PARITY.md](DOC-PARITY.md) | Each feature in the team's project document, where it lives in the build, and what is still simulated |
| [../PRODUCT.md](../PRODUCT.md) | Product context: users, purpose, principles |

## Build and change it

| Document | What it covers |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System map, seat gating and workbenches, schedule engine, compliance, currency rules, collaboration layer, WebGL, server, security rules |
| [autopilot.md](autopilot.md) | The Shipment Autopilot: parse, plan, compliance, matching, script |
| [../DESIGN.md](../DESIGN.md) | The Signal-Box design system: colours, type, lamps, components |
| [ROADMAP.md](ROADMAP.md) | Built, next and later |
| [PRODUCTION-GAPS.md](PRODUCTION-GAPS.md) | What the prototype fakes, and how to build compliance, reports and automated decisions for real use |
| [../CHANGELOG.md](../CHANGELOG.md) | What changed, by date |
| [../PLAN.md](../PLAN.md) | The original implementation plan (historical) |
| [LEGACY-README.md](LEGACY-README.md) | The earlier README with full globe and live-view notes (historical) |

## Present it and take it to market

| Document | What it covers |
| --- | --- |
| [DEMO-SCRIPT.md](DEMO-SCRIPT.md) | The judges' demo |
| [strategy/README.md](strategy/README.md) | Partner strategy overview: Softlink Global and MSSIDC |
| [strategy/SOFTLINK-GLOBAL.md](strategy/SOFTLINK-GLOBAL.md) | Fit with Logi-Sys, three partnership models, commercial case, risks |
| [strategy/MSSIDC.md](strategy/MSSIDC.md) | The RAMP "first export desk", features to build, how to engage |
| [strategy/JOINT-PLAY.md](strategy/JOINT-PLAY.md) | The three-way flywheel and commitments |
| [strategy/INTEGRATION-BLUEPRINT.md](strategy/INTEGRATION-BLUEPRINT.md) | Event envelope, connector modes, field mapping, outcome reporting, security |
| [strategy/PITCH-PLAYBOOK.md](strategy/PITCH-PLAYBOOK.md) | Pitches, demo paths, objections, meeting agenda |
| [strategy/PILOT-PLAN.md](strategy/PILOT-PLAN.md) | A 90-day three-party pilot with KPIs and governance |
| [strategy/SOURCES.md](strategy/SOURCES.md) | Every external fact with its source; assumptions to verify |

## Keeping the docs current

| When you… | Update |
| --- | --- |
| Add or change a feature | README "What is in the build", [PS1-COVERAGE.md](PS1-COVERAGE.md), [ROADMAP.md](ROADMAP.md), [CHANGELOG.md](../CHANGELOG.md) |
| Change a seat's pages or actions | [PERSONAS.md](PERSONAS.md), `SEAT_VIEWS` tests, [ARCHITECTURE.md](ARCHITECTURE.md) |
| Change the data model or events | [ARCHITECTURE.md](ARCHITECTURE.md), [INTEGRATION-BLUEPRINT.md](strategy/INTEGRATION-BLUEPRINT.md) §3–4 |
| Learn something about Softlink or MSSIDC | [SOURCES.md](strategy/SOURCES.md) first, then the file that relied on it |
| Change the test count | The badge and two lines in the README, and the pitch playbook |
| Change how a screen looks | [DESIGN.md](../DESIGN.md) if a rule changed, and its picture in `images/` (used by the README tour) |
