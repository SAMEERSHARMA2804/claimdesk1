# ClaimDesk - Motor Insurance Claims Management System

**Developer:** Sameer Sharma  
**Event:** ACKO AI-led Buildathon, 12 December 2026

## Overview

ClaimDesk is designed to simplify motor insurance claim filing and tracking for customers while reducing manual work for claims officers. Its goal is to provide transparent payout estimates, explainable claim routing and clear next steps.

## Technology stack

| Technology | Purpose |
|---|---|
| Python / FastAPI | REST API and business logic |
| SQLite | Persistent shared database |
| JSON | Seed data and API communication |
| Uvicorn | API server |
| Git / GitHub | Version control |

## Run the application

Prerequisites: Python 3 and pip. The following are proposed startup instructions; confirm them against the final application before submission.

1. `pip install -r requirements.txt`
2. `uvicorn main:app --host 0.0.0.0 --port 8000`
3. Run the actual frontend startup command for both applications (to be confirmed).

| Component | Proposed URL |
|---|---|
| Customer app | http://localhost:3000 |
| Ops app | http://localhost:3001 |
| Backend API | http://localhost:8000 |
| Swagger documentation | http://localhost:8000/docs |

## Architecture

```mermaid
flowchart TD
    C[Customer app :3000] <-->|REST / JSON| B[FastAPI :8000]
    O[Ops app :3001] <-->|REST / JSON| B
    B --> R[Rules and payout engine]
    B --> S[SLA service]
    B <--> D[(SQLite)]
    R --> N[Notification outbox]
    S --> N
    N --> D
    J[JSON seed data] --> D
    B --> F[Damage photos on disk]
```

## Feature scope

- Customer: policy identification, claim filing, photo uploads, document checklist, payout estimate and status timeline.
- Operations: claim queue, filters, claim details, risk flags, rule trace, status changes, notes and audit trail.
- Automation: deterministic triage, depreciation, zero-dep limits, deductible, IDV cap, NCB advisory, notifications and SLA monitoring.

## Triage rules

First matching rule wins.

| Rule | Condition | Status |
|---|---|---|
| R1 | Inactive policy | REJECT_RECOMMENDED |
| R2 | Exclusion | REJECT_RECOMMENDED |
| R3 | Missing documents | DOCS_PENDING |
| R4 | Theft, total loss candidate or high value | SENIOR_REVIEW |
| R5 | Early, late or suspected duplicate claim | MANUAL_REVIEW |
| R6 | NCB at stake exceeds payout | CUSTOMER_CONFIRMATION_PENDING |
| R7 | Payout <= INR 25,000 and network garage | FAST_TRACK_APPROVED |
| R8 | Otherwise | MANUAL_REVIEW |

## Payout calculation

Sum repair estimate lines after depreciation, subtract INR 1,000, round to the nearest rupee and clamp between zero and IDV. Zero-dep applies to the first two approved claims in a policy year. Theft uses IDV minus the deductible. Inactive policies and exclusions yield zero payout.

Example PC-1: INR 7,750 after depreciation minus INR 1,000 = INR 6,750.

## API documentation

Base URL: `http://localhost:8000`. The following documents the required Buildathon API contract, not independently verified running routes.

### POST /api/admin/reset

Resets the database to the original seed claims. Request: `{}`. Response: reset confirmation (exact schema implementation-dependent).

```bash
curl -X POST http://localhost:8000/api/admin/reset -H "Content-Type: application/json" -d "{}"
```

### POST /api/claims

Creates and evaluates a claim. Example request from the supplied practice dataset:

```json
{
  "claim_id": "PC-1",
  "policy_no": "MP-1006",
  "claim_type": "accident",
  "incident_date": "2026-12-01",
  "reported_at": "2026-12-01T20:00:00",
  "garage_id": "G-01",
  "description": "Reversed into a pole; rear bumper cracked.",
  "declarations": {
    "driver_had_valid_licence": true,
    "alcohol_involved": false,
    "commercial_use": false,
    "cause": "collision"
  },
  "documents_submitted": [
    "RC",
    "DRIVING_LICENCE",
    "REPAIR_ESTIMATE",
    "PHOTOS"
  ],
  "estimate": [
    {
      "item": "Rear bumper",
      "part_type": "plastic",
      "amount_inr": 7000
    },
    {
      "item": "Paint",
      "part_type": "paint",
      "amount_inr": 3000
    },
    {
      "item": "Labour",
      "part_type": "labour",
      "amount_inr": 2000
    }
  ]
}
```

Expected response after reset:

```json
{
  "claim_id": "PC-1",
  "status": "FAST_TRACK_APPROVED",
  "flags": [],
  "estimated_payable_inr": 6750,
  "missing_documents": [],
  "notifications": [
    "ACK",
    "APPROVED"
  ]
}
```

### POST /api/admin/run-sla

Runs SLA checks for the supplied time.

Request:

```json
{"now": "2026-12-12T18:00:00"}
```

Illustrative response:

```json
{"actions": [{"claim_id": "CL-0115", "action": "SLA_BREACH"}]}
```

Possible actions: `REMINDER_SENT`, `AUTO_CLOSED`, `SLA_BREACH`. Timestamps are IST without a timezone suffix. Additional implemented routes should be documented from the final code or Swagger UI.

## SLA and notifications

- Send document reminders every 72 hours, up to three reminders.
- Auto-close document-pending claims after three reminders and at least 15 days since the status update.
- Alert the ops lead after more than 48 hours in manual or senior review.
- Record notifications in an outbox; never automatically communicate a rejection.

## Testing

From the directory containing the supplied checker:

```bash
python check_practice.py http://localhost:8000
```

Target: 7/7 practice claims. Actual score: not verified.

## Design assumptions and scope cuts

As recorded in the product note, total-loss candidates use the normal estimate pending senior review (an assumption requiring PO confirmation); flags are computed even on rejected claims; SLA clocks use reported_at for initial status time. The planned scope excludes cloud storage, real message delivery, payment rails and multi-user authentication.

## Level 3 option

Not confirmed. Level 3 requires PO approval after Levels 1 and 2 work. Any agent must use exposed tools, log tool calls and leave financial approvals and rejections under human control.

## Completion status

- [ ] Level 1 - implementation not verified.
- [ ] Level 2 - practice score not verified.
- [ ] Level 3 - option and implementation not confirmed.

## Security

Use synthetic data only. Keep API keys in environment variables and out of the public repository. Level 2 uses plain code, not LLM calls.

## Developer

Sameer Sharma - https://github.com/SAMEERSHARMA2804

Developed for the ACKO AI-led Buildathon 2026. README drafting assistance: ChatGPT.
