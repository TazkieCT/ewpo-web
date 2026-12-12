# Ewpo: Documentation

Ewpo is a web-based accounting and bookkeeping application for companies. The product documentation is in [`docs/`](docs). The frontend lives in [`web/`](web); see [web/README.md](web/README.md) to run it.

## Contents

| # | Document | Purpose |
|---|----------|---------|
| 1 | [Product Requirements Document](docs/01-prd.md) | Vision, scope, features, requirements, success metrics |
| 2 | [Personas and User Stories](docs/02-personas-and-user-stories.md) | Who uses Ewpo and what they need |
| 3 | [Use Cases](docs/03-use-cases.md) | Use case diagrams and use case specifications |
| 4 | [Process Flows](docs/04-process-flows.md) | Activity flows and sequence diagrams for key processes |
| 5 | [Data Model (ERD)](docs/05-data-model.md) | Entity relationship diagram and table notes |
| 6 | [System Architecture](docs/06-system-architecture.md) | Context, components, deployment, security |
| 7 | [NFRs and Roadmap](docs/07-nfr-and-roadmap.md) | Non-functional requirements, phases, risks |
| 8 | [Glossary](docs/08-glossary.md) | Accounting and product terms |
| 9 | [Functional Requirements Document](docs/09-frd.md) | Behavior, validation, errors, and traceability per function |

The reference PDFs behind version 0.3 are also in [`docs/`](docs); section 1 of the PRD lists them.

## How to read the diagrams

All diagrams are written in [Mermaid](https://mermaid.js.org/). GitHub renders them inline. In VS Code, install a Mermaid preview extension.

## Status

Draft v0.3. Open questions are listed in section 14 of the PRD.

## Conventions

- Priority labels: **P0** (MVP, must have), **P1** (Phase 2), **P2** (Phase 3, advanced).
- Requirement IDs: `FR-xxx` (functional), `NFR-xxx` (non-functional), `UC-xx` (use case), `US-xxx` (user story).
- Default currency is IDR. Default languages are Indonesian and English.
